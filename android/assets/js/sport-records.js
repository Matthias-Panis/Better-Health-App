// Records for every kind of workout, not only running: a section per sport you have done, the one
// you do most first. Running keeps its own records (records.js, with fastest 5 and 10 km); the
// others get the same set where it makes sense: longest, longest time, fastest (rides and swims),
// most calories, most in a week and a month, everything together, and weeks in a row.
"use strict";

/** Sports grouped as you would name them; a workout type in none of them is "Other workouts". */
const SPORT_GROUPS = [
  { label: "Running", tint: "heart", types: [33, 34], one: "run", many: "runs" },
  { label: "Cycling", tint: "blue", types: [4, 5], one: "ride", many: "rides", fast: { min: 10000, speed: true } },
  { label: "Walking", tint: "green", types: [53], one: "walk", many: "walks" },
  { label: "Hiking", tint: "yellow", types: [21], one: "hike", many: "hikes" },
  { label: "Swimming", tint: "teal", types: [48, 49], one: "swim", many: "swims", fast: { min: 400 } },
  { label: "Strength", tint: "orange", types: [45, 55, 8] },
  { label: "HIIT", tint: "red", types: [20] },
  { label: "Yoga", tint: "purple", types: [57] },
  { label: "Rowing", tint: "blue", types: [61, 31] },
  { label: "Elliptical", tint: "steps", types: [60] },
  { label: "Racket sports", tint: "yellow", types: [51, 50, 1], one: "match", many: "matches" },
];
const OTHER_SPORT = { label: "Other workouts", types: null };

/** Which group a workout belongs to. */
function sportGroupOf(s) {
  if (s.origin === "com.sbs.train") return SPORT_GROUPS.find((g) => g.label === "Strength"); // MacroFactor Workouts: gym only
  return SPORT_GROUPS.find((g) => g.types.includes(s.type)) || OTHER_SPORT;
}

/** [{group, sessions}] for every group you have done, the most sessions first. */
function sportsDone() {
  const by = new Map();
  for (const s of sessions()) {
    const g = sportGroupOf(s);
    if (!by.has(g)) by.set(g, []);
    by.get(g).push(s);
  }
  return [...by.entries()].map(([group, list]) => ({ group, sessions: list })).sort((a, b) => b.sessions.length - a.sessions.length);
}

/** Records of one sport: {list, holders}. Running uses its own (runRecords). */
function sportRecords(group, list) {
  if (group.label === "Running") return runRecords();
  const one = group.one || "session", many = group.many || "sessions";
  const dur = (s) => (s.end - s.start) / 1000, withDist = list.filter((s) => s.distance > 0);
  const dist = withDist.length >= Math.max(1, list.length / 2); // a distance sport for you: most sessions have one
  const top = (xs, f) => xs.reduce((a, s) => (!a || f(s) > f(a) ? s : a), null);
  const day = (s) => recDay(localDate(s.start));
  const out = [];
  const add = (label, s, value, unit, sub, look) => s && out.push({ label, value, unit, sub: sub || day(s), id: s.id, ...look });
  if (dist) { const l = top(withDist, (s) => s.distance); add(`Longest ${one}`, l, fmtKm(l.distance), "km", day(l), { tint: "heart", ic: "map" }); }
  const t = top(list, dur);
  add("Longest time", t, fmtHmShort(dur(t) / 60), "", "", { tint: "blue", ic: "clock" });
  if (group.fast) addFastest(add, group, withDist);
  const k = top(list.filter((s) => s.kcal > 0), (s) => s.kcal);
  if (k) add("Most calories", k, fmtInt(k.kcal), "kcal", "", { tint: "orange", ic: "flame" });
  const holders = {};
  for (const r of out) (holders[r.id] = holders[r.id] || []).push(r.label);
  out.push(...sportTotals(list, dist, many));
  return { list: out, holders };
}

/** Fastest ride (average km/h) or swim (pace per 100 m) of at least the group's minimum distance. */
function addFastest(add, group, withDist) {
  const f = group.fast, dur = (s) => (s.end - s.start) / 1000, xs = withDist.filter((s) => s.distance >= f.min);
  if (!xs.length) return;
  const speed = (s) => s.distance / dur(s), best = xs.reduce((a, s) => (!a || speed(s) > speed(a) ? s : a), null);
  const label = `Fastest ${f.min >= 1000 ? f.min / 1000 + " km" : f.min + " m"}+`;
  const sub = `${fmtKm(best.distance)} km · ${recDay(localDate(best.start))}`;
  if (f.speed) add(label, best, (speed(best) * 3.6).toFixed(1), "km/h", sub, { tint: "purple", ic: "zap" });
  else add(label, best, fmtPace(dur(best) / (best.distance / 100)), "/100 m", sub, { tint: "purple", ic: "zap" });
}

/** Most in a week and a month (km, or time when there is no distance), everything, weeks in a row. */
function sportTotals(list, dist, many) {
  const amount = (s) => (dist ? (s.distance || 0) / 1000 : (s.end - s.start) / 60000);
  const show = (v) => (dist ? { value: v.toFixed(1), unit: "km" } : { value: fmtHmShort(v), unit: "" });
  const best = (key) => {
    const m = new Map();
    for (const s of list) { const k = key(localDate(s.start)); m.set(k, (m.get(k) || 0) + amount(s)); }
    return [...m.entries()].reduce((a, e) => (!a || e[1] > a[1] ? e : a), null);
  };
  const week = best(weekStart), month = best((d) => d.slice(0, 7));
  const total = list.reduce((a, s) => a + amount(s), 0), hours = list.reduce((a, s) => a + (s.end - s.start) / 60000, 0);
  const streak = weekStreak(new Set(list.map((s) => weekStart(localDate(s.start)))));
  const monthName = (k) => `${MONTHS_LONG[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
  return [
    { label: "Most in a week", ...show(week[1]), sub: daySpan(week[0], addDays(week[0], 6)), tint: "green" },
    { label: "Most in a month", ...show(month[1]), sub: monthName(month[0]), tint: "steps" },
    { label: `All ${many}`, ...show(total), sub: `${list.length} ${list.length === 1 ? "time" : "times"}${dist ? ` · ${fmtHmShort(hours)}` : ""}`, tint: "teal" },
    { label: "Weeks in a row", value: streak.best, unit: streak.best === 1 ? "week" : "weeks", sub: streak.now === streak.best ? "still going" : `now ${streak.now}`, tint: "yellow" },
  ];
}

/** Workout id -> the record labels it holds, over every sport (for the badges in the list and on a workout). */
function allRecordHolders() {
  const out = {};
  for (const { group, sessions: list } of sportsDone()) {
    const h = sportRecords(group, list).holders;
    for (const id in h) out[id] = (out[id] || []).concat(h[id]);
  }
  return out;
}
