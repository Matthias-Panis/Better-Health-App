package com.betterhealth.app;

import android.content.Context;
import android.net.http.HttpResponseCache;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Fetches OpenStreetMap tiles for the route map on behalf of the page, with a User-Agent that
 * names this app, as the OSM tile usage policy asks (a page loaded from file:// sends no Referer).
 * Tiles are cached on the phone (up to 30 MB), so a route seen before needs no new downloads.
 */
final class TileProxy {
    private static final String HOST = "tile.openstreetmap.org";
    private static final String USER_AGENT = "BetterHealth/0.1 (personal Android app; Health Connect viewer)";

    private TileProxy() {}

    static void installCache(Context c) {
        try {
            if (HttpResponseCache.getInstalled() == null) {
                HttpResponseCache.install(new File(c.getCacheDir(), "tiles"), 30L * 1024 * 1024);
            }
        } catch (Exception ignored) {
            // no cache: tiles are simply downloaded again
        }
    }

    /** A response for an OSM tile request, or null to let the WebView handle the request itself. */
    static WebResourceResponse intercept(WebResourceRequest req) {
        if (req.getUrl() == null || !HOST.equals(req.getUrl().getHost())) return null;
        try {
            HttpURLConnection con = (HttpURLConnection) new URL(req.getUrl().toString()).openConnection();
            con.setRequestProperty("User-Agent", USER_AGENT);
            con.setUseCaches(true);
            con.setConnectTimeout(10000);
            con.setReadTimeout(15000);
            if (con.getResponseCode() != 200) return null;
            InputStream in = con.getInputStream();
            return new WebResourceResponse("image/png", null, in);
        } catch (Exception e) {
            return null;
        }
    }
}
