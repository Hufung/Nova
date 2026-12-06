package com.hufung.nova;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

public final class MainActivity extends Activity {

    private WebView web;
    private SpeechEngine speech;
    private static final int REQ_RECORD = 7;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "NovaAndroid");
        setContentView(web);

        speech = new SpeechEngine(this, new SpeechEngine.Callback() {
            @Override public void onState(String state) { call("novaSpeechState", state); }
            @Override public void onPartial(String text) { call("novaSpeechPartial", text); }
            @Override public void onResult(String text) { call("novaSpeechResult", text); }
            @Override public void onGrammar(Grammar.Result result) {
                call("novaSpeechGrammar", result == null ? "" : result.corrected);
            }
            @Override public void onError(String message) { call("novaSpeechError", message); }
        });
        web.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RECORD) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) {
                speech.loadModel();
                speech.start();
            } else {
                call("novaSpeechError", "Microphone permission denied");
            }
        }
    }

    /** Safely invoke an optional window callback with a JSON-encoded string argument. */
    private void call(final String fn, final String arg) {
        if (web == null) return;
        final String js = "javascript:if(window." + fn + ")window." + fn + "("
                + JSONObject.quote(arg == null ? "" : arg) + ")";
        runOnUiThread(new Runnable() {
            @Override public void run() { web.evaluateJavascript(js, null); }
        });
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    public final class Bridge {
        @JavascriptInterface
        public void toast(String message) {
            Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show();
        }

        @JavascriptInterface
        public String platform() { return "android"; }

        @JavascriptInterface
        public boolean hasDictation() { return true; }

        @JavascriptInterface
        public void startDictation() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                            != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_RECORD);
                    } else {
                        speech.loadModel();
                        speech.start();
                    }
                }
            });
        }

        @JavascriptInterface
        public void stopDictation() {
            runOnUiThread(new Runnable() {
                @Override public void run() { speech.stop(); }
            });
        }
    }
}
