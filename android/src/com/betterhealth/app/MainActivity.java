package com.betterhealth.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.Display;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final int REQ_HEALTH = 42;
    private static final int MAX_SHARED = 20 * 1024 * 1024;
    private WebView web;
    private HealthSync health; // null below Android 14
    private boolean pageReady = false;
    private String pendingShare; // a shared file waiting for the page: JSON {name, mime, text}
    private String pendingStrava; // Strava's login redirect waiting for the page: JSON {code, error, scope}

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        applySystemBars();
        TileProxy.installCache(this);
        if (Build.VERSION.SDK_INT >= 34) {
            health = new HealthSync(this, new HealthSync.Js() {
                @Override public void call(String script) { runJs(script); }
            });
        }
        web = createWebView();
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        handleShared(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShared(intent);
    }

    // ---------------------------------------------------------------- shared GPX files

    private void handleShared(final Intent intent) {
        if (intent == null) return;
        if (StravaLink.isRedirect(intent)) {
            deliverStrava(StravaLink.redirectJson(intent));
            intent.setData(null); // handled: not again when Android restores the app
            return;
        }
        String a = intent.getAction();
        if (!Intent.ACTION_SEND.equals(a) && !Intent.ACTION_VIEW.equals(a) && !Intent.ACTION_SEND_MULTIPLE.equals(a)) return;
        logShare(intent);
        new Thread(new Runnable() {
            @Override public void run() {
                String json = readShared(intent);
                if (json != null) deliverShare(json);
            }
        }).start();
    }

    /** Writes what another app shared to logcat (tag BetterHealth), to see how apps label files. */
    private void logShare(Intent i) {
        StringBuilder b = new StringBuilder("share action=" + i.getAction() + " type=" + i.getType() + " data=" + i.getData());
        if (i.getExtras() != null) b.append(" extras=").append(i.getExtras().keySet());
        if (i.getClipData() != null) {
            for (int k = 0; k < i.getClipData().getItemCount(); k++) {
                Uri u = i.getClipData().getItemAt(k).getUri();
                b.append(" item").append(k).append("=").append(u);
                if (u != null) b.append(" (").append(getContentResolver().getType(u)).append(", ").append(displayName(u)).append(")");
            }
        }
        Log.i("BetterHealth", b.toString());
    }

    /** {name, mime, text} of the shared file or text; null when nothing could be read. */
    private String readShared(Intent i) {
        try {
            Uri uri = Intent.ACTION_VIEW.equals(i.getAction()) ? i.getData() : sharedUri(i);
            JSONObject o = new JSONObject();
            o.put("mime", i.getType() == null ? JSONObject.NULL : i.getType());
            if (uri != null) {
                o.put("name", displayName(uri));
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in == null) return null;
                    o.put("text", readAll(in));
                }
            } else {
                CharSequence text = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
                if (text == null) return null;
                o.put("name", JSONObject.NULL);
                o.put("text", text.toString());
            }
            return o.toString();
        } catch (Exception e) {
            return null;
        }
    }

    /** The shared file: the GPX one when several files are shared at once, else the first. */
    private Uri sharedUri(Intent i) {
        if (Intent.ACTION_SEND.equals(i.getAction())) {
            Uri u = (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) return u;
        }
        if (i.getClipData() == null) return null;
        Uri first = null;
        for (int k = 0; k < i.getClipData().getItemCount(); k++) {
            Uri u = i.getClipData().getItemAt(k).getUri();
            if (u == null) continue;
            if (first == null) first = u;
            String name = displayName(u);
            if (name != null && name.toLowerCase().endsWith(".gpx")) return u;
        }
        return first;
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) { }
        return uri.getLastPathSegment();
    }

    private static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n);
            if (out.size() > MAX_SHARED) throw new IOException("too large");
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private void deliverStrava(final String json) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (pageReady) runJs("window.onStravaRedirect && window.onStravaRedirect(" + json + ")");
                else pendingStrava = json;
            }
        });
    }

    private void deliverShare(final String json) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (pageReady) runJs("window.onShared && window.onShared(" + json + ")");
                else pendingShare = json;
            }
        });
    }

    // ---------------------------------------------------------------- web view

    private WebView createWebView() {
        WebView w = new WebView(this);
        w.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        w.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return TileProxy.intercept(req);
            }

            @Override public void onPageFinished(WebView view, String url) {
                pageReady = true;
                if (pendingShare != null) { deliverShare(pendingShare); pendingShare = null; }
                if (pendingStrava != null) { deliverStrava(pendingStrava); pendingStrava = null; }
            }
        });
        // Page console messages and errors go to logcat (tag BetterHealth), for debugging.
        w.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i("BetterHealth", m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return true;
            }
        });
        w.addJavascriptInterface(new Bridge(), "Android");
        w.setVerticalScrollBarEnabled(false); // no scroll bar on the right
        w.setHorizontalScrollBarEnabled(false);
        return w;
    }

    /** Status and navigation bar in the page color, with dark icons on the light background. */
    private void applySystemBars() {
        boolean dark = ThemeColors.isDark(this);
        int bg = dark ? Color.BLACK : Color.parseColor("#F6F3F1");
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        int flags = 0;
        if (!dark) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        applySystemBars();
    }

    @Override
    protected void onResume() {
        super.onResume();
        applySystemBars();
        if (pageReady) runJs("window.onAppResume && window.onAppResume()");
    }

    void runJs(final String script) {
        runOnUiThread(new Runnable() {
            @Override public void run() { web.evaluateJavascript(script, null); }
        });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code != REQ_HEALTH) return;
        runJs("window.onHealthStatus && window.onHealthStatus()");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack && window.onBack()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String value) {
                if (!"true".equals(value)) MainActivity.super.onBackPressed();
            }
        });
    }

    private String appInfoJson() {
        try {
            android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            JSONObject o = new JSONObject();
            o.put("version", pi.versionName);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("device", Build.MANUFACTURER + " " + Build.MODEL);
            return o.toString();
        } catch (Exception e) {
            return null;
        }
    }

    /** Larger data (the health cache) lives in a file rather than SharedPreferences. */
    private File dataFile(String key) {
        return new File(getFilesDir(), key.replaceAll("[^A-Za-z0-9_-]", "_") + ".json");
    }

    /** JavaScript interface: calls arrive on a background thread, so UI work is posted to the UI thread. */
    class Bridge {
        private final SharedPreferences prefs = getSharedPreferences("data", Context.MODE_PRIVATE);

        @JavascriptInterface public String load(String key) { return prefs.getString(key, null); }

        @JavascriptInterface public void save(String key, String value) { prefs.edit().putString(key, value).apply(); }

        @JavascriptInterface
        public String loadFile(String key) {
            File f = dataFile(key);
            if (!f.isFile()) return null;
            try (InputStream in = new FileInputStream(f)) { return readAll(in); } catch (IOException e) { return null; }
        }

        @JavascriptInterface
        public boolean saveFile(String key, String value) {
            File f = dataFile(key), tmp = new File(f.getPath() + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(value.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) {
                return false;
            }
            return tmp.renameTo(f);
        }

        @JavascriptInterface public String appInfo() { return appInfoJson(); }

        /**
         * Lets the PC record a performance timeline of the app over adb (scripts/trace-phone.mjs), or stops it.
         * Only on while Show frame rate is on in Debug: anyone with adb access to the phone could inspect the page.
         */
        @JavascriptInterface
        public void inspectable(final boolean on) {
            runOnUiThread(new Runnable() { @Override public void run() { WebView.setWebContentsDebuggingEnabled(on); } });
        }

        /** The screen's refresh rate now, in Hz, as Android reports it (with adaptive motion smoothness it changes). */
        @JavascriptInterface
        public float refreshRate() {
            Display d = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
            return d != null ? d.getRefreshRate() : 0f;
        }

        /** Opens Strava's login page or API settings (in the Strava app or the browser); no other URLs. */
        @JavascriptInterface
        public boolean stravaOpen(String url) {
            if (!StravaLink.isLoginUrl(url)) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); return true; } catch (ActivityNotFoundException e) { return false; }
        }

        /** An HTTPS request to www.strava.com; the answer arrives in window.onStravaHttp(id, {status, body}). */
        @JavascriptInterface
        public void stravaHttp(final String id, final String method, final String url, final String form, final String token) {
            new Thread(new Runnable() {
                @Override public void run() {
                    String res = StravaLink.request(method, url, form, token);
                    runJs("window.onStravaHttp && window.onStravaHttp(" + JSONObject.quote(id) + ", " + res + ")");
                }
            }).start();
        }

        /** The trend the Weight Trend app shares with this app only (its TrendProvider), as JSON, or null. */
        @JavascriptInterface
        public String weightTrend() {
            try (Cursor c = getContentResolver().query(Uri.parse("content://com.weightlogger.app.trend/trend"), null, null, null, null)) {
                return c != null && c.moveToFirst() ? c.getString(0) : null;
            } catch (Exception e) {
                return null; // not installed, an older version, or not allowed
            }
        }

        /** Opens the Weight Trend app; false when it is not installed. */
        @JavascriptInterface
        public boolean openWeightTrend() {
            Intent i = getPackageManager().getLaunchIntentForPackage("com.weightlogger.app");
            if (i == null) return false;
            startActivity(i);
            return true;
        }

        /** Opens the share sheet with a PNG the page drew (base64), named `name`.png (share.js). */
        @JavascriptInterface
        public void sharePng(String base64, String name) { PageShot.share(MainActivity.this, base64, name); }

        @JavascriptInterface public String themeColors() { return ThemeColors.json(MainActivity.this); }

        /** The phone's animation speed (Developer options, or 0 with "Remove animations"): 1 is normal. */
        @JavascriptInterface public float animationScale() {
            return android.provider.Settings.Global.getFloat(getContentResolver(), android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
        }

        /** "unsupported" below Android 14, otherwise a JSON object of granted permissions. */
        @JavascriptInterface
        public String hcPermissions() {
            if (health == null || !health.available()) return "unsupported";
            return health.permissionsJson();
        }

        @JavascriptInterface
        public void hcConnect() {
            if (health == null || !health.available()) return;
            runOnUiThread(new Runnable() {
                @Override public void run() { requestPermissions(health.permissionsToRequest(), REQ_HEALTH); }
            });
        }

        @JavascriptInterface
        public void hcOpenSettings() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        startActivity(new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS"));
                    } catch (ActivityNotFoundException e) {
                        runJs("window.toast && window.toast('Health Connect settings not found')");
                    }
                }
            });
        }

        @JavascriptInterface
        public void hcSync(final double sinceMs, final double heartSinceMs, final double stepsSinceMs, final String stepSource) {
            if (health == null) return;
            runOnUiThread(new Runnable() {
                @Override public void run() { health.sync((long) sinceMs, (long) heartSinceMs, (long) stepsSinceMs, stepSource); }
            });
        }

        @JavascriptInterface
        public void hcStepsHistory(final double untilMs, final String stepSource) {
            if (health == null) return;
            runOnUiThread(new Runnable() {
                @Override public void run() { health.stepsHistory((long) untilMs, stepSource); }
            });
        }

        @JavascriptInterface
        public void hcStepSources() {
            if (health == null) return;
            runOnUiThread(new Runnable() {
                @Override public void run() { health.stepSources(); }
            });
        }

        @JavascriptInterface
        public void hcSession(final String id, final double startMs, final double endMs) {
            if (health == null) return;
            runOnUiThread(new Runnable() {
                @Override public void run() { health.sessionDetail(id, (long) startMs, (long) endMs); }
            });
        }

        @JavascriptInterface
        public void hcProbe() {
            if (health == null) return;
            runOnUiThread(new Runnable() {
                @Override public void run() { health.probe(); }
            });
        }
    }
}
