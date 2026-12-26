package com.filemon.patungan;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Shows the bundled web app. No internet permission: every file comes from the APK. */
public class MainActivity extends Activity {
    private static final String HOST = "patungan.app";
    private WebView web;
    private ValueCallback<Uri[]> picker;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void share(String text) {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(send, "Bagikan"));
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
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(Intent.createChooser(pick, "Pilih foto struk"), 1);
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/");
    }

    /** Back goes to the previous step first, then leaves the app. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("backStep()", new ValueCallback<String>() {
            public void onReceiveValue(String moved) { if (!"true".equals(moved)) finish(); }
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != 1 || picker == null) return;
        picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picker = null;
    }
}
