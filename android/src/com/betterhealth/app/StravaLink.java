package com.betterhealth.app;

import android.content.Intent;
import android.net.Uri;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * The Android side of the Strava connection (the page does the rest, js/strava*.js): opening Strava's
 * login page, catching the redirect back (betterhealth://localhost/strava?code=...), and HTTPS requests to
 * www.strava.com only. The user's own Strava API app and tokens are kept by the page in the app's
 * private files; nothing is sent anywhere else.
 */
final class StravaLink {
    static final String HOST = "www.strava.com";

    private StravaLink() { }

    /** Is this intent Strava sending you back after the login? */
    static boolean isRedirect(Intent i) {
        Uri u = i == null ? null : i.getData();
        return u != null && "betterhealth".equals(u.getScheme()) && "localhost".equals(u.getHost()) && "/strava".equals(u.getPath());
    }

    /** {code, error, scope} from the redirect. */
    static String redirectJson(Intent i) {
        Uri u = i.getData();
        JSONObject o = new JSONObject();
        try {
            for (String k : new String[]{"code", "error", "scope"}) {
                String v = u.getQueryParameter(k);
                o.put(k, v == null ? JSONObject.NULL : v);
            }
        } catch (Exception ignored) { }
        return o.toString();
    }

    /** Only Strava's login page and its API settings (to make your API app) may be opened from the page. */
    static boolean isLoginUrl(String url) {
        Uri u = Uri.parse(url);
        String p = u.getPath();
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && p != null && (p.startsWith("/oauth/") || p.equals("/settings/api"));
    }

    /**
     * One request (call it off the main thread): {status, body}. Refuses any host but Strava's.
     * `form` is sent as application/x-www-form-urlencoded when not empty; `token` as a Bearer header.
     */
    static String request(String method, String url, String form, String token) {
        JSONObject res = new JSONObject();
        HttpURLConnection c = null;
        try {
            URL u = new URL(url);
            if (!"https".equals(u.getProtocol()) || !HOST.equals(u.getHost())) throw new SecurityException("Only " + HOST);
            c = (HttpURLConnection) u.openConnection();
            c.setRequestMethod(method);
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            if (token != null && !token.isEmpty()) c.setRequestProperty("Authorization", "Bearer " + token);
            if (form != null && !form.isEmpty()) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                try (OutputStream out = c.getOutputStream()) { out.write(form.getBytes(StandardCharsets.UTF_8)); }
            }
            int status = c.getResponseCode();
            InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            res.put("status", status);
            res.put("body", in == null ? "" : read(in));
        } catch (Exception e) {
            try { res.put("status", 0); res.put("body", String.valueOf(e.getMessage())); } catch (Exception ignored) { }
        } finally {
            if (c != null) c.disconnect();
        }
        return res.toString();
    }

    private static String read(InputStream in) throws Exception {
        try (InputStream s = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = s.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
