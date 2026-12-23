package com.betterhealth.app;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsGroupedByPeriodResponse;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.AggregationType;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.DistanceRecord;
import android.health.connect.datatypes.ElevationGainedRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.NutritionRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.SpeedRecord;
import android.health.connect.datatypes.StepsCadenceRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.TotalCaloriesBurnedRecord;
import android.health.connect.datatypes.Vo2MaxRecord;
import android.health.connect.datatypes.units.Energy;
import android.health.connect.datatypes.units.Length;
import android.health.connect.datatypes.units.Mass;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Period;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.Executor;

/**
 * Reads from Health Connect (Android 14+, part of the system). Only create when SDK_INT >= 34.
 * Everything is read-only. Each sync runs its steps one after another and hands the page one
 * JSON object; a step that fails (say, a permission that was not granted) is reported in
 * "errors" and the rest carries on.
 */
final class HealthSync {
    static final String P = "android.permission.health.";
    static final String HISTORY = P + "READ_HEALTH_DATA_HISTORY";
    static final String[] READ = {
            P + "READ_STEPS", P + "READ_NUTRITION", P + "READ_SLEEP", P + "READ_EXERCISE",
            P + "READ_HEART_RATE", P + "READ_RESTING_HEART_RATE", P + "READ_DISTANCE", P + "READ_SPEED",
            P + "READ_TOTAL_CALORIES_BURNED", P + "READ_ACTIVE_CALORIES_BURNED", P + "READ_VO2_MAX",
            P + "READ_ELEVATION_GAINED",
    };

    interface Js { void call(String script); }
    interface Done<T> { void ok(T value); void fail(String msg); }

    private final Activity act;
    private final Js js;
    final HealthConnectManager hcm;
    final Executor exec;

    HealthSync(Activity act, Js js) {
        this.act = act;
        this.js = js;
        this.hcm = act.getSystemService(HealthConnectManager.class);
        this.exec = act.getMainExecutor();
    }

    boolean available() { return hcm != null; }

    boolean granted(String perm) { return act.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED; }

