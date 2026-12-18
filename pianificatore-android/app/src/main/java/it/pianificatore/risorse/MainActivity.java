package it.pianificatore.risorse;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.view.View;
import android.content.pm.ApplicationInfo;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Contenitore Android del Pianificatore risorse.
 * L'interfaccia è in assets/www (HTML/JS, completamente offline); questa activity
 * fornisce la WebView e i servizi nativi: archivio locale, backup su cartella/file
 * tramite Storage Access Framework, esportazioni, condivisione e stampa.
 */
public class MainActivity extends ComponentActivity {

    static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";

    WebView web;
    Bridge bridge;

    /** Richiesta in attesa del risultato di un selettore di sistema. */
    private String pendingId;
    private String pendingKind;
    private JSONObject pendingArgs;
    private ActivityResultLauncher<Intent> launcher;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFFFFFFFF);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets b = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime());
            v.setPadding(b.left, b.top, b.right, b.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(getWindow(), root);
        ic.setAppearanceLightStatusBars(true);
        ic.setAppearanceLightNavigationBars(true);

        launcher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(), this::onPickerResult);

        bridge = new Bridge(this);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) s.setForceDark(WebSettings.FORCE_DARK_OFF);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(bridge, "AndroidBridge");
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.d("PianificatoreJS", m.messageLevel() + " " + m.message() + " @" + m.sourceId() + ":" + m.lineNumber());
                return true;
            }
        });

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("appassets.androidplatform.net".equals(u.getHost())) return false;
                openExternal(u);
                return true;
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                web.evaluateJavascript("(window.appBack&&window.appBack())?'1':'0'", v -> {
                    if (v == null || !v.contains("1")) {
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);
                    }
                });
            }
        });

        web.loadUrl(START_URL);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript("window.appResume&&window.appResume()", null);
    }

    @Override
    protected void onPause() {
        web.evaluateJavascript("window.appFlush&&window.appFlush()", null);
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        bridge.shutdown();
        web.destroy();
        super.onDestroy();
    }

    void openExternal(Uri u) {
        try {
            String sc = u.getScheme() == null ? "" : u.getScheme();
            Intent i = sc.equals("tel") ? new Intent(Intent.ACTION_DIAL, u) : new Intent(Intent.ACTION_VIEW, u);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            toast("Nessuna app disponibile per aprire il collegamento");
        }
    }

    void toast(String msg) {
        runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_SHORT).show());
    }

    /** Invia la risposta (JSON) alla promessa JavaScript identificata da id. */
    void reply(String id, JSONObject result) {
        final String js = "window.__nativeCb(" + JSONObject.quote(id) + "," + JSONObject.quote(result.toString()) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    /* ------------------------------------------------------------------ */
    /* Selettori di sistema (cartella, file, salva con nome)               */
    /* ------------------------------------------------------------------ */

    private boolean beginPick(String id, String kind, JSONObject args) {
        if (pendingId != null) {
            reply(id, Bridge.err("Un'altra selezione è già in corso"));
            return false;
        }
        pendingId = id;
        pendingKind = kind;
        pendingArgs = args;
        return true;
    }

    private void launch(Intent i) {
        try {
            launcher.launch(i);
        } catch (ActivityNotFoundException e) {
            String id = pendingId;
            clearPending();
            reply(id, Bridge.err("Selettore di file non disponibile su questo dispositivo"));
        }
    }

    private void clearPending() {
        pendingId = null;
        pendingKind = null;
        pendingArgs = null;
    }

    void pickFolder(String id) {
        if (!beginPick(id, "folder", null)) return;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        Uri init = bridge.backup.initialUri();
        if (init != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, init);
        launch(i);
    }

    /** kind: "file" = collega come destinazione del backup; "import" = leggi una volta. */
    void pickFile(String id, String kind) {
        if (!beginPick(id, kind, null)) return;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream", "text/json"});
        int fl = Intent.FLAG_GRANT_READ_URI_PERMISSION;
        if (kind.equals("file")) fl |= Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION;
        i.addFlags(fl);
        Uri init = bridge.backup.initialUri();
        if (init != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, init);
        launch(i);
    }

    void saveAs(String id, JSONObject args) {
        if (!beginPick(id, "saveas", args)) return;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(args.optString("mime", "application/octet-stream"));
        i.putExtra(Intent.EXTRA_TITLE, args.optString("name", "export"));
        Uri init = bridge.backup.initialUri();
        if (init != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, init);
        launch(i);
    }

    private void onPickerResult(ActivityResult res) {
        final String id = pendingId, kind = pendingKind;
        final JSONObject args = pendingArgs;
        clearPending();
        if (id == null) return;
        final Intent data = res.getData();
        final Uri uri = (res.getResultCode() == RESULT_OK && data != null) ? data.getData() : null;
        if (uri == null) {
            reply(id, Bridge.cancelled());
            return;
        }
        final int flags = data.getFlags();
        bridge.remote.execute(() -> {
            JSONObject r;
            try {
                switch (kind) {
                    case "folder":
                        r = bridge.backup.onFolderPicked(uri, flags);
                        break;
                    case "file":
                        r = bridge.backup.onFilePicked(uri, flags);
                        break;
                    case "import":
                        r = bridge.backup.readOnce(uri);
                        break;
                    case "saveas":
                        r = writeExport(uri, args);
                        break;
                    default:
                        r = Bridge.err("Operazione sconosciuta");
                }
            } catch (Throwable t) {
                r = Bridge.err(Bridge.msg(t));
            }
            reply(id, r);
        });
    }

    private JSONObject writeExport(Uri uri, JSONObject args) throws Exception {
        byte[] bytes = Base64.decode(args.optString("b64", ""), Base64.DEFAULT);
        try (OutputStream os = getContentResolver().openOutputStream(uri, "wt")) {
            if (os == null) throw new Exception("Impossibile scrivere il file");
            os.write(bytes);
        }
        JSONObject r = Bridge.ok();
        r.put("name", Backup.displayName(getContentResolver(), uri, args.optString("name")));
        return r;
    }

    /* ------------------------------------------------------------------ */
    /* Condivisione e stampa                                               */
    /* ------------------------------------------------------------------ */

    void share(String id, JSONObject args) {
        try {
            String name = args.optString("name", "export").replaceAll("[\\\\/:*?\"<>|]", "_");
            byte[] bytes = Base64.decode(args.optString("b64", ""), Base64.DEFAULT);
            File dir = new File(getCacheDir(), "exports");
            if (!dir.exists() && !dir.mkdirs()) throw new Exception("cache non disponibile");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) //noinspection ResultOfMethodCallIgnored
                f.delete();
            File f = new File(dir, name);
            try (FileOutputStream fo = new FileOutputStream(f)) {
                fo.write(bytes);
            }
            Uri u = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(args.optString("mime", "application/octet-stream"));
            send.putExtra(Intent.EXTRA_STREAM, u);
            send.putExtra(Intent.EXTRA_SUBJECT, name);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Condividi " + name);
            startActivity(chooser);
            reply(id, Bridge.ok());
        } catch (Throwable t) {
            reply(id, Bridge.err(Bridge.msg(t)));
        }
    }

    void printPdf(String id, JSONObject args) {
        try {
            byte[] bytes = Base64.decode(args.optString("b64", ""), Base64.DEFAULT);
            String name = args.optString("name", "programma");
            PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
            PrintAttributes.MediaSize ms = PrintAttributes.MediaSize.ISO_A3;
            if (args.optBoolean("landscape", true)) ms = ms.asLandscape();
            PrintAttributes attrs = new PrintAttributes.Builder()
                    .setMediaSize(ms)
                    .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                    .build();
            pm.print(name, new PdfPrintAdapter(bytes, name), attrs);
            reply(id, Bridge.ok());
        } catch (Throwable t) {
            reply(id, Bridge.err(Bridge.msg(t)));
        }
    }
}
