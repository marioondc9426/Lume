package com.lume.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.Toast;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Lume no Android: o mesmo index.html dentro de um WebView. As chamadas /api/... nao vao para um servidor:
 * o lume-backend.js (o mesmo do iPhone) responde dentro da propria pagina. A pagina vem em assets/www.
 */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 11, REQ_SAVE = 12, REQ_MIC = 13;
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingPerm;
    private String pendingName, pendingText;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.parseColor("#1B1B1F"));
        getWindow().setNavigationBarColor(Color.parseColor("#1B1B1F"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#1B1B1F"));
        web.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // o som da tela de carregamento
        // a pagina e um arquivo local e precisa falar com as APIs dos provedores e com o Ollama do PC (http na rede local): libera so para este app
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "LumeAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); String sc = u.getScheme();
                if ("http".equals(sc) || "https".equals(sc) || "mailto".equals(sc) || "tel".equals(sc)) { openExternal(u); return true; }   // links de fora abrem no navegador
                return false;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    boolean mic = false;
                    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) mic = true;
                    if (!mic) { req.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); return; }
                    pendingPerm = req;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                });
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try { startActivityForResult(p.createIntent(), REQ_FILE); } catch (ActivityNotFoundException e) { fileCallback = null; cb.onReceiveValue(null); return false; }
                return true;
            }
            @Override public boolean onJsAlert(WebView v, String url, String msg, final JsResult r) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setCancelable(false).setPositiveButton("OK", (d, w) -> r.confirm()).show(); return true;
            }
            @Override public boolean onJsConfirm(WebView v, String url, String msg, final JsResult r) {
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setCancelable(false)
                    .setPositiveButton("OK", (d, w) -> r.confirm()).setNegativeButton("Cancelar", (d, w) -> r.cancel()).show(); return true;
            }
            @Override public boolean onJsPrompt(WebView v, String url, String msg, String def, final JsPromptResult r) {
                final EditText in = new EditText(MainActivity.this); in.setText(def);
                new AlertDialog.Builder(MainActivity.this).setMessage(msg).setView(in).setCancelable(false)
                    .setPositiveButton("OK", (d, w) -> r.confirm(in.getText().toString())).setNegativeButton("Cancelar", (d, w) -> r.cancel()).show(); return true;
            }
        });
        if (b != null) web.restoreState(b); else web.loadUrl("file:///android_asset/www/index.html");
    }

    private void openExternal(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { Toast.makeText(this, "Nenhum app para abrir esse link.", Toast.LENGTH_SHORT).show(); }
    }

    /** o que a pagina chama (window.LumeAndroid.share): "Salvar como..." para exportar contas */
    private class Bridge {
        @JavascriptInterface public void share(String name, String text) {
            runOnUiThread(() -> {
                pendingName = name; pendingText = text;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name == null ? "lume.json" : name);
                try { startActivityForResult(i, REQ_SAVE); } catch (ActivityNotFoundException e) { Toast.makeText(MainActivity.this, "Não consegui abrir o seletor de arquivos.", Toast.LENGTH_LONG).show(); }
            });
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(res == RESULT_OK && data != null ? WebChromeClient.FileChooserParams.parseResult(res, data) : null);
            fileCallback = null;
        } else if (req == REQ_SAVE) {
            if (res == RESULT_OK && data != null && data.getData() != null && pendingText != null) {
                try (OutputStream o = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    o.write(pendingText.getBytes(StandardCharsets.UTF_8));
                    Toast.makeText(this, "Arquivo salvo.", Toast.LENGTH_SHORT).show();
                } catch (Exception e) { Toast.makeText(this, "Não consegui salvar o arquivo.", Toast.LENGTH_LONG).show(); }
            }
            pendingText = null; pendingName = null;
        }
    }

    @Override public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        if (req == REQ_MIC && pendingPerm != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingPerm.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else pendingPerm.deny();
            pendingPerm = null;
        }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override public void onBackPressed() { moveTaskToBack(true); }   // a pagina nao usa historico: voltar so esconde o app
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
