package com.betterhealth.app;

import android.health.connect.AggregateRecordsGroupedByPeriodResponse;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.StepsRecord;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.Executor;

/**
 * Steps per local day, from the source picked in Settings (steps-from.js): "auto" (Samsung Health), "all"
 * (Health Connect's total of all apps) or an app's package. The source's own count is used on every day it
 * has one; other days get the total of all apps. That total cannot be used for every day: next to
 * Samsung Health's one record per day there are the many short ones of the phone's own step counter, and on
 * some days Health Connect takes those, which misses the steps made without the phone.
 */
final class StepDays {
    private static final String SAMSUNG = "com.sec.android.app.shealth";

    private final HealthSync hs;
    private final HealthConnectManager hcm;
    private final Executor exec;
    private final String app; // null: all apps together

    StepDays(HealthSync hs, String source) {
        this.hs = hs; this.hcm = hs.hcm; this.exec = hs.exec;
        this.app = "all".equals(source) ? null : source == null || source.isEmpty() || "auto".equals(source) ? SAMSUNG : source;
    }

    /** The days in [from, to) that have steps. */
    void read(final LocalDate from, final LocalDate to, final ZoneId zone, final HealthSync.Done<Map<LocalDate, Long>> done) {
        totals(null, from, to, new HealthSync.Done<Map<LocalDate, Long>>() {
            @Override public void ok(final Map<LocalDate, Long> days) {
                if (app == null) { done.ok(days); return; }
                totals(app, from, to, new HealthSync.Done<Map<LocalDate, Long>>() {
                    @Override public void ok(Map<LocalDate, Long> own) {
                        days.putAll(own);
                        if (own.isEmpty()) done.ok(days); else exact(days, from, to, zone, done);
                    }

                    @Override public void fail(String msg) { done.fail(msg); }
                });
            }

            @Override public void fail(String msg) { done.fail(msg); }
        });
    }

    /** Health Connect's total per day, of one app or (null) of all. */
    private void totals(String pkg, LocalDate from, LocalDate to, final HealthSync.Done<Map<LocalDate, Long>> done) {
        LocalTimeRangeFilter range = new LocalTimeRangeFilter.Builder().setStartTime(from.atStartOfDay()).setEndTime(to.atStartOfDay()).build();
        AggregateRecordsRequest.Builder<Long> b = new AggregateRecordsRequest.Builder<Long>(range).addAggregationType(StepsRecord.STEPS_COUNT_TOTAL);
        if (pkg != null) b.addDataOriginsFilter(new DataOrigin.Builder().setPackageName(pkg).build());
        hcm.aggregateGroupByPeriod(b.build(), Period.ofDays(1), exec,
                new OutcomeReceiver<List<AggregateRecordsGroupedByPeriodResponse<Long>>, HealthConnectException>() {
                    @Override public void onResult(List<AggregateRecordsGroupedByPeriodResponse<Long>> res) {
                        Map<LocalDate, Long> days = new TreeMap<>();
                        for (AggregateRecordsGroupedByPeriodResponse<Long> r : res) {
                            Long v = r.get(StepsRecord.STEPS_COUNT_TOTAL);
                            if (v != null && v > 0) days.put(r.getStartTime().toLocalDate(), v);
                        }
                        done.ok(days);
                    }

                    @Override public void onError(HealthConnectException e) { done.fail(e.getMessage()); }
                });
    }

    /**
     * A day's total can come out a step short of the record it is made of, so a day with one record (as Samsung
     * Health writes) gets that record's own count. Without the records the totals stay as they are.
     */
    private void exact(final Map<LocalDate, Long> days, LocalDate from, LocalDate to, final ZoneId zone,
                       final HealthSync.Done<Map<LocalDate, Long>> done) {
        hs.readAllOf(app, StepsRecord.class, from.atStartOfDay(zone).toInstant(), to.atStartOfDay(zone).toInstant(), new HealthSync.Done<List<StepsRecord>>() {
            @Override public void ok(List<StepsRecord> list) {
                Map<LocalDate, Long> one = new TreeMap<>();
                Set<LocalDate> several = new HashSet<>();
                for (StepsRecord r : list) {
                    LocalDate day = r.getStartTime().atZone(zone).toLocalDate(), last = r.getEndTime().minusMillis(1).atZone(zone).toLocalDate();
                    if (one.put(day, r.getCount()) != null) several.add(day);
                    if (!last.equals(day)) { several.add(day); several.add(last); }
                }
                for (Map.Entry<LocalDate, Long> d : one.entrySet()) {
                    if (d.getValue() > 0 && !several.contains(d.getKey())) days.put(d.getKey(), d.getValue());
                }
                done.ok(days);
            }

            @Override public void fail(String msg) { done.ok(days); }
        });
    }

    /** Adds the days to `a` as {date, value}. */
    static void addTo(JSONArray a, Map<LocalDate, Long> days) throws JSONException {
        for (Map.Entry<LocalDate, Long> d : days.entrySet()) a.put(new JSONObject().put("date", d.getKey().toString()).put("value", d.getValue()));
    }
}
