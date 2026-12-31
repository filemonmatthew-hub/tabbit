package com.filemon.patungan;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Shows the bundled web app. Every file comes from the APK; the network is only used for the optional login and sync. */
public class MainActivity extends Activity {
    private static final String HOST = "patungan.app";
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private String saveContent;
    private PermissionRequest camera;

    private static final String LOGIN = "https://tozapthygvqcebepanel.supabase.co/auth/v1/authorize?";
    private String loginResult;

    /** Keeps the link Google login came back with until the page asks for it. */
    private synchronized String login(String next) { String old = loginResult; loginResult = next; return old; }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getData() == null) return;
        login(intent.getDataString());
        web.evaluateJavascript("window.akunKembali&&akunKembali()", null);
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state == null && getIntent().getData() != null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0)
            login(getIntent().getDataString());
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.addJavascriptInterface(new Object() {
            /** Google refuses to sign in inside a WebView, so the login page opens in the browser. */
            @JavascriptInterface public void openLogin(String url) {
                if (url.startsWith(LOGIN)) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            }
            @JavascriptInterface public String takeLogin() { return login(null); }
            @JavascriptInterface public void share(String text) {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(send, "Bagikan"));
            }
            @JavascriptInterface public void shareImage(String base64) {
                try (FileOutputStream out = new FileOutputStream(new File(getCacheDir(), "struk.png"))) {
                    out.write(android.util.Base64.decode(base64, android.util.Base64.DEFAULT));
                } catch (IOException e) { return; }
                Intent send = new Intent(Intent.ACTION_SEND).setType("image/png")
                    .putExtra(Intent.EXTRA_STREAM, ShareProvider.URI).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri("struk", ShareProvider.URI));
                startActivity(Intent.createChooser(send, "Bagikan struk").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            }
            @JavascriptInterface public void saveFile(final String name, final String type, final String content) {
                runOnUiThread(new Runnable() { public void run() {
                    saveContent = content;
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), 2);
                } });
            }
        }, "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
                String type = path.endsWith(".js") ? "application/javascript" : path.endsWith(".html") ? "text/html" : path.endsWith(".svg") ? "image/svg+xml" : "application/octet-stream";
                try {
                    // .gz files are stored under another name so the packager leaves them alone
                    return new WebResourceResponse(type, "UTF-8", getAssets().open(path.endsWith(".gz") ? path + ".bin" : path));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
                }
            }
            // API 24+ (the build jar is API 23, so no @Override)
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            /** The receipt camera: only for our own page, only video, and only after Android's own permission. */
            @Override public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() { public void run() {
                    boolean video = false;
                    for (String r : request.getResources()) video |= PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r);
                    if (!video || !HOST.equals(request.getOrigin().getHost())) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { allowCamera(request); return; }
                    if (camera != null) camera.deny();
                    camera = request;
                    requestPermissions(new String[] { Manifest.permission.CAMERA }, 3);
                } });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) { if (camera == request) camera = null; }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                // the page has two file inputs: receipt photos and backup files
                boolean photo = false;
                for (String t : params.getAcceptTypes()) photo |= t.startsWith("image");
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).setType(photo ? "image/*" : "*/*").addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(Intent.createChooser(pick, photo ? "Pilih foto struk" : "Pilih file backup"), 1);
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/");
    }

    private static void allowCamera(PermissionRequest request) { request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE }); }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != 3 || camera == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) allowCamera(camera); else camera.deny();
        camera = null;
    }

    /** Back goes to the previous step first, then leaves the app. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("backStep()", new ValueCallback<String>() {
            public void onReceiveValue(String moved) { if (!"true".equals(moved)) finish(); }
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request == 2 && result == RESULT_OK && data != null && data.getData() != null && saveContent != null) {
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                out.write(saveContent.getBytes("UTF-8"));
                web.evaluateJavascript("fileSaved()", null);
            } catch (IOException e) {
                web.evaluateJavascript("toast('Gagal menyimpan file')", null);
            }
            saveContent = null;
        }
        if (request != 1 || picker == null) return;
        picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picker = null;
    }
}
