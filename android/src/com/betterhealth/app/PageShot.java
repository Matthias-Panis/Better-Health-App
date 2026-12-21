package com.betterhealth.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/**
 * Shares an image the page drew (share.js): saves the PNG in cache/share and opens Android's share
 * sheet with it (through ShareProvider). Nothing is sent anywhere unless the user picks an app there.
 */
final class PageShot {
    private PageShot() { }

    /** Saves the PNG (base64) as `name`.png on a worker thread, then opens the share sheet. */
    static void share(final Activity a, final String base64, final String name) {
        new Thread(new Runnable() {
            @Override public void run() {
                final File f = save(a, base64, name);
                a.runOnUiThread(new Runnable() {
                    @Override public void run() {
                        if (f == null) { toast(a, "Could not save the image"); return; }
                        a.startActivity(Intent.createChooser(sendIntent(ShareProvider.uriFor(f)), null));
                    }
                });
            }
        }).start();
    }

    private static Intent sendIntent(Uri uri) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("image/png");
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri("", uri)); // the share sheet shows it as a preview
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return send;
    }

    /** Writes the PNG, removing earlier ones first. Null when it is not a PNG or could not be written. */
    private static File save(Activity a, String base64, String name) {
        byte[] png;
        try { png = Base64.decode(base64, Base64.DEFAULT); } catch (IllegalArgumentException e) { return null; }
        if (png.length < 8 || png[1] != 'P' || png[2] != 'N' || png[3] != 'G') return null;
        File dir = ShareProvider.dir(a);
        if (!dir.isDirectory() && !dir.mkdirs()) return null;
        File[] old = dir.listFiles();
        if (old != null) for (File o : old) o.delete();
        String safe = name == null ? "" : name.replaceAll("[^A-Za-z0-9 ._-]", "").trim();
        File f = new File(dir, (safe.isEmpty() || safe.startsWith(".") ? "Better Health" : safe) + ".png");
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(png);
            return f;
        } catch (IOException e) {
            return null;
        }
    }

    private static void toast(Activity a, String msg) {
        android.widget.Toast.makeText(a, msg, android.widget.Toast.LENGTH_SHORT).show();
    }
}
