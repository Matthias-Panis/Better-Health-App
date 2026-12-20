package com.betterhealth.app;

import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.RestingHeartRateRecord;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Heart rate per local day: lowest, highest and average reading, the lowest 30-minute average
 * (an estimate of the resting heart rate) and, when an app writes it, the resting heart rate.
 * [{date, min, max, avg, low, rest?}]
 */
final class HeartSync {
    private static final long BIN_MS = 5 * 60_000L;
    private static final int WINDOW_BINS = 6;  // 30 minutes
    private static final int MIN_BINS = 4;     // at least 20 of those 30 minutes measured

    private final HealthSync hs;

    HeartSync(HealthSync hs) { this.hs = hs; }

    void daily(final Instant from, final ZoneId zone, final HealthSync.Done<JSONArray> done) {
        hs.readAll(HeartRateRecord.class, from, Instant.now(), new HealthSync.Done<List<HeartRateRecord>>() {
            @Override public void ok(List<HeartRateRecord> list) {
                final Map<String, Day> days = new TreeMap<>();
                for (HeartRateRecord r : list)
                    for (HeartRateRecord.HeartRateSample s : r.getSamples()) {
                        String date = s.getTime().atZone(zone).toLocalDate().toString();
                        Day d = days.get(date);
                        if (d == null) days.put(date, d = new Day());
                        d.add(s.getTime().toEpochMilli(), s.getBeatsPerMinute());
                    }
                resting(from, zone, days, done);
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    /** Adds the resting heart rate an app wrote (the last one of each day); skipped without permission. */
    private void resting(Instant from, final ZoneId zone, final Map<String, Day> days, final HealthSync.Done<JSONArray> done) {
        if (!hs.granted(HealthSync.P + "READ_RESTING_HEART_RATE")) { deliver(days, done); return; }
        hs.readAll(RestingHeartRateRecord.class, from, Instant.now(), new HealthSync.Done<List<RestingHeartRateRecord>>() {
            @Override public void ok(List<RestingHeartRateRecord> list) {
                for (RestingHeartRateRecord r : list) {
                    String date = r.getTime().atZone(zone).toLocalDate().toString();
                    Day d = days.get(date);
                    if (d == null) days.put(date, d = new Day());
                    d.rest = r.getBeatsPerMinute();
                }
                deliver(days, done);
            }

            @Override public void fail(String msg) { deliver(days, done); }
        });
    }

    private static void deliver(Map<String, Day> days, HealthSync.Done<JSONArray> done) {
        JSONArray a = new JSONArray();
        try {
            for (Map.Entry<String, Day> e : days.entrySet()) a.put(e.getValue().json(e.getKey()));
        } catch (Exception ex) { done.fail(ex.toString()); return; }
        done.ok(a);
    }

    /** One day's readings, kept as 5-minute averages. */
    private static final class Day {
        long min = Long.MAX_VALUE, max = 0, sum = 0, n = 0, rest = 0;
        final TreeMap<Long, long[]> bins = new TreeMap<>();  // bin -> {sum, count}

        void add(long t, long bpm) {
            min = Math.min(min, bpm);
            max = Math.max(max, bpm);
            sum += bpm;
            n++;
            long[] b = bins.get(t / BIN_MS);
            if (b == null) bins.put(t / BIN_MS, b = new long[2]);
            b[0] += bpm;
            b[1]++;
        }

        /** The lowest average over 30 minutes, from the 5-minute averages; 0 without enough readings. */
        long lowest30() {
            double best = Double.MAX_VALUE;
            for (long start : bins.keySet()) {
                double s = 0;
                int k = 0;
                for (Map.Entry<Long, long[]> e : bins.subMap(start, start + WINDOW_BINS).entrySet()) {
                    s += (double) e.getValue()[0] / e.getValue()[1];
                    k++;
                }
                if (k >= MIN_BINS) best = Math.min(best, s / k);
            }
            return best == Double.MAX_VALUE ? 0 : Math.round(best);
        }

        JSONObject json(String date) throws Exception {
            JSONObject o = new JSONObject().put("date", date);
            if (n > 0) o.put("min", min).put("max", max).put("avg", Math.round((double) sum / n)).put("low", lowest30());
            if (rest > 0) o.put("rest", rest);
            return o;
        }
    }
}
