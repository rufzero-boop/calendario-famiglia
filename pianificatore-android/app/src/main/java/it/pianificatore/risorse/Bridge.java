package it.pianificatore.risorse;

import android.content.pm.PackageInfo;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Ponte JavaScript ⇄ Android. Ogni chiamata JS è asincrona:
 * AndroidBridge.call(id, metodo, argomentiJSON) → window.__nativeCb(id, rispostaJSON).
 */
public class Bridge {

    private static final int MAX_SNAPSHOTS = 20;

    private final MainActivity act;
    /** Archivio interno: operazioni veloci e ordinate. */
    final ExecutorService local = Executors.newSingleThreadExecutor();
    /** Backup su cartella/file: può essere lento (cloud), quindi su un thread a parte. */
    final ExecutorService remote = Executors.newSingleThreadExecutor();
    final Backup backup;

    Bridge(MainActivity act) {
        this.act = act;
        this.backup = new Backup(act);
    }

    void shutdown() {
        local.shutdown();
        remote.shutdown();
    }

    static JSONObject ok() {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", true);
        } catch (JSONException ignored) {
        }
        return o;
    }

    static JSONObject err(String m) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", false);
            o.put("error", m == null ? "errore" : m);
        } catch (JSONException ignored) {
        }
        return o;
    }

    static JSONObject cancelled() {
        JSONObject o = err("annullato");
        try {
            o.put("cancelled", true);
        } catch (JSONException ignored) {
        }
        return o;
    }

    static String msg(Throwable t) {
        String m = t.getMessage();
        return (m == null || m.isEmpty()) ? t.getClass().getSimpleName() : m;
    }

    @JavascriptInterface
    public void call(final String id, final String method, final String argsJson) {
        JSONObject a;
        try {
            a = new JSONObject(argsJson == null || argsJson.isEmpty() ? "{}" : argsJson);
        } catch (JSONException e) {
            a = new JSONObject();
        }
        final JSONObject args = a;
        switch (method) {
            case "backup.pickFolder":
                act.runOnUiThread(() -> act.pickFolder(id));
                return;
            case "backup.pickFile":
                act.runOnUiThread(() -> act.pickFile(id, "file"));
                return;
            case "backup.importPick":
                act.runOnUiThread(() -> act.pickFile(id, "import"));
                return;
            case "export.save":
                act.runOnUiThread(() -> act.saveAs(id, args));
                return;
            case "export.share":
                act.runOnUiThread(() -> act.share(id, args));
                return;
            case "print.pdf":
                act.runOnUiThread(() -> act.printPdf(id, args));
                return;
            case "app.open":
                act.runOnUiThread(() -> {
                    act.openExternal(android.net.Uri.parse(args.optString("url")));
                    act.reply(id, ok());
                });
                return;
            case "app.exit":
                act.runOnUiThread(act::finish);
                return;
        }
        ExecutorService ex = method.startsWith("backup.") ? remote : local;
        ex.execute(() -> {
            JSONObject r;
            try {
                r = dispatch(method, args);
            } catch (Throwable t) {
                r = err(msg(t));
            }
            act.reply(id, r);
        });
    }

    private JSONObject dispatch(String method, JSONObject a) throws Exception {
        switch (method) {
            case "state.load":
                return stateLoad();
            case "state.save":
                return stateSave(a.optString("text", ""));
            case "snap.list":
                return snapList();
            case "snap.create":
                return snapCreate(a.optString("text", ""), a.optString("reason", "manuale"));
            case "snap.read":
                return snapRead(a.optString("id", ""));
            case "app.info":
                return appInfo();
            case "backup.info":
                return backup.info();
            case "backup.setOptions":
                return backup.setOptions(a);
            case "backup.listFolder":
                return backup.listFolder();
            case "backup.useFolderFile":
                return backup.useFolderFile(a);
            case "backup.write":
                return backup.write(a.optString("text", ""), a.optBoolean("force", false));
            case "backup.read":
                return backup.read();
            case "backup.readDoc":
                return backup.readDoc(a.optString("docId", ""));
            case "backup.status":
                return backup.status();
            case "backup.disconnect":
                return backup.disconnect();
            case "app.toast":
                act.toast(a.optString("text"));
                return ok();
        }
        return err("Metodo sconosciuto: " + method);
    }

    /* --------------------------- archivio interno --------------------------- */

    private File stateFile() {
        return new File(act.getFilesDir(), "state.json");
    }

    private File snapDir() {
        File d = new File(act.getFilesDir(), "snapshots");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    static String readFile(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            return Backup.readAll(in);
        }
    }

    static void writeAtomic(File f, String text) throws IOException {
        File tmp = new File(f.getParentFile(), f.getName() + ".tmp");
        try (FileOutputStream fo = new FileOutputStream(tmp)) {
            fo.write(text.getBytes(StandardCharsets.UTF_8));
            fo.getFD().sync();
        }
        if (!tmp.renameTo(f)) {
            // ultima risorsa: scrittura diretta
            try (OutputStream o = new FileOutputStream(f)) {
                o.write(text.getBytes(StandardCharsets.UTF_8));
            }
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        }
    }

    private JSONObject stateLoad() throws Exception {
        JSONObject r = ok();
        File f = stateFile();
        if (f.exists()) {
            r.put("text", readFile(f));
            r.put("mod", f.lastModified());
        } else {
            r.put("text", "");
        }
        return r;
    }

    private JSONObject stateSave(String text) throws Exception {
        if (text.isEmpty()) return err("vuoto");
        File f = stateFile();
        // copia giornaliera automatica della versione precedente
        if (f.exists()) {
            String today = new SimpleDateFormat("yyyyMMdd", Locale.ITALY).format(new Date());
            String[] names = snapDir().list();
            boolean has = false;
            if (names != null) for (String n : names) if (n.startsWith(today) && n.contains("giornaliera")) has = true;
            if (!has) snapCreate(readFile(f), "giornaliera");
        }
        writeAtomic(f, text);
        JSONObject r = ok();
        r.put("mod", f.lastModified());
        return r;
    }

    private JSONObject snapCreate(String text, String reason) throws Exception {
        if (text.isEmpty()) return err("vuoto");
        String safe = reason.replaceAll("[^a-zA-Z0-9àèéìòù _-]", "").trim();
        if (safe.isEmpty()) safe = "copia";
        String ts = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ITALY).format(new Date());
        File f = new File(snapDir(), ts + "_" + safe + ".json");
        writeAtomic(f, text);
        File[] all = snapDir().listFiles();
        if (all != null && all.length > MAX_SNAPSHOTS) {
            Arrays.sort(all, (x, y) -> x.getName().compareTo(y.getName()));
            for (int i = 0; i < all.length - MAX_SNAPSHOTS; i++) //noinspection ResultOfMethodCallIgnored
                all[i].delete();
        }
        return ok();
    }

    private JSONObject snapList() throws Exception {
        File[] all = snapDir().listFiles();
        JSONArray arr = new JSONArray();
        if (all != null) {
            Arrays.sort(all, (x, y) -> y.getName().compareTo(x.getName()));
            for (File f : all) {
                if (!f.getName().endsWith(".json")) continue;
                JSONObject o = new JSONObject();
                String n = f.getName();
                o.put("id", n);
                o.put("mod", f.lastModified());
                o.put("size", f.length());
                int us = n.indexOf('_');
                o.put("reason", us > 0 ? n.substring(us + 1, n.length() - 5) : "");
                arr.put(o);
            }
        }
        JSONObject r = ok();
        r.put("items", arr);
        return r;
    }

    private JSONObject snapRead(String id) throws Exception {
        if (id.contains("/") || id.contains("..")) return err("nome non valido");
        File f = new File(snapDir(), id);
        if (!f.exists()) return err("copia non trovata");
        JSONObject r = ok();
        r.put("text", readFile(f));
        return r;
    }

    private JSONObject appInfo() throws Exception {
        JSONObject r = ok();
        PackageInfo pi = act.getPackageManager().getPackageInfo(act.getPackageName(), 0);
        r.put("version", pi.versionName);
        r.put("android", android.os.Build.VERSION.RELEASE);
        return r;
    }
}
