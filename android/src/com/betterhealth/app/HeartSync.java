package com.betterhealth.app;

import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Heart rate per local day. Lowest, highest, average and `low` (the calmest 30 minutes: resting) are of
 * the readings while awake: the time in a sleep session is left out, and its readings go to the night
 * instead (sleepMin, sleepAvg, sleepLow: on the day you woke up). Also, when an app writes it, the
 * resting heart rate.
 * [{date, min, max, avg, low, rest?, sleepMin?, sleepAvg?, sleepLow?}]
 */
final class HeartSync {
    private static final long BIN_MS = 5 * 60_000L;
    private static final int WINDOW_BINS = 6;  // 30 minutes
    private static final int MIN_BINS = 4;     // at least 20 of those 30 minutes measured
    private static final int WIDE_BINS = 12;   // an hour, for a watch that measures only every 10 or 15 minutes

    private final HealthSync hs;

    HeartSync(HealthSync hs) { this.hs = hs; }

    void daily(final Instant from, final ZoneId zone, final HealthSync.Done<JSONArray> done) {
        sleeps(from, new HealthSync.Done<List<long[]>>() {
            @Override public void ok(List<long[]> nights) { readHeart(from, zone, nights, done); }
            @Override public void fail(String msg) { readHeart(from, zone, new ArrayList<long[]>(), done); }
        });
    }

    /** The sleep sessions from a day before `from`: [{start, end}] in ms; none without permission. */
    private void sleeps(Instant from, final HealthSync.Done<List<long[]>> done) {
        if (!hs.granted(HealthSync.P + "READ_SLEEP")) { done.ok(new ArrayList<long[]>()); return; }
        hs.readAll(SleepSessionRecord.class, from.minusSeconds(86400), Instant.now(), new HealthSync.Done<List<SleepSessionRecord>>() {
            @Override public void ok(List<SleepSessionRecord> list) {
                List<long[]> out = new ArrayList<>();
                for (SleepSessionRecord r : list) out.add(new long[]{r.getStartTime().toEpochMilli(), r.getEndTime().toEpochMilli()});
                done.ok(out);
            }
            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    private void readHeart(final Instant from, final ZoneId zone, final List<long[]> nights, final HealthSync.Done<JSONArray> done) {
        hs.readAll(HeartRateRecord.class, from, Instant.now(), new HealthSync.Done<List<HeartRateRecord>>() {
            @Override public void ok(List<HeartRateRecord> list) {
                final Map<String, Day> days = new TreeMap<>();
                for (HeartRateRecord r : list)
                    for (HeartRateRecord.HeartRateSample s : r.getSamples()) {
                        long t = s.getTime().toEpochMilli(), bpm = s.getBeatsPerMinute();
                        long[] night = nightOf(nights, t);
                        if (night == null) day(days, s.getTime().atZone(zone).toLocalDate().toString()).addAwake(t, bpm);
                        else day(days, Instant.ofEpochMilli(night[1]).atZone(zone).toLocalDate().toString()).addAsleep(t, bpm);
                    }
                resting(from, zone, days, done);
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    private static Day day(Map<String, Day> days, String date) {
        Day d = days.get(date);
        if (d == null) days.put(date, d = new Day());
        return d;
    }

    /** The sleep session the time `t` falls in, or null. */
    private static long[] nightOf(List<long[]> nights, long t) {
        for (long[] n : nights) if (t >= n[0] && t < n[1]) return n;
        return null;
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
        Day now = days.get(java.time.LocalDate.now().toString());
        if (now != null) android.util.Log.i("BetterHealth", "heart today: " + now.n + " readings awake in " + now.bins.size() + " blocks of 5 min");
        try {
            for (Map.Entry<String, Day> e : days.entrySet()) a.put(e.getValue().json(e.getKey()));
        } catch (Exception ex) { done.fail(ex.toString()); return; }
        done.ok(a);
    }

    /** One day: the readings while awake, and those of the night that ended on it, each also as 5-minute averages. */
    private static final class Day {
        long min = Long.MAX_VALUE, max = 0, sum = 0, n = 0, rest = 0;
        long sMin = Long.MAX_VALUE, sSum = 0, sN = 0;
        final TreeMap<Long, long[]> bins = new TreeMap<>();       // awake: bin -> {sum, count}
        final TreeMap<Long, long[]> sleepBins = new TreeMap<>();  // asleep

        void addAwake(long t, long bpm) {
            min = Math.min(min, bpm);
            max = Math.max(max, bpm);
            sum += bpm;
            n++;
            bin(bins, t, bpm);
        }

        void addAsleep(long t, long bpm) {
            sMin = Math.min(sMin, bpm);
            sSum += bpm;
            sN++;
            bin(sleepBins, t, bpm);
        }

        private static void bin(TreeMap<Long, long[]> bins, long t, long bpm) {
            long[] b = bins.get(t / BIN_MS);
            if (b == null) bins.put(t / BIN_MS, b = new long[2]);
            b[0] += bpm;
            b[1]++;
        }

        /**
         * The calmest 30 minutes' average. A watch that measures only every 10 minutes never has enough readings in
         * 30 minutes: then the calmest hour. 0 without enough readings.
         */
        static long calmest(TreeMap<Long, long[]> bins) {
            long v = lowest(bins, WINDOW_BINS);
            return v > 0 ? v : lowest(bins, WIDE_BINS);
        }

        /** The lowest average over `window` 5-minute averages in a row, at least MIN_BINS of them measured; else 0. */
        private static long lowest(TreeMap<Long, long[]> bins, int window) {
            double best = Double.MAX_VALUE;
            for (long start : bins.keySet()) {
                double s = 0;
                int k = 0;
                for (Map.Entry<Long, long[]> e : bins.subMap(start, start + window).entrySet()) {
                    s += (double) e.getValue()[0] / e.getValue()[1];
                    k++;
                }
                if (k >= MIN_BINS) best = Math.min(best, s / k);
            }
            return best == Double.MAX_VALUE ? 0 : Math.round(best);
        }

        JSONObject json(String date) throws Exception {
            JSONObject o = new JSONObject().put("date", date);
            if (n > 0) o.put("min", min).put("max", max).put("avg", Math.round((double) sum / n)).put("low", calmest(bins));
            if (sN > 0) o.put("sleepMin", sMin).put("sleepAvg", Math.round((double) sSum / sN)).put("sleepLow", calmest(sleepBins));
            if (rest > 0) o.put("rest", rest);
            return o;
        }
    }
}
