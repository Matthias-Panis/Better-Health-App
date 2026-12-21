// Records: your bests on one page, opened from Activities and Steps: steps first, then a section per
// sport you have done, the one you do most first (sport-records.js).
// Run records use whole runs (distance, time, average pace), because the samples inside a run are
// only read when you open it. The runs that hold a record get a badge in the workout list.
"use strict";

const isRunType = (s) => s.type === 33 || s.type === 34;

/** "Sat 13 Jun", with the year when it is not this year: "Sat 20 Dec 2025". */
function recDay(date) { return date.slice(0, 4) === todayStr().slice(0, 4) ? fmtDay(date) : `${fmtDay(date)} ${date.slice(0, 4)}`; }

/** Running records: each {label, value, unit, sub, id?}, and the ids of runs that hold one. */
function runRecords() {
  const runs = sessions().filter((s) => isRunType(s) && s.distance > 0);
  if (!runs.length) return { list: [], holders: {} };
  const dur = (s) => (s.end - s.start) / 1000, pace = (s) => dur(s) / (s.distance / 1000);
  const top = (xs, f) => xs.reduce((a, s) => (!a || f(s) > f(a) ? s : a), null);
  const when = (s) => `${fmtKm(s.distance)} km · ${recDay(localDate(s.start))}`;
  const list = [];
  const add = (label, s, value, unit, sub) => s && list.push({ label, value, unit, sub: sub || when(s), id: s.id });
  const long = top(runs, (s) => s.distance);
  add("Longest run", long, fmtKm(long.distance), "km", recDay(localDate(long.start)));
  const time = top(runs, dur);
  add("Longest time", time, fmtDuration(dur(time)), "");
  for (const km of [5, 10, 21.1]) {
    const fast = top(runs.filter((s) => s.distance >= km * 1000 * 0.98), (s) => -pace(s));
    if (fast) add(`Fastest ${km === 21.1 ? "half" : km + " km"}+`, fast, fmtPace(pace(fast)), "/km");
  }
  const holders = {};
  for (const r of list) (holders[r.id] = holders[r.id] || []).push(r.label);
  list.push(...runTotals(runs));
  return { list, holders };
}

