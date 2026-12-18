package it.pianificatore.risorse;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Backup su una cartella o su un file scelti dall'utente (Storage Access Framework):
 * memoria del telefono, scheda SD, OneDrive, Google Drive, ecc.
 * Il formato del file è identico a quello dello strumento web (JSON indentato),
 * quindi lo stesso file può essere usato da entrambi.
 */
class Backup {

    private final Context ctx;
    private final ContentResolver cr;
    private final SharedPreferences p;

    Backup(Context ctx) {
        this.ctx = ctx;
        this.cr = ctx.getContentResolver();
        this.p = ctx.getSharedPreferences("backup", Context.MODE_PRIVATE);
    }

    /* ------------------------------ utilità ------------------------------ */

    static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        String s = bo.toString("UTF-8");
        if (!s.isEmpty() && s.charAt(0) == '\uFEFF') s = s.substring(1);
        return s;
    }

    static String sha(String s) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] d = md.digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(s.hashCode());
        }
    }

    static String displayName(ContentResolver cr, Uri u, String fallback) {
        try (Cursor c = cr.query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getString(0);
        } catch (Exception ignored) {
        }
        String last = u.getLastPathSegment();
        if (last != null && last.contains("/")) last = last.substring(last.lastIndexOf('/') + 1);
        return fallback != null && !fallback.isEmpty() ? fallback : (last == null ? "file" : last);
    }

    private long queryMod(Uri u) {
        try (Cursor c = cr.query(u, new String[]{DocumentsContract.Document.COLUMN_LAST_MODIFIED}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getLong(0);
        } catch (Exception ignored) {
        }
        return 0;
    }

    private long querySize(Uri u) {
        try (Cursor c = cr.query(u, new String[]{OpenableColumns.SIZE}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getLong(0);
        } catch (Exception ignored) {
        }
        return -1;
    }

    private String readUri(Uri u) throws IOException {
        try (InputStream in = cr.openInputStream(u)) {
            if (in == null) throw new IOException("Impossibile aprire il file");
            return readAll(in);
        }
    }

    private void writeUri(Uri u, String text) throws IOException {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        IOException last = null;
        for (String mode : new String[]{"wt", "rwt", "w"}) {
            try (OutputStream os = cr.openOutputStream(u, mode)) {
                if (os == null) throw new IOException("Impossibile scrivere il file");
                os.write(bytes);
                os.flush();
                return;
            } catch (IllegalArgumentException | UnsupportedOperationException e) {
                last = new IOException(e.getMessage());
            } catch (FileNotFoundException e) {
                last = e;
            }
        }
        throw last != null ? last : new IOException("Scrittura non riuscita");
    }

    private Uri tree() {
        String t = p.getString("tree", null);
        return t == null ? null : Uri.parse(t);
    }

    private Uri target() {
        String f = p.getString("fileUri", null);
        return f == null ? null : Uri.parse(f);
    }

    Uri initialUri() {
        try {
            Uri t = tree();
            if (t != null) return DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t));
            return target();
        } catch (Exception e) {
            return null;
        }
    }

    private void releaseOld(Uri keep) {
        try {
            for (UriPermission up : cr.getPersistedUriPermissions()) {
                if (keep != null && up.getUri().equals(keep)) continue;
                cr.releasePersistableUriPermission(up.getUri(),
                        (up.isReadPermission() ? Intent.FLAG_GRANT_READ_URI_PERMISSION : 0)
                                | (up.isWritePermission() ? Intent.FLAG_GRANT_WRITE_URI_PERMISSION : 0));
            }
        } catch (Exception ignored) {
        }
    }

    private void resetSync(SharedPreferences.Editor e) {
        e.putLong("knownMod", 0).putString("lastHash", "").putLong("lastBackup", 0);
    }

    /* ------------------------------ API ------------------------------ */

    JSONObject info() throws Exception {
        JSONObject r = Bridge.ok();
        r.put("mode", p.getString("mode", "none"));
        r.put("folderName", p.getString("folderName", ""));
        r.put("fileName", p.getString("fileName", ""));
        r.put("hasTarget", target() != null);
        r.put("auto", p.getBoolean("auto", true));
        r.put("checkOnStart", p.getBoolean("checkOnStart", true));
        r.put("lastBackup", p.getLong("lastBackup", 0));
        r.put("knownMod", p.getLong("knownMod", 0));
        r.put("readOnly", p.getBoolean("readOnly", false));
        return r;
    }

    JSONObject setOptions(JSONObject a) throws Exception {
        SharedPreferences.Editor e = p.edit();
        if (a.has("auto")) e.putBoolean("auto", a.getBoolean("auto"));
        if (a.has("checkOnStart")) e.putBoolean("checkOnStart", a.getBoolean("checkOnStart"));
        e.apply();
        return info();
    }

    JSONObject disconnect() throws Exception {
        releaseOld(null);
        p.edit().remove("mode").remove("tree").remove("fileUri").remove("fileName").remove("folderName")
                .remove("readOnly").putLong("knownMod", 0).putString("lastHash", "").putLong("lastBackup", 0).apply();
        return info();
    }

    JSONObject onFolderPicked(Uri tree, int flags) throws Exception {
        int f = flags & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if (f == 0) f = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        cr.takePersistableUriPermission(tree, f);
        releaseOld(tree);
        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String name = displayName(cr, doc, "cartella");
        SharedPreferences.Editor e = p.edit()
                .putString("mode", "folder").putString("tree", tree.toString()).putString("folderName", name)
                .remove("fileUri").remove("fileName").putBoolean("readOnly", false);
        resetSync(e);
        e.apply();
        JSONObject r = listFolder();
        r.put("folderName", name);
        return r;
    }

    JSONObject listFolder() throws Exception {
        Uri t = tree();
        if (t == null) return Bridge.err("Nessuna cartella scelta");
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(t, DocumentsContract.getTreeDocumentId(t));
        JSONArray arr = new JSONArray();
        String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                DocumentsContract.Document.COLUMN_SIZE};
        try (Cursor c = cr.query(children, cols, null, null, null)) {
            while (c != null && c.moveToNext()) {
                String name = c.getString(1);
                String mime = c.getString(2);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime) || name == null) continue;
                String ln = name.toLowerCase();
                if (!ln.endsWith(".json") && !"application/json".equals(mime)) continue;
                JSONObject o = new JSONObject();
                o.put("docId", c.getString(0));
                o.put("name", name);
                o.put("mod", c.isNull(3) ? 0 : c.getLong(3));
                o.put("size", c.isNull(4) ? -1 : c.getLong(4));
                arr.put(o);
            }
        }
        JSONObject r = Bridge.ok();
        r.put("files", arr);
        r.put("folderName", p.getString("folderName", ""));
        String cur = p.getString("fileUri", null);
        if (cur != null) r.put("currentDocId", DocumentsContract.getDocumentId(Uri.parse(cur)));
        return r;
    }

    private Uri findChild(String name) throws Exception {
        JSONArray files = listFolder().optJSONArray("files");
        if (files == null) return null;
        for (int i = 0; i < files.length(); i++) {
            JSONObject o = files.getJSONObject(i);
            if (name.equals(o.optString("name")))
                return DocumentsContract.buildDocumentUriUsingTree(tree(), o.getString("docId"));
        }
        return null;
    }

    JSONObject useFolderFile(JSONObject a) throws Exception {
        Uri t = tree();
        if (t == null) return Bridge.err("Nessuna cartella scelta");
        Uri u;
        String name;
        if (a.has("docId")) {
            u = DocumentsContract.buildDocumentUriUsingTree(t, a.getString("docId"));
            name = displayName(cr, u, a.optString("name"));
        } else {
            name = a.optString("create", "pianificazione_reparto.json").trim();
            if (name.isEmpty()) name = "pianificazione_reparto.json";
            if (!name.toLowerCase().endsWith(".json")) name += ".json";
            u = findChild(name);
            if (u == null) {
                Uri parent = DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t));
                u = DocumentsContract.createDocument(cr, parent, "application/json", name);
                if (u == null) return Bridge.err("Impossibile creare il file nella cartella");
                name = displayName(cr, u, name);
            }
        }
        SharedPreferences.Editor e = p.edit().putString("fileUri", u.toString()).putString("fileName", name);
        resetSync(e);
        e.apply();
        JSONObject r = info();
        r.put("mod", queryMod(u));
        r.put("size", querySize(u));
        return r;
    }

    JSONObject onFilePicked(Uri u, int flags) throws Exception {
        boolean ro = false;
        try {
            cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (SecurityException se) {
            try {
                cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (SecurityException ignored) {
            }
            ro = (flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0;
        }
        releaseOld(u);
        String name = displayName(cr, u, "backup.json");
        SharedPreferences.Editor e = p.edit().putString("mode", "file").remove("tree").remove("folderName")
                .putString("fileUri", u.toString()).putString("fileName", name).putBoolean("readOnly", ro);
        resetSync(e);
        e.apply();
        JSONObject r = info();
        r.put("mod", queryMod(u));
        r.put("size", querySize(u));
        return r;
    }

    JSONObject readOnce(Uri u) throws Exception {
        JSONObject r = Bridge.ok();
        r.put("text", readUri(u));
        r.put("name", displayName(cr, u, "file.json"));
        r.put("mod", queryMod(u));
        return r;
    }

    JSONObject readDoc(String docId) throws Exception {
        Uri t = tree();
        if (t == null) return Bridge.err("Nessuna cartella scelta");
        return readOnce(DocumentsContract.buildDocumentUriUsingTree(t, docId));
    }

    JSONObject read() throws Exception {
        Uri u = target();
        if (u == null) return Bridge.err("Nessun file di backup collegato");
        String text = readUri(u);
        long m = queryMod(u);
        p.edit().putLong("knownMod", m).putString("lastHash", sha(text)).apply();
        JSONObject r = Bridge.ok();
        r.put("text", text);
        r.put("mod", m);
        r.put("name", p.getString("fileName", ""));
        return r;
    }

    /** Il file è stato modificato da qualcun altro dopo l'ultima lettura/scrittura? */
    private boolean changedElsewhere(Uri u, long[] modOut) {
        long known = p.getLong("knownMod", 0);
        long m = queryMod(u);
        modOut[0] = m;
        if (known <= 0 || m <= known + 1500) return false;
        try {
            String cur = readUri(u);
            if (sha(cur).equals(p.getString("lastHash", ""))) {
                // stesso contenuto (es. il cloud ha solo aggiornato la data): nessun conflitto
                p.edit().putLong("knownMod", m).apply();
                return false;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    JSONObject status() throws Exception {
        Uri u = target();
        JSONObject r = Bridge.ok();
        r.put("configured", u != null);
        if (u == null) return r;
        long[] m = new long[1];
        r.put("changed", changedElsewhere(u, m));
        r.put("mod", m[0]);
        return r;
    }

    JSONObject write(String text, boolean force) throws Exception {
        Uri u = target();
        if (u == null) return Bridge.err("Nessun file di backup collegato");
        if (text.isEmpty()) return Bridge.err("Nessun dato da salvare");
        long[] m = new long[1];
        if (!force && changedElsewhere(u, m)) {
            JSONObject r = Bridge.err("Il file è stato modificato altrove");
            r.put("conflict", true);
            r.put("mod", m[0]);
            return r;
        }
        String h = sha(text);
        if (!force && h.equals(p.getString("lastHash", "")) && p.getLong("lastBackup", 0) > 0) {
            JSONObject r = Bridge.ok();
            r.put("skipped", true);
            r.put("lastBackup", p.getLong("lastBackup", 0));
            return r;
        }
        try {
            writeUri(u, text);
        } catch (IOException ex) {
            // in modalità cartella: il file potrebbe essere stato cancellato o rinominato → lo ricreo
            if (!"folder".equals(p.getString("mode", "")) || tree() == null) throw ex;
            String name = p.getString("fileName", "pianificazione_reparto.json");
            Uri nu = findChild(name);
            if (nu == null) {
                Uri t = tree();
                Uri parent = DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t));
                nu = DocumentsContract.createDocument(cr, parent, "application/json", name);
            }
            if (nu == null) throw ex;
            p.edit().putString("fileUri", nu.toString()).apply();
            u = nu;
            writeUri(u, text);
        }
        long now = System.currentTimeMillis();
        long mod = queryMod(u);
        p.edit().putLong("knownMod", mod).putString("lastHash", h).putLong("lastBackup", now).apply();
        JSONObject r = Bridge.ok();
        r.put("mod", mod);
        r.put("lastBackup", now);
        return r;
    }
}
