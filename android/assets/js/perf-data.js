// Running performance from your workouts; core/performance.ts does the math. Race times from your
// best recent run (not from VO2 max, which overrates most runners' race pace), efficiency (your pace at one heart rate, over time), training load (fitness, fatigue and
// form) from every workout with heart rate, and how your running splits into easy and hard.
"use strict";

const PERF_RACES = [["5K", 5000], ["10K", 10000], ["Half marathon", 21097.5], ["Marathon", 42195]];
const PERF_EASY = 0.78, PERF_HARD = 0.88; // shares of max heart rate: easy below, hard from

/** Runs that say something about fitness, oldest first: 10 minutes and 1.5 km or more, with heart rate. */
function perfRuns() {
  return sessions().filter((s) => isRunType(s) && s.distance >= 1500 && s.avgHr && s.end - s.start >= 10 * 60000).reverse();
}

/** Runs long enough to say something about race pace (3 km and 12 minutes or more) in [from, to). */
function raceRuns(from, to) {
  return sessions().filter((s) => isRunType(s) && s.distance >= 3000 && s.end - s.start >= 12 * 60000 && s.start >= from && s.start < to);
}

/** The race fitness your runs in [from, to) show: {vdot, run}, the run it comes from; null without runs. */
function raceFitnessIn(from, to) {
  const runs = raceRuns(from, to).map((s) => ({ s, v: vdotOf(s.distance, (s.end - s.start) / 1000) }));
  const v = bestVdot(runs.map((r) => r.v));
  if (!Number.isFinite(v)) return null;
  return { vdot: v, run: runs.find((r) => r.v === v).s };
}

/** Race fitness now (the last 12 weeks) and three months before (the 12 weeks before that): {now, then, run}. */
function perfFitness() {
  const now = Date.now(), cur = raceFitnessIn(now - 84 * DAY_MS, now + 1);
  if (!cur) return null;
  const before = raceFitnessIn(now - 175 * DAY_MS, now - 91 * DAY_MS);
  return { now: cur.vdot, then: before ? before.vdot : null, run: cur.run };
}

/** Per race: the predicted time now and three months ago, in seconds. */
function racePredictions(f) {
  return PERF_RACES.map(([label, m]) => ({ label, m, sec: raceSeconds(f.now, m), before: f.then ? raceSeconds(f.then, m) : null }));
}

/** The heart rate efficiency is told at: about an easy-to-steady run (78% of max), to the nearest 5. */
function perfRefHr() { return Math.round((Store.settings.maxHr * PERF_EASY) / 5) * 5; }

/** Your pace at the reference heart rate: now (last 4 weeks), 3 months ago, and as a line. */
function perfEfficiency() {
  const pts = perfRuns().map((s) => ({ t: s.start, v: efficiency(s.distance, (s.end - s.start) / 1000, s.avgHr) })).filter((p) => Number.isFinite(p.v));
  if (pts.length < 3) return null;
  const now = Date.now(), hr = perfRefHr();
  const cur = medianIn(pts, now - 28 * DAY_MS, now + 1);
  const latest = Number.isFinite(cur) ? cur : median(pts.slice(-5).map((p) => p.v));
  const then = medianIn(pts, now - 104 * DAY_MS, now - 76 * DAY_MS);
  return { hr, pace: paceAtHr(latest, hr), before: Number.isFinite(then) ? paceAtHr(then, hr) : null,
    line: rollingMedian(pts).filter((p) => p.t >= now - 365 * DAY_MS).map((p) => ({ t: p.t, v: paceAtHr(p.v, hr) })) };
}

/** Each day's load from its workouts with heart rate: date -> TRIMP. */
function perfDayLoads() {
  const rest = {}, max = Store.settings.maxHr, out = {};
  for (const s of sessions()) {
    if (!s.avgHr) continue;
    const d = localDate(s.start);
    if (!(d in rest)) rest[d] = restingAround(d);
    out[d] = (out[d] || 0) + trimp((s.end - s.start) / 60000, s.avgHr, rest[d], max);
  }
  return out;
}

/** Fitness, fatigue and form per day for the last `days`, warmed up on the 90 days before; null without workouts. */
function perfLoad(days = 120) {
  const loads = perfDayLoads(), first = Object.keys(loads).sort()[0];
  if (!first) return null;
  const today = todayStr(), from = [first, addDays(today, -(days + 90))].sort()[1];
  const n = Math.round((dayStartMs(today) - dayStartMs(from)) / DAY_MS) + 1;
  return loadSeries(dateRange(today, n).map((date) => ({ date, load: loads[date] || 0 }))).slice(-days);
}

/**
 * Easy, moderate and hard minutes per week of every workout with heart rate (by its average), the last `weeks`;
 * runEasy and run: the running part, for the advice; sports: minutes per sport ({Running: 120, Strength: 80}).
 */
function perfMix(weeks = 8) {
  const max = Store.settings.maxHr, first = weekStart(addDays(todayStr(), -7 * (weeks - 1)));
  const out = Array.from({ length: weeks }, (_, i) => ({ week: addDays(first, 7 * i), easy: 0, mod: 0, hard: 0, run: 0, runEasy: 0, sports: {} }));
  for (const s of sessions()) {
    if (!s.avgHr) continue;
    const w = out.find((x) => x.week === weekStart(localDate(s.start)));
    if (!w) continue;
    const r = s.avgHr / max, min = (s.end - s.start) / 60000, sport = sportGroupOf(s).label;
    if (r < PERF_EASY) w.easy += min; else if (r < PERF_HARD) w.mod += min; else w.hard += min;
    w.sports[sport] = (w.sports[sport] || 0) + min;
    if (isRunType(s)) { w.run += min; if (r < PERF_EASY) w.runEasy += min; }
  }
  return out;
}

/** Runs like this one in the half year before it: about the same distance (±25%), with heart rate. */
function similarRuns(s) {
  return perfRuns().filter((x) => x.id !== s.id && x.start < s.start && x.start > s.start - 182 * DAY_MS &&
    Math.abs(x.distance - s.distance) <= 0.25 * s.distance);
}