/** Most km in a week and a month, all km run, and weeks in a row with a run. */
function runTotals(runs) {
  const byKey = (key) => {
    const m = new Map();
    for (const s of runs) { const k = key(localDate(s.start)); m.set(k, (m.get(k) || 0) + s.distance / 1000); }
    return [...m.entries()].reduce((a, e) => (!a || e[1] > a[1] ? e : a), null);
  };
  const week = byKey(weekStart), month = byKey((d) => d.slice(0, 7));
  const total = runs.reduce((a, s) => a + s.distance, 0) / 1000;
  const streak = weekStreak(new Set(runs.map((s) => weekStart(localDate(s.start)))));
  const monthName = (k) => `${MONTHS_LONG[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
  return [
    { label: "Most in a week", value: week[1].toFixed(1), unit: "km", sub: daySpan(week[0], addDays(week[0], 6)) },
    { label: "Most in a month", value: month[1].toFixed(1), unit: "km", sub: monthName(month[0]) },
    { label: "All runs", value: fmtInt(total), unit: "km", sub: `${runs.length} runs` },
    { label: "Weeks in a row", value: streak.best, unit: streak.best === 1 ? "week" : "weeks", sub: streak.now === streak.best ? "still going" : `now ${streak.now}` },
  ];
}

/** The longest run of weeks with at least one run, and the run that is still going (this or last week). */
function weekStreak(weeks) {
  const sorted = [...weeks].sort();
  let best = 0, run = 0, prev = null;
  for (const w of sorted) { run = prev && addDays(prev, 7) === w ? run + 1 : 1; best = Math.max(best, run); prev = w; }
  const thisWeek = weekStart(todayStr());
  let now = 0, w = weeks.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  while (weeks.has(w)) { now++; w = addDays(w, -7); }
  return { best, now };
}

/** Step records: best day, week, month and year, and the longest run of days on goal. */
function stepRecords() {
  const today = todayStr(), first = firstStepsDay(today, true);
  const n = Math.round((dateObj(today) - dateObj(first)) / DAY_MS) + 1;
  const w = windowStats([{ dates: dateRange(today, n) }], today);
  if (!w.total) return [];
  const best = (range) => bestPeriod(range === "years" ? rangeBuckets("years", first, today) : stepsItems(range, today), today);
  const list = [];
  if (w.best) list.push({ label: "Best day", value: fmtInt(w.best.value), unit: "", sub: recDay(w.best.date), day: w.best.date });
  const wk = shortWeek(best("weeks")), mo = best("months"), yr = best("years");
  if (wk) list.push({ label: "Best week", value: fmtInt(wk.total), unit: "", sub: wk.name, day: wk.dates[wk.dates.length - 1] });
  if (mo) list.push({ label: "Best month", value: fmtInt(mo.total), unit: "", sub: mo.name });
  if (yr) list.push({ label: "Best year", value: fmtInt(yr.total), unit: "", sub: yr.name });
  const s = goalStreak(today);
  list.push({ label: "Goal streak", value: s.best, unit: s.best === 1 ? "day" : "days", sub: `${s.now && s.now === s.best ? "still going" : `now ${s.now}`} · ${fmtInt(Store.settings.stepGoal)}+ a day` });
  return list;
}

/** The longest run of days that reached the step goal, and the one still going (today may still get there). */
function goalStreak(today) {
  const goal = Store.settings.stepGoal, days = Object.keys(Store.data.steps).sort();
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    if (stepsOn(d) < goal) { run = 0; prev = d; continue; }
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  let now = 0, d = stepsOn(today) >= goal ? today : addDays(today, -1);
  while (stepsOn(d) >= goal) { now++; d = addDays(d, -1); }
  return { best, now };
}

/** One record as a tile; with a run or a day it opens that run or day. */
function recordTile(r) {
  const tile = statTile(r.label, r.value, r.unit, esc(r.sub), "", r.tint || r.ic ? { tint: r.tint, ic: r.ic } : null);
  if (r.id) return `<button class="recbtn" data-open="pRun" data-id="${esc(r.id)}">${tile}</button>`;
  if (r.day) return `<button class="recbtn" data-open="pSteps" data-day="${r.day}">${tile}</button>`;
  return tile;
}

function renderRecords(el) {
  const card = (title, sub, list) => list.length ? `<div class="card"><div class="head"><h2>${esc(title)}</h2><span class="small mute">${esc(sub)}</span></div>
    ${statGrid(list.map(recordTile))}</div>` : "";
  const first = firstStepsDay(todayStr(), true), done = sportsDone();
  const sports = done.map(({ group, sessions: list }) => {
    const n = list.length, word = n === 1 ? group.one || "session" : group.many || "sessions";
    return card(group.label, `${n} ${word}`, sportRecords(group, list).list);
  }).join("");
  el.innerHTML = pageBar("Records", "Your bests so far · tap one to open it") +
    card("Steps", "since " + daySpan(first, first), stepRecords()) +
    (sports || `<div class="card"><div class="empty">No workouts yet.</div></div>`);
}

/** A link to the Records page, with a teaser. */
function recordsLink(teaser) {
  return `<button class="card reclink" data-open="pRecords"><span class="ico">${icon("trophy")}</span>
    <span><b>Records</b><small>${esc(teaser)}</small></span>${icon("next")}</button>`;
}

/** Badge for a run that holds a record: "Longest run", or "2 records". */
function recordBadge(labels) {
  if (!labels || !labels.length) return "";
  return `<span class="recbadge">${icon("trophy")}${esc(labels.length === 1 ? labels[0] : `${labels.length} records`)}</span>`;
}

registerPage("pRecords", renderRecords);
