import { test } from "node:test";
import assert from "node:assert/strict";
import { sleepScore, sleepStats, nightsByWakeDate, joinSplitNights, weakestPart, type SleepSession, type StageSegment } from "../core/sleep.ts";
import { splits, distanceFromSpeed, withDistance, bestEffort, hrZones, elevationGain, fmtPace, fmtDuration, haversine } from "../core/runs.ts";
import { parseGpx, matchSession, thin } from "../core/gpx.ts";
import { periodStats, dateRange, weekStart, quietWeekday, change } from "../core/steps.ts";
import { fitView, worldPx } from "../core/map.ts";
import { restingOf, binSamples, heartStats, heartMetric, hourlyRanges } from "../core/heart.ts";
import { raceSeconds, vdotOf, bestVdot, trimp, loadSeries, formState, efficiency, paceAtHr, median, rollingMedian } from "../core/performance.ts";

const MIN = 60_000;
const at = (y: number, mo: number, d: number, h: number, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime();

/** A night from `start` built from [stage, minutes] pieces. */
function night(start: number, pieces: [StageSegment["stage"], number][]): SleepSession {
  const stages: StageSegment[] = [];
  let t = start;
  for (const [stage, m] of pieces) { stages.push({ start: t, end: t + m * MIN, stage }); t += m * MIN; }
  return { start, end: t, stages };
}

const goodNight = (start: number): SleepSession =>
  night(start, [["light", 30], ["deep", 70], ["rem", 20], ["light", 50], ["rem", 30], ["light", 60], ["deep", 30], ["rem", 40], ["light", 60], ["rem", 30], ["light", 30]]);

test("sleep stats add up stages and awake time after falling asleep", () => {
  const s = night(at(2026, 12, 19, 23), [["awake", 10], ["light", 60], ["deep", 60], ["awake", 5], ["rem", 60], ["awake", 1]]);
  const st = sleepStats(s);
  assert.equal(st.inBedMin, 196);
  assert.equal(st.asleepMin, 180);
  assert.equal(st.awakeMin, 6);        // the 10 minutes before falling asleep do not count
  assert.equal(st.awakenings, 1);      // the 1-minute wake does not count as an awakening
  assert.ok(st.hasStages);
});

test("a full, deep, calm, regular night scores near 100", () => {
  const history = [1, 2, 3, 4, 5].map((k) => goodNight(at(2026, 12, 19 - k, 23)));
  const sc = sleepScore(goodNight(at(2026, 12, 19, 23)), { history });
  assert.deepEqual(sc.parts.map((p) => p.key), ["duration", "deep", "rem", "cycles", "restfulness", "regularity"]);
  assert.equal(sc.stats.cycles, 4);
  assert.ok(sc.score >= 98, `score ${sc.score}`);
  assert.equal(weakestPart(sc), null);
});

test("a short, late night loses points on duration and regularity", () => {
  const history = [1, 2, 3, 4, 5].map((k) => goodNight(at(2026, 12, 19 - k, 23)));
  const late = night(at(2026, 12, 20, 2), [["light", 120], ["deep", 40], ["rem", 50], ["light", 90]]); // 5 h, from 02:00
  const sc = sleepScore(late, { history });
  const dur = sc.parts.find((p) => p.key === "duration")!;
  const reg = sc.parts.find((p) => p.key === "regularity")!;
  assert.ok(dur.points < 10, `duration ${dur.points}`);
  assert.ok(reg.points < 10, `regularity ${reg.points}`);
  assert.ok(sc.score < 70);
  assert.ok(reg.detail.bedOffMin > 150);
});

test("without stages or history those parts are left out instead of scoring 0", () => {
  const s: SleepSession = { start: at(2026, 12, 19, 23), end: at(2026, 12, 20, 6, 30), stages: [] };
  const sc = sleepScore(s);
  assert.deepEqual(sc.parts.map((p) => p.key), ["duration", "restfulness"]);
  assert.equal(sc.score, 100);
});

test("sleep cycles count REM periods, joining REM less than 15 minutes apart", () => {
  const s = night(at(2026, 12, 19, 23), [["light", 60], ["rem", 10], ["light", 5], ["rem", 10], ["light", 60], ["rem", 20], ["deep", 60]]);
  assert.equal(sleepStats(s).cycles, 2);
});

test("a night written as two sessions counts as one, the gap neither asleep nor awake", () => {
  const a = night(at(2026, 12, 19, 23), [["light", 120], ["deep", 60]]);       // 23:00-02:00
  const b = night(at(2026, 12, 20, 2, 40), [["light", 180], ["rem", 60]]);     // 02:40-06:40
  const joined = joinSplitNights([b, a]);
  assert.equal(joined.length, 1);
  const st = sleepStats(joined[0]);
  assert.equal(st.asleepMin, 420);
  assert.equal(st.awakeMin, 0);
  assert.equal(nightsByWakeDate([a, b]).get("2026-12-20")!.start, a.start);
});

test("nights are keyed by wake-up date and naps are skipped", () => {
  const main = goodNight(at(2026, 12, 19, 23));
  const nap = night(at(2026, 12, 20, 14), [["light", 40]]);
  const map = nightsByWakeDate([main, nap]);
  assert.equal(map.size, 1);
  assert.equal(map.get("2026-12-20"), main);
});

test("splits from a steady 5:00/km track", () => {
  const t0 = at(2026, 12, 19, 18);
  const track = Array.from({ length: 2101 }, (_, i) => ({ t: t0 + i * 1000, d: i * (1000 / 300) })); // 3.33 m/s for 2100 s = 7 km
  const sp = splits(track);
  assert.equal(sp.length, 7);
  for (const s of sp) assert.ok(Math.abs(s.paceSPerKm - 300) < 0.5);
  assert.equal(bestEffort(track, 5000)! | 0, 1500);
});

test("a partial last split and heart rate per split", () => {
  const t0 = 0;
  const track = Array.from({ length: 1501 }, (_, i) => ({ t: t0 + i * 1000, d: i })); // 1 m/s, 1500 m
  const hr = Array.from({ length: 1500 }, (_, i) => ({ t: i * 1000, bpm: i < 1000 ? 140 : 160 }));
  const sp = splits(track, hr);
  assert.equal(sp.length, 2);
  assert.ok(sp[1].partial);
  assert.equal(Math.round(sp[1].distanceM), 500);
  assert.equal(Math.round(sp[0].avgHr!), 140);
  assert.equal(Math.round(sp[1].avgHr!), 160);
});

test("distance from speed skips pauses", () => {
  const s = [{ t: 0, v: 3 }, { t: 10_000, v: 3 }, { t: 70_000, v: 3 }, { t: 80_000, v: 3 }];
  const d = distanceFromSpeed(s);
  assert.equal(d[d.length - 1].d, 60);
});

test("heart rate zones and elevation gain", () => {
  const hr = [{ t: 0, bpm: 100 }, { t: 10_000, bpm: 150 }, { t: 20_000, bpm: 185 }, { t: 30_000, bpm: 185 }];
  const z = hrZones(hr, 190);
  assert.ok(Math.abs(z.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(z[4] > 0.3);
  assert.equal(elevationGain([{ t: 0, ele: 10 }, { t: 1, ele: 11 }, { t: 2, ele: 15 }, { t: 3, ele: 12 }, { t: 4, ele: 20 }]), 13);
});

test("formatting", () => {
  assert.equal(fmtPace(321), "5:21");
  assert.equal(fmtDuration(2702), "45:02");
  assert.equal(fmtDuration(3753), "1:02:33");
  assert.ok(Math.abs(haversine(51, 4, 51.001, 4) - 111.2) < 0.5);
});

const GPX = `<?xml version="1.0"?><gpx xmlns:gpxtpx="x"><trk><name>Evening run</name><trkseg>
<trkpt lat="51.0000" lon="4.0000"><ele>10</ele><time>2026-12-19T17:32:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
<trkpt lat="51.0010" lon="4.0000"><ele>12</ele><time>2026-12-19T17:32:30Z</time></trkpt>
<trkpt lat='51.0020' lon='4.0000'><time>2026-12-19T17:33:00Z</time></trkpt>
</trkseg></trk></gpx>`;

test("GPX parsing, distance and matching a session", () => {
  const g = parseGpx(GPX);
  assert.equal(g.name, "Evening run");
  assert.equal(g.points.length, 3);
  assert.equal(g.points[0].hr, 140);
  assert.equal(g.points[1].ele, 12);
  const d = withDistance(g.points);
  assert.ok(Math.abs(d[2].d - 222.4) < 1);
  const start = Date.parse("2026-12-19T17:31:00Z");
  const sessions = [
    { id: "walk", start: start - 3_600_000, end: start - 1_800_000 },
    { id: "run", start, end: start + 3 * MIN },
  ];
  assert.equal(matchSession(g.points, sessions)?.id, "run");
  assert.equal(matchSession(g.points, [sessions[0]]), null);
  assert.equal(thin([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4).join(), "1,4,7,10");
});

test("period stats, weeks and quiet weekdays", () => {
  assert.equal(weekStart("2026-12-20"), "2026-12-14"); // a Sunday belongs to the week from Monday 14th
  const dates = dateRange("2026-12-20", 7);
  assert.equal(dates[0], "2026-12-14");
  const vals = dates.map((date, i) => ({ date, value: [11240, 7820, 9650, 12030, 6410, 10380, 8432][i] }));
  const st = periodStats(vals, dates, 10000, "2026-12-20");
  assert.equal(st.total, 65962);
  assert.equal(st.goalDays, 3);
  assert.equal(st.best?.value, 12030);
  assert.equal(Math.round(change(110, 100)! * 100), 10);
  // Fridays at 6,000, other days at 10,000, for five weeks
  const many = dateRange("2026-12-20", 36).map((date) => ({ date, value: new Date(date + "T12:00").getDay() === 5 ? 6000 : 10000 }));
  const q = quietWeekday(many, "2026-12-20");
  assert.equal(q?.weekday, 4);
  assert.equal(quietWeekday(many.map((v) => ({ ...v, value: 9000 })), "2026-12-20"), null);
});

test("map view fits the route and projects inside the box", () => {
  const pts = [{ lat: 51.0, lon: 4.0 }, { lat: 51.02, lon: 4.03 }];
  const v = fitView(pts, 360, 230, 20)!;
  assert.ok(v.zoom >= 12 && v.zoom <= 15, `zoom ${v.zoom}`);
  for (const p of pts) {
    const [x, y] = v.project(p.lat, p.lon);
    assert.ok(x >= 19 && x <= 341 && y >= 19 && y <= 211, `${x},${y}`);
  }
  assert.ok(v.tiles.length >= 2);
  const [x] = worldPx(0, 0, 1);
  assert.equal(x, 256);
});

test("resting heart rate is the calmest 30 minutes awake, else the one an app wrote", () => {
  assert.equal(restingOf({ date: "2026-12-01", low: 54, rest: 57 }), 54);
  assert.equal(restingOf({ date: "2026-12-01", rest: 57 }), 57);
  assert.equal(restingOf({ date: "2026-12-01", low: 54 }), 54);
  assert.equal(restingOf(undefined), 0);
});

test("heart rate readings are averaged per bin, oldest first", () => {
  const t0 = at(2026, 12, 1, 10);
  const bins = binSamples([{ t: t0 + 6 * MIN, bpm: 80 }, { t: t0, bpm: 60 }, { t: t0 + 2 * MIN, bpm: 70 }], 5);
  assert.deepEqual(bins, [{ t: t0 + 2.5 * MIN, value: 65 }, { t: t0 + 7.5 * MIN, value: 80 }]);
});

test("heart stats find the lowest and highest reading and average the resting rate", () => {
  const st = heartStats([
    { date: "2026-12-01", min: 50, max: 150, avg: 70, low: 55, sleepMin: 46, sleepAvg: 54 },
    { date: "2026-12-02", min: 48, max: 120, avg: 74, low: 53, rest: 59, sleepMin: 44, sleepAvg: 58, sleepLow: 47 },
    { date: "2026-12-03" },
  ]);
  assert.equal(st.asleep, 56);
  assert.equal(st.restingAsleep, 47);
  assert.deepEqual(st.asleepLowest, { date: "2026-12-02", bpm: 44 });
  assert.equal(st.resting, 54); // the calmest 30 minutes awake comes before an app's value
  assert.equal(st.average, 72);
  assert.deepEqual(st.lowest, { date: "2026-12-02", bpm: 48 });
  assert.deepEqual(st.highest, { date: "2026-12-01", bpm: 150 });
  assert.equal(st.days, 2);
});

test("a heart metric over days: means for resting and average, extremes for lowest and highest", () => {
  const days = [
    { date: "2026-12-01", min: 50, max: 150, avg: 70, low: 55 },
    { date: "2026-12-02", min: 46, max: 120, avg: 74, low: 53, rest: 59, sleepLow: 47 },
    { date: "2026-12-03" },
  ];
  assert.equal(heartMetric(days, "rest"), 54);
  assert.equal(heartMetric(days, "sleepRest"), 47);
  assert.equal(heartMetric(days, "avg"), 72);
  assert.equal(heartMetric(days, "min"), 46);
  assert.equal(heartMetric(days, "max"), 150);
  assert.equal(heartMetric([{ date: "2026-12-03" }], "avg"), 0);
});

test("heart rate per clock hour: lowest, highest and average, empty hours left out", () => {
  const day = at(2026, 12, 1, 0);
  const r = hourlyRanges([
    { t: at(2026, 12, 1, 7, 5), bpm: 60 }, { t: at(2026, 12, 1, 7, 40), bpm: 90 },
    { t: at(2026, 12, 1, 9, 0), bpm: 120 }, { t: at(2026, 12, 2, 0, 10), bpm: 50 },
  ], day);
  assert.deepEqual(r, [{ hour: 7, min: 60, max: 90, avg: 75 }, { hour: 9, min: 120, max: 120, avg: 120 }]);
});

test("race times match Daniels' VDOT tables to within a few seconds a km", () => {
  const near = (sec: number, want: number, perKm: number, km: number) => assert.ok(Math.abs(sec - want) <= perKm * km, `${sec} vs ${want}`);
  near(raceSeconds(50, 5000), 19 * 60 + 57, 3, 5);
  near(raceSeconds(50, 10000), 41 * 60 + 21, 3, 10);
  near(raceSeconds(50, 42195), 3 * 3600 + 10 * 60 + 49, 3, 42.2);
  near(raceSeconds(40, 5000), 24 * 60 + 8, 3, 5);
  assert.ok(raceSeconds(55, 10000) < raceSeconds(50, 10000));
  assert.ok(Number.isNaN(raceSeconds(0, 5000)));
});

test("race fitness from a run's time is the inverse of the race prediction", () => {
  assert.ok(Math.abs(vdotOf(5000, 19 * 60 + 57) - 50) < 0.3);
  assert.ok(Math.abs(vdotOf(5000, 28 * 60 + 20) - 32.6) < 0.6); // 5:40 a km
  assert.ok(Math.abs(raceSeconds(vdotOf(10000, 2700), 10000) - 2700) < 1);
  assert.equal(bestVdot([30, 33, 31]), 33);
  assert.equal(bestVdot([30, 40, 32]), 32); // one far above the rest: left out
  assert.ok(Number.isNaN(bestVdot([])));
});

test("training load: hard minutes count more, and form follows fitness and fatigue", () => {
  assert.equal(trimp(0, 150, 50, 190), 0);
  assert.ok(trimp(60, 170, 50, 190) > 2 * trimp(60, 120, 50, 190));
  const days = Array.from({ length: 60 }, (_, i) => ({ date: String(i), load: i < 50 ? 60 : 0 }));
  const s = loadSeries(days);
  assert.ok(s[49].fitness > 40 && s[49].fatigue > s[49].fitness); // steady training: tired, fit
  assert.ok(s[59].form > 0 && s[59].fatigue < s[59].fitness);       // ten days off: fresh
  assert.equal(formState(50, 5), "fresh");
  assert.equal(formState(50, -2), "balanced");
  assert.equal(formState(50, -10), "building");
  assert.equal(formState(50, -20), "tired");
  assert.equal(formState(2, -20), "unknown");
});

test("efficiency: metres per heartbeat, and back to a pace at a heart rate", () => {
  const e = efficiency(10000, 3000, 150); // 10 km in 50 min at 150 bpm: 200 m/min
  assert.ok(Math.abs(e - 200 / 150) < 1e-9);
  assert.ok(Math.abs(paceAtHr(e, 150) - 300) < 1e-6); // 5:00 a km
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  const pts = [0, 1, 2, 3, 4].map((d) => ({ t: d * 86_400_000, v: d }));
  assert.deepEqual(rollingMedian(pts, 28, 3).map((p) => p.v), [1, 1.5, 2]);
});
