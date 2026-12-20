package com.betterhealth.app;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;

/** Required by Health Connect: explains what the app reads and why. */
public class PermissionsRationaleActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        TextView t = new TextView(this);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        t.setPadding(pad, pad, pad, pad);
        t.setTextSize(17);
        t.setText("Better Health reads your steps, nutrition, sleep, workouts, heart rate, resting heart rate, distance, speed, "
                + "calories and VO2 max from Health Connect to show them together on one page. "
                + "It never writes or changes your health data. Your data stays on your device and is "
                + "never sent anywhere. Only map pictures for run routes are downloaded from the internet.");
        setContentView(t);
    }
}