    boolean historySupported() {
        try {
            act.getPackageManager().getPermissionInfo(HISTORY, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    /** {"steps":true,...,"history":"granted"|"denied"|"unsupported"} */
    String permissionsJson() {
        try {
            JSONObject o = new JSONObject();
            for (String p : READ) o.put(p.substring(P.length() + 5).toLowerCase(), granted(p));
            o.put("history", !historySupported() ? "unsupported" : granted(HISTORY) ? "granted" : "denied");
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    boolean anyGranted() {
        for (String p : READ) if (granted(p)) return true;
        return false;
    }

    String[] permissionsToRequest() {
        List<String> l = new ArrayList<>();
        for (String p : READ) l.add(p);
        if (historySupported()) l.add(HISTORY);
        return l.toArray(new String[0]);
    }

    // ---------------------------------------------------------------- sync

    /**
     * Everything changed since `sinceMs` (days are whole local days), delivered to window.onHealthData.
     * Heart rate and steps have their own start, `heartSinceMs` and `stepsSinceMs`, so reading one of them
     * again in full never has to wait for all the rest.
     * `stepSource`: where steps come from (StepDays); sent back, since it may be changed while this runs.
     */
    void sync(final long sinceMs, final long heartSinceMs, final long stepsSinceMs, final String stepSource) {
        if (!available()) return;
        final JSONObject out = new JSONObject();
        final JSONArray errors = new JSONArray();
        final ZoneId zone = ZoneId.systemDefault();
        final LocalDate fromDay = Instant.ofEpochMilli(sinceMs).atZone(zone).toLocalDate();
        final Instant from = fromDay.atStartOfDay(zone).toInstant();
        final LocalDate stepsFrom = Instant.ofEpochMilli(stepsSinceMs).atZone(zone).toLocalDate();
        final Instant heartFrom = Instant.ofEpochMilli(heartSinceMs).atZone(zone).toLocalDate().atStartOfDay(zone).toInstant();
        try {
            out.put("since", from.toEpochMilli());
            out.put("heartSince", heartFrom.toEpochMilli());
            out.put("stepsSince", stepsFrom.atStartOfDay(zone).toInstant().toEpochMilli());
            out.put("stepSource", stepSource);
            out.put("errors", errors);
        } catch (Exception ignored) { }

        final List<Runnable> steps = new ArrayList<>();
        final String[] names = {"steps", "hourly", "nutrition", "sleep", "exercise", "vo2", "heart"};
        final int[] next = {0};
        final long[] t0 = {System.currentTimeMillis()};
        final StringBuilder took = new StringBuilder("sync took");
        final Runnable advance = new Runnable() {
            @Override public void run() {
                long now = System.currentTimeMillis();
                if (next[0] > 0) took.append(' ').append(names[next[0] - 1]).append(' ').append(now - t0[0]).append("ms");
                t0[0] = now;
                if (next[0] < steps.size()) { steps.get(next[0]++).run(); return; }
                android.util.Log.i("BetterHealth", took.toString());
                js.call("window.onHealthData && window.onHealthData(" + out.toString() + ")");
            }
        };

        steps.add(() -> dailySteps(stepsFrom, zone, stepSource, collect(out, "steps", errors, advance)));
        steps.add(() -> hourlySteps(zone, stepSource, collect(out, "hourly", errors, advance)));
        steps.add(() -> nutrition(fromDay, zone, collect(out, "nutrition", errors, advance)));
        steps.add(() -> sleep(from, collect(out, "sleep", errors, advance)));
        steps.add(() -> exercise(from, collect(out, "exercise", errors, advance)));
        steps.add(() -> vo2(from, collect(out, "vo2", errors, advance)));
        steps.add(() -> new HeartSync(this).daily(heartFrom, zone, collect(out, "heart", errors, advance)));
        advance.run();
    }

    private static <T> Done<T> collect(final JSONObject out, final String key, final JSONArray errors, final Runnable next) {
        return new Done<T>() {
            @Override public void ok(T value) {
                try { out.put(key, value); } catch (Exception ignored) { }
                next.run();
            }

            @Override public void fail(String msg) {
                errors.put(key + ": " + msg);
                next.run();
            }
        };
    }

    // ---------------------------------------------------------------- steps

    /** Steps per local day: [{date, value}] (StepDays). */
    private void dailySteps(LocalDate fromDay, ZoneId zone, String source, final Done<JSONArray> done) {
        new StepDays(this, source).read(fromDay, LocalDate.now(zone).plusDays(1), zone, new Done<Map<LocalDate, Long>>() {
            @Override public void ok(Map<LocalDate, Long> days) {
                JSONArray a = new JSONArray();
                try { StepDays.addTo(a, days); } catch (Exception e) { done.fail(e.toString()); return; }
                done.ok(a);
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    /**
     * All steps before `untilMs`, per local day, one year at a time (from 2008 on), for Lifetime and
     * Years. Read once per source; the answer goes to window.onStepsHistory as [{date, value}] and the source,
     * or null instead of the days when a year could not be read (in the background nothing may be read).
     */
    void stepsHistory(final long untilMs, final String source) {
        if (!available()) return;
        final ZoneId zone = ZoneId.systemDefault();
        final LocalDate until = Instant.ofEpochMilli(untilMs).atZone(zone).toLocalDate();
        final JSONArray all = new JSONArray();
        historyYear(LocalDate.of(2008, 1, 1), until, zone, source, all);
    }

    private void historyYear(final LocalDate from, final LocalDate until, final ZoneId zone, final String source, final JSONArray all) {
        if (!from.isBefore(until)) {
            js.call("window.onStepsHistory && window.onStepsHistory(" + all.toString() + "," + JSONObject.quote(source) + ")");
            return;
        }
        final LocalDate to = from.plusYears(1).isBefore(until) ? from.plusYears(1) : until;
        new StepDays(this, source).read(from, to, zone, new Done<Map<LocalDate, Long>>() {
            @Override public void ok(Map<LocalDate, Long> days) {
                try { StepDays.addTo(all, days); } catch (Exception ignored) { }
                historyYear(to, until, zone, source, all);
            }

            @Override public void fail(String msg) {
                android.util.Log.w("BetterHealth", "steps history " + from + ": " + msg);
                js.call("window.onStepsHistory && window.onStepsHistory(null," + JSONObject.quote(source) + ")");
            }
        });
    }

    /**
     * Steps per hour for the last 35 days (today included): [{t, value}].
     * Health Connect's own per-hour totals cannot be used: Samsung Health writes one record per
     * day, which Health Connect then spreads evenly over the hours. So this reads the raw records,
     * keeps only short ones (up to 2 hours, such as the phone's own step counter writes), and per
     * day uses one app, so two are never added up: the chosen source when it has short records, else the
     * app with the most steps in them.
     */
    private void hourlySteps(final ZoneId zone, final String source, final Done<JSONArray> done) {
        Instant from = LocalDate.now(zone).minusDays(34).atStartOfDay(zone).toInstant();
        readAll(StepsRecord.class, from, Instant.now(), new Done<List<StepsRecord>>() {
            @Override public void ok(List<StepsRecord> list) {
                // origin -> hour start (ms) -> steps
                Map<String, Map<Long, Double>> byOrigin = new HashMap<>();
                for (StepsRecord r : list) {
                    long s0 = r.getStartTime().toEpochMilli(), s1 = r.getEndTime().toEpochMilli();
                    if (s1 <= s0 || s1 - s0 > 2 * 3600_000L) continue;
                    String origin = r.getMetadata().getDataOrigin().getPackageName();
                    Map<Long, Double> hours = byOrigin.get(origin);
                    if (hours == null) byOrigin.put(origin, hours = new HashMap<>());
                    spreadOverHours(s0, s1, r.getCount(), zone, hours);
                }
                done.ok(bestOriginPerDay(byOrigin, zone, source));
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    /** Adds `count` steps over [s0, s1) to the hours it covers, in proportion to the time in each. */
    private static void spreadOverHours(long s0, long s1, long count, ZoneId zone, Map<Long, Double> hours) {
        long t = s0;
        while (t < s1) {
            long hourStart = Instant.ofEpochMilli(t).atZone(zone).withMinute(0).withSecond(0).withNano(0).toInstant().toEpochMilli();
            long hourEnd = Math.min(s1, hourStart + 3600_000L);
            double part = count * (double) (hourEnd - t) / (s1 - s0);
            Double cur = hours.get(hourStart);
            hours.put(hourStart, (cur == null ? 0 : cur) + part);
            t = hourEnd;
        }
    }

    /** Per local day, the hours of the app `first` when it has any, else of the app with the most steps that day. */
    private static JSONArray bestOriginPerDay(Map<String, Map<Long, Double>> byOrigin, ZoneId zone, String first) {
        Map<LocalDate, String> best = new HashMap<>();
        Map<LocalDate, Double> bestTotal = new HashMap<>();
        for (Map.Entry<String, Map<Long, Double>> o : byOrigin.entrySet()) {
            Map<LocalDate, Double> totals = new HashMap<>();
            for (Map.Entry<Long, Double> h : o.getValue().entrySet()) {
                LocalDate day = Instant.ofEpochMilli(h.getKey()).atZone(zone).toLocalDate();
                Double cur = totals.get(day);
                totals.put(day, (cur == null ? 0 : cur) + h.getValue());
            }
            for (Map.Entry<LocalDate, Double> d : totals.entrySet()) {
                Double cur = bestTotal.get(d.getKey());
                if (cur == null || o.getKey().equals(first) || (!first.equals(best.get(d.getKey())) && d.getValue() > cur)) { bestTotal.put(d.getKey(), d.getValue()); best.put(d.getKey(), o.getKey()); }
            }
        }
        java.util.TreeMap<Long, Double> out = new java.util.TreeMap<>();
        for (Map.Entry<String, Map<Long, Double>> o : byOrigin.entrySet()) {
            for (Map.Entry<Long, Double> h : o.getValue().entrySet()) {
                LocalDate day = Instant.ofEpochMilli(h.getKey()).atZone(zone).toLocalDate();
                if (o.getKey().equals(best.get(day))) out.put(h.getKey(), h.getValue());
            }
        }
        JSONArray a = new JSONArray();
        try {
            for (Map.Entry<Long, Double> h : out.entrySet()) a.put(new JSONObject().put("t", h.getKey()).put("value", Math.round(h.getValue())));
        } catch (Exception ignored) { }
        return a;
    }

    // ---------------------------------------------------------------- nutrition

    /** Per local day: kcal, protein, carbs, fat (g) and which apps wrote them. Two requests: energy and mass. */
    private void nutrition(final LocalDate fromDay, final ZoneId zone, final Done<JSONArray> done) {
        final LocalTimeRangeFilter range = new LocalTimeRangeFilter.Builder()
                .setStartTime(fromDay.atStartOfDay())
                .setEndTime(LocalDate.now(zone).plusDays(1).atStartOfDay())
                .build();
        final Map<String, JSONObject> days = new HashMap<>();
        AggregateRecordsRequest<Energy> kcalReq = new AggregateRecordsRequest.Builder<Energy>(range)
                .addAggregationType(NutritionRecord.ENERGY_TOTAL).build();
        hcm.aggregateGroupByPeriod(kcalReq, Period.ofDays(1), exec,
                new OutcomeReceiver<List<AggregateRecordsGroupedByPeriodResponse<Energy>>, HealthConnectException>() {
                    @Override public void onResult(List<AggregateRecordsGroupedByPeriodResponse<Energy>> res) {
                        try {
                            for (AggregateRecordsGroupedByPeriodResponse<Energy> r : res) {
                                Energy e = r.get(NutritionRecord.ENERGY_TOTAL);
                                if (e == null) continue;
                                JSONObject d = day(days, r.getStartTime());
                                d.put("kcal", e.getInCalories() / 1000.0);
                                d.put("origins", origins(r.getDataOrigins(NutritionRecord.ENERGY_TOTAL)));
                            }
                        } catch (Exception e) { done.fail(e.toString()); return; }
                        lastUpdate(zone, days, new Runnable() { @Override public void run() { macros(range, days, done); } });
                    }

                    @Override public void onError(HealthConnectException e) { done.fail(e.getMessage()); }
                });
    }

    /**
     * When today's nutrition was last written ("updated", epoch ms). Apps such as MacroFactor
     * write in batches, so food logged since then is not in Health Connect yet.
     */
    private void lastUpdate(final ZoneId zone, final Map<String, JSONObject> days, final Runnable next) {
        final LocalDate today = LocalDate.now(zone);
        readAll(NutritionRecord.class, today.atStartOfDay(zone).toInstant(), Instant.now().plusSeconds(86400), new Done<List<NutritionRecord>>() {
            @Override public void ok(List<NutritionRecord> list) {
                long latest = 0;
                for (NutritionRecord r : list) latest = Math.max(latest, r.getMetadata().getLastModifiedTime().toEpochMilli());
                try { if (latest > 0 && days.containsKey(today.toString())) days.get(today.toString()).put("updated", latest); } catch (Exception ignored) { }
                next.run();
            }
            @Override public void fail(String msg) { next.run(); }
        });
    }

    private void macros(LocalTimeRangeFilter range, final Map<String, JSONObject> days, final Done<JSONArray> done) {
        final AggregationType<Mass> protein = NutritionRecord.PROTEIN_TOTAL;
        final AggregationType<Mass> carbs = NutritionRecord.TOTAL_CARBOHYDRATE_TOTAL;
        final AggregationType<Mass> fat = NutritionRecord.TOTAL_FAT_TOTAL;
        final AggregationType<Mass> fiber = NutritionRecord.DIETARY_FIBER_TOTAL;
        AggregateRecordsRequest<Mass> req = new AggregateRecordsRequest.Builder<Mass>(range)
                .addAggregationType(protein).addAggregationType(carbs).addAggregationType(fat).addAggregationType(fiber).build();
        hcm.aggregateGroupByPeriod(req, Period.ofDays(1), exec,
                new OutcomeReceiver<List<AggregateRecordsGroupedByPeriodResponse<Mass>>, HealthConnectException>() {
                    @Override public void onResult(List<AggregateRecordsGroupedByPeriodResponse<Mass>> res) {
                        JSONArray a = new JSONArray();
                        try {
                            for (AggregateRecordsGroupedByPeriodResponse<Mass> r : res) {
                                Mass p = r.get(protein), c = r.get(carbs), f = r.get(fat), fi = r.get(fiber);
                                if (p == null && c == null && f == null && !days.containsKey(r.getStartTime().toLocalDate().toString())) continue;
                                JSONObject d = day(days, r.getStartTime());
                                if (p != null) d.put("protein", p.getInGrams());
                                if (c != null) d.put("carbs", c.getInGrams());
                                if (f != null) d.put("fat", f.getInGrams());
                                if (fi != null) d.put("fiber", fi.getInGrams());
                            }
                            for (String k : new TreeSet<>(days.keySet())) a.put(days.get(k));
                        } catch (Exception e) { done.fail(e.toString()); return; }
                        done.ok(a);
                    }

                    @Override public void onError(HealthConnectException e) { done.fail(e.getMessage()); }
                });
    }

    private static JSONObject day(Map<String, JSONObject> days, LocalDateTime start) throws Exception {
        String key = start.toLocalDate().toString();
        JSONObject d = days.get(key);
        if (d == null) {
            d = new JSONObject().put("date", key);
            days.put(key, d);
        }
        return d;
    }

    private static JSONArray origins(java.util.Set<android.health.connect.datatypes.DataOrigin> set) {
        JSONArray a = new JSONArray();
        if (set != null) for (android.health.connect.datatypes.DataOrigin o : set) a.put(o.getPackageName());
        return a;
    }

    // ---------------------------------------------------------------- sleep

    private void sleep(Instant from, final Done<JSONArray> done) {
        readAll(SleepSessionRecord.class, from, Instant.now().plusSeconds(86400), new Done<List<SleepSessionRecord>>() {
            @Override public void ok(List<SleepSessionRecord> list) {
                JSONArray a = new JSONArray();
                try {
                    for (SleepSessionRecord r : list) {
                        JSONArray st = new JSONArray();
                        for (SleepSessionRecord.Stage s : r.getStages()) {
                            st.put(new JSONObject().put("start", s.getStartTime().toEpochMilli())
                                    .put("end", s.getEndTime().toEpochMilli()).put("type", s.getType()));
                        }
                        a.put(new JSONObject().put("id", r.getMetadata().getId())
                                .put("start", r.getStartTime().toEpochMilli()).put("end", r.getEndTime().toEpochMilli())
                                .put("origin", r.getMetadata().getDataOrigin().getPackageName()).put("stages", st));
                    }
                } catch (Exception e) { done.fail(e.toString()); return; }
                done.ok(a);
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    // ---------------------------------------------------------------- exercise

    /** Sessions with distance, calories and heart rate (one aggregate per session, one after another). */
    private void exercise(Instant from, final Done<JSONArray> done) {
        readAll(ExerciseSessionRecord.class, from, Instant.now().plusSeconds(86400), new Done<List<ExerciseSessionRecord>>() {
            @Override public void ok(final List<ExerciseSessionRecord> list) {
                final JSONArray a = new JSONArray();
                final int[] i = {0};
                final Runnable[] nextOne = new Runnable[1];
                nextOne[0] = new Runnable() {
                    @Override public void run() {
                        if (i[0] >= list.size()) { done.ok(a); return; }
                        final ExerciseSessionRecord r = list.get(i[0]++);
                        final JSONObject o = new JSONObject();
                        try {
                            o.put("id", r.getMetadata().getId()).put("type", r.getExerciseType())
                                    .put("title", r.getTitle() == null ? JSONObject.NULL : r.getTitle().toString())
                                    .put("start", r.getStartTime().toEpochMilli()).put("end", r.getEndTime().toEpochMilli())
                                    .put("origin", r.getMetadata().getDataOrigin().getPackageName())
                                    .put("method", r.getMetadata().getRecordingMethod()).put("route", r.hasRoute());
                        } catch (Exception e) { /* keep what we have */ }
                        a.put(o);
                        sessionTotals(r.getStartTime(), r.getEndTime(), o, nextOne[0]);
                    }
                };
                nextOne[0].run();
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private void sessionTotals(Instant start, Instant end, final JSONObject o, final Runnable next) {
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(start).setEndTime(end).build();
        AggregateRecordsRequest.Builder b = new AggregateRecordsRequest.Builder(range);
        b.addAggregationType(DistanceRecord.DISTANCE_TOTAL);
        b.addAggregationType(TotalCaloriesBurnedRecord.ENERGY_TOTAL);
        b.addAggregationType(HeartRateRecord.BPM_AVG);
        b.addAggregationType(HeartRateRecord.BPM_MAX);
        // Mixed value types (Length, Energy, Long) in one request: the generic type cannot express that.
        OutcomeReceiver receiver = new OutcomeReceiver<AggregateRecordsResponse, HealthConnectException>() {
            @Override public void onResult(AggregateRecordsResponse r) {
                try {
                    Object d = r.get(DistanceRecord.DISTANCE_TOTAL);
                    if (d != null) o.put("distance", ((Length) d).getInMeters());
                    Object k = r.get(TotalCaloriesBurnedRecord.ENERGY_TOTAL);
                    if (k != null) o.put("kcal", ((Energy) k).getInCalories() / 1000.0);
                    Object h = r.get(HeartRateRecord.BPM_AVG);
                    if (h != null) o.put("avgHr", h);
                    Object m = r.get(HeartRateRecord.BPM_MAX);
                    if (m != null) o.put("maxHr", m);
                } catch (Exception e) { /* totals are optional */ }
                next.run();
            }

            @Override public void onError(HealthConnectException e) {
                try { o.put("totalsError", e.getMessage()); } catch (Exception ignored) { }
                next.run();
            }
        };
        hcm.aggregate((AggregateRecordsRequest) b.build(), exec, receiver);
    }

    /** Turns the records of one type into rows of a JSON array. */
    interface Rows<T> { void add(T record, JSONArray into) throws Exception; }

    /**
     * Samples for one session, read when its page opens: speed, heart rate, distance, steps (with the
     * app that counted them), step cadence and elevation gained. Each type is read in turn; one that
     * fails (not allowed, or nothing written) is noted in errors and the rest still arrive.
     */
    void sessionDetail(final String id, long startMs, long endMs) {
        final Instant start = Instant.ofEpochMilli(startMs), end = Instant.ofEpochMilli(endMs);
        final JSONObject out = new JSONObject();
        final JSONArray errors = new JSONArray();
        try { out.put("id", id).put("errors", errors); } catch (Exception ignored) { }
        final List<Runnable> steps = new ArrayList<>();
        final int[] i = {0};
        final Runnable next = new Runnable() {
            @Override public void run() {
                if (i[0] < steps.size()) steps.get(i[0]++).run();
                else js.call("window.onSessionDetail && window.onSessionDetail(" + out.toString() + ")");
            }
        };
        steps.add(() -> rows(SpeedRecord.class, "speed", start, end, out, errors, next, (r, a) -> {
            for (SpeedRecord.SpeedRecordSample x : r.getSamples())
                a.put(new JSONArray().put(x.getTime().toEpochMilli()).put(x.getSpeed().getInMetersPerSecond()));
        }));
        steps.add(() -> rows(HeartRateRecord.class, "hr", start, end, out, errors, next, (r, a) -> {
            for (HeartRateRecord.HeartRateSample x : r.getSamples())
                a.put(new JSONArray().put(x.getTime().toEpochMilli()).put(x.getBeatsPerMinute()));
        }));
        steps.add(() -> rows(DistanceRecord.class, "dist", start, end, out, errors, next, (r, a) ->
                a.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(r.getDistance().getInMeters()))));
        steps.add(() -> rows(StepsRecord.class, "steps", start, end, out, errors, next, (r, a) ->
                a.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(r.getCount())
                        .put(r.getMetadata().getDataOrigin().getPackageName()))));
        steps.add(() -> rows(StepsCadenceRecord.class, "cadence", start, end, out, errors, next, (r, a) -> {
            for (StepsCadenceRecord.StepsCadenceRecordSample x : r.getSamples())
                a.put(new JSONArray().put(x.getTime().toEpochMilli()).put(x.getRate()));
        }));
        steps.add(() -> rows(TotalCaloriesBurnedRecord.class, "kcal", start, end, out, errors, next, (r, a) ->
                a.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(r.getEnergy().getInCalories() / 1000.0))));
        if (granted(P + "READ_ELEVATION_GAINED"))
            steps.add(() -> rows(ElevationGainedRecord.class, "elev", start, end, out, errors, next, (r, a) ->
                    a.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(r.getElevation().getInMeters()))));
        next.run();
    }

    /** Reads one record type over the session into out[key], then goes on. */
    private <T extends Record> void rows(Class<T> c, final String key, Instant start, Instant end, final JSONObject out,
                                         final JSONArray errors, final Runnable next, final Rows<T> rows) {
        readAll(c, start, end, new Done<List<T>>() {
            @Override public void ok(List<T> list) {
                JSONArray a = new JSONArray();
                try { for (T r : list) rows.add(r, a); out.put(key, a); } catch (Exception e) { errors.put(key + ": " + e); }
                next.run();
            }

            @Override public void fail(String msg) { errors.put(key + ": " + msg); next.run(); }
        });
    }

    // ---------------------------------------------------------------- VO2 max

    private void vo2(Instant from, final Done<JSONArray> done) {
        readAll(Vo2MaxRecord.class, from, Instant.now().plusSeconds(86400), new Done<List<Vo2MaxRecord>>() {
            @Override public void ok(List<Vo2MaxRecord> list) {
                JSONArray a = new JSONArray();
                try {
                    for (Vo2MaxRecord r : list)
                        a.put(new JSONObject().put("t", r.getTime().toEpochMilli()).put("value", r.getVo2MillilitersPerMinuteKilogram()));
                } catch (Exception e) { done.fail(e.toString()); return; }
                done.ok(a);
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    // ---------------------------------------------------------------- data check

    /**
     * What is actually in Health Connect over the last 30 days, per record type: how many records,
     * from which apps, and for samples how many per record. Shown on the Data check page.
     */
    void probe() {
        final Instant from = Instant.now().minus(Duration.ofDays(30)), to = Instant.now();
        final JSONObject out = new JSONObject();
        final List<Class<? extends Record>> types = new ArrayList<>();
        types.add(StepsRecord.class);
        types.add(NutritionRecord.class);
        types.add(SleepSessionRecord.class);
        types.add(ExerciseSessionRecord.class);
        types.add(DistanceRecord.class);
        types.add(SpeedRecord.class);
        types.add(HeartRateRecord.class);
        if (granted(P + "READ_RESTING_HEART_RATE")) types.add(RestingHeartRateRecord.class);
        types.add(TotalCaloriesBurnedRecord.class);
        types.add(Vo2MaxRecord.class);
        types.add(StepsCadenceRecord.class);
        if (granted(P + "READ_ELEVATION_GAINED")) types.add(ElevationGainedRecord.class);
        final int[] i = {0};
        final Runnable[] next = new Runnable[1];
        next[0] = new Runnable() {
            @Override public void run() {
                if (i[0] >= types.size()) {
                    js.call("window.onProbe && window.onProbe(" + out.toString() + ")");
                    return;
                }
                final Class<? extends Record> c = types.get(i[0]++);
                probeType(c, from, to, out, next[0]);
            }
        };
        next[0].run();
    }

    /** The apps that wrote steps in the last 30 days, with their name and yesterday's steps: {app: {name?, yesterday}}. */
    void stepSources() {
        if (!available()) return;
        final ZoneId zone = ZoneId.systemDefault();
        final LocalDate yesterday = LocalDate.now(zone).minusDays(1);
        readAll(StepsRecord.class, yesterday.minusDays(29).atStartOfDay(zone).toInstant(), Instant.now(), new Done<List<StepsRecord>>() {
            @Override public void ok(List<StepsRecord> list) {
                JSONObject out = new JSONObject();
                try {
                    for (StepsRecord r : list) {
                        String pkg = r.getMetadata().getDataOrigin().getPackageName();
                        JSONObject a = out.optJSONObject(pkg);
                        if (a == null) out.put(pkg, a = new JSONObject().put("name", appName(pkg)).put("yesterday", 0));
                        if (r.getStartTime().atZone(zone).toLocalDate().equals(yesterday)) a.put("yesterday", a.getLong("yesterday") + r.getCount());
                    }
                } catch (Exception e) { return; }
                js.call("window.onStepSources && window.onStepSources(" + out.toString() + ")");
            }

            @Override public void fail(String msg) { android.util.Log.w("BetterHealth", "step sources: " + msg); }
        });
    }

    /** An installed app's name, or null. */
    private String appName(String pkg) {
        try {
            PackageManager pm = act.getPackageManager();
            return pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (PackageManager.NameNotFoundException e) { return null; }
    }

    /**
     * What each app wrote as steps on the last 8 days, before Health Connect combines them:
     * {date: {app: {steps, n (records), from, to (ms, what they cover)}}}. A record counts for the day it starts on.
     */
    private static JSONObject stepsBySource(List<? extends Record> list) throws org.json.JSONException {
        ZoneId zone = ZoneId.systemDefault();
        LocalDate first = LocalDate.now(zone).minusDays(7);
        JSONObject days = new JSONObject();
        for (Record rec : list) {
            StepsRecord r = (StepsRecord) rec;
            LocalDate day = r.getStartTime().atZone(zone).toLocalDate();
            if (day.isBefore(first)) continue;
            JSONObject apps = days.optJSONObject(day.toString());
            if (apps == null) days.put(day.toString(), apps = new JSONObject());
            String pkg = r.getMetadata().getDataOrigin().getPackageName();
            JSONObject a = apps.optJSONObject(pkg);
            if (a == null) apps.put(pkg, a = new JSONObject());
            long from = r.getStartTime().toEpochMilli(), to = r.getEndTime().toEpochMilli();
            a.put("steps", a.optLong("steps") + r.getCount()).put("n", a.optInt("n") + 1);
            a.put("from", Math.min(a.optLong("from", from), from)).put("to", Math.max(a.optLong("to", to), to));
        }
        return days;
    }

    private <T extends Record> void probeType(final Class<T> c, Instant from, Instant to, final JSONObject out, final Runnable next) {
        readAll(c, from, to, new Done<List<T>>() {
            @Override public void ok(List<T> list) {
                try {
                    JSONObject o = new JSONObject();
                    Map<String, Integer> origins = new HashMap<>();
                    long samples = 0, spanMs = 0;
                    int withRoute = 0;
                    for (T r : list) {
                        if (r instanceof ExerciseSessionRecord && ((ExerciseSessionRecord) r).hasRoute()) withRoute++;
                        String pkg = r.getMetadata().getDataOrigin().getPackageName();
                        Integer n = origins.get(pkg);
                        origins.put(pkg, n == null ? 1 : n + 1);
                        if (r instanceof SpeedRecord) samples += ((SpeedRecord) r).getSamples().size();
                        if (r instanceof HeartRateRecord) samples += ((HeartRateRecord) r).getSamples().size();
                        if (r instanceof android.health.connect.datatypes.IntervalRecord) {
                            android.health.connect.datatypes.IntervalRecord ir = (android.health.connect.datatypes.IntervalRecord) r;
                            spanMs += ir.getEndTime().toEpochMilli() - ir.getStartTime().toEpochMilli();
                        }
                    }
                    o.put("count", list.size());
                    o.put("origins", new JSONObject((Map) origins));
                    if (samples > 0) o.put("samples", samples);
                    if (c == ExerciseSessionRecord.class) o.put("withRoute", withRoute);
                    if (spanMs > 0 && !list.isEmpty()) o.put("avgSpanS", spanMs / 1000 / list.size());
                    if (c == StepsRecord.class) o.put("days", stepsBySource(list));
                    out.put(c.getSimpleName(), o);
                } catch (Exception e) {
                    try { out.put(c.getSimpleName(), new JSONObject().put("error", e.toString())); } catch (Exception ignored) { }
                }
                next.run();
            }

            @Override public void fail(String msg) {
                try { out.put(c.getSimpleName(), new JSONObject().put("error", msg)); } catch (Exception ignored) { }
                next.run();
            }
        });
    }

    // ---------------------------------------------------------------- reading

    /** All records of a type in [from, to), page by page (at most 50,000). */
    <T extends Record> void readAll(final Class<T> c, final Instant from, final Instant to, final Done<List<T>> done) {
        readPage(c, null, from, to, -1, new ArrayList<T>(), done);
    }

    /** The same, only what one app wrote. */
    <T extends Record> void readAllOf(final String pkg, final Class<T> c, final Instant from, final Instant to, final Done<List<T>> done) {
        readPage(c, pkg, from, to, -1, new ArrayList<T>(), done);
    }

    private <T extends Record> void readPage(final Class<T> c, final String pkg, final Instant from, final Instant to, long token,
                                             final List<T> acc, final Done<List<T>> done) {
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build();
        ReadRecordsRequestUsingFilters.Builder<T> b = new ReadRecordsRequestUsingFilters.Builder<T>(c)
                .setTimeRangeFilter(range).setPageSize(5000);
        if (pkg != null) b.addDataOrigins(new DataOrigin.Builder().setPackageName(pkg).build());
        if (token != -1) b.setPageToken(token);
        hcm.readRecords(b.build(), exec, new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
            @Override public void onResult(ReadRecordsResponse<T> res) {
                acc.addAll(res.getRecords());
                long next = res.getNextPageToken();
                if (next != -1 && acc.size() < 50000) readPage(c, pkg, from, to, next, acc, done);
                else done.ok(acc);
            }

            @Override public void onError(HealthConnectException e) { done.fail(e.getMessage()); }
        });
    }
}
