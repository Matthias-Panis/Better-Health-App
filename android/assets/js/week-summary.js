// Home's "This week": six tiles from Monday to today, each with a line that says what the number is
// and what it was last week, so a 0 on a Monday reads as "no run yet", not as a broken number.
// Tap a tile for its page.
"use strict";

/** The days of the week up to today, and the same days of last week. */
function hwWeekDays(today) {
  const mon = weekStart(today), n = dateRange(today, 7).filter((d) => d >= mon).length;
  return { mon, days: dateRange(today, n), prev: dateRange(addDays(today, -7), 7) };
}

const hwMeanOf = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function weekRow(today) {
  const { mon, days, prev } = hwWeekDays(today);
  const tiles = [hwWeekSteps(days, prev), hwWeekRuns(mon), hwWeekActive(mon), hwWeekSleep(days, prev), hwWeekResting(days, prev), hwWeekIntake(days, prev, today)];
  return `<div class="head weekhead"><span class="sh">This week</span><span class="small mute">${mon === today ? "Started today" : `Mon ${esc(daySpan(mon, today))}`}</span></div>
    <div class="weektiles">${statGrid(tiles)}</div>`;
}

function hwWeekSteps(days, prev) {
  const avg = hwMeanOf(days.map(stepsOn)), was = hwMeanOf(prev.map(stepsOn).filter((v) => v > 0));
  return statTile("Steps", fmtInt(avg || 0), "", `a day${was ? ` · last week ${fmtInt(was)}` : ""}`, "", { open: "pSteps" });
}

/** Workouts from Monday on, and in the week before. */
function hwWeekSessions(mon) {
  const from = dayStartMs(mon), fromPrev = dayStartMs(addDays(mon, -7)), all = sessions();
  return { week: all.filter((s) => s.start >= from), prev: all.filter((s) => s.start >= fromPrev && s.start < from) };
}

/** The sports with a distance worth adding up per week, with the word for one session. */
const HW_SPORTS = [
  { label: "Running", types: [33, 34], one: "run", many: "runs" },
  { label: "Cycling", types: [4, 5], one: "ride", many: "rides" },
  { label: "Swimming", types: [48, 49], one: "swim", many: "swims" },
  { label: "Hiking", types: [21], one: "hike", many: "hikes" },
];

/** The sport you spent most time on this week; with none yet, last week's; else running. */
function hwMainSport(week, prev) {
  const time = (xs, sp) => xs.filter((s) => sp.types.includes(s.type)).reduce((a, s) => a + (s.end - s.start), 0);
  const top = (xs) => HW_SPORTS.reduce((best, sp) => (time(xs, sp) > (best ? time(xs, best) : 0) ? sp : best), null);
  return top(week) || top(prev) || HW_SPORTS[0];
}

function hwWeekRuns(mon) {
  const { week, prev } = hwWeekSessions(mon), sp = hwMainSport(week, prev), of = (s) => sp.types.includes(s.type);
  const km = (xs) => xs.filter(of).reduce((a, s) => a + (s.distance || 0), 0) / 1000;
  const n = week.filter(of).length, last = `last week ${km(prev).toFixed(1)} km`;
  const what = n ? `${n} ${n === 1 ? sp.one : sp.many}` : `No ${sp.one} yet`;
  return statTile(sp.label, km(week).toFixed(1), "km", `${what} · ${last}`, "", { open: "pActivities" });
}

function hwWeekActive(mon) {
  const { week, prev } = hwWeekSessions(mon);
  const mins = (xs) => xs.reduce((a, s) => a + (s.end - s.start) / 60000, 0);
  const what = week.length ? `${week.length} ${week.length === 1 ? "workout" : "workouts"}` : "No workout yet";
  return statTile("Active time", mins(week) ? fmtHmShort(mins(week)) : "0 m", "", `${what} · last week ${mins(prev) ? fmtHmShort(mins(prev)) : "0 m"}`, "", { open: "pActivities" });
}

function hwWeekSleep(days, prev) {
  const all = nights(), asleep = (ds) => ds.map((d) => all.get(d)).filter(Boolean).map((s) => sleepStats(s).asleepMin);
  const now = asleep(days), was = hwMeanOf(asleep(prev));
  if (!now.length) return statTile("Asleep", "–", "", "No night recorded yet", "", { open: "pSleep" });
  return statTile("Asleep", fmtHmShort(hwMeanOf(now)), "", `${now.length === 1 ? "1 night" : `avg of ${now.length} nights`}${was ? ` · last week ${fmtHmShort(was)}` : ""}`, "", { open: "pSleep" });
}

function hwWeekResting(days, prev) {
  const now = Math.round(heartMetric(days.map(heartOn), "rest")), was = Math.round(heartMetric(prev.map(heartOn), "rest"));
  if (!now) return statTile("Resting", "–", "", "No heart rate yet", "", { open: "pHeart" });
  return statTile("Resting", now, "bpm", `avg${was ? ` · last week ${was}` : ""}`, "", { open: "pHeart" });
}

/** Calories eaten: complete days only, since today is not over (and MacroFactor logs come in through the day). */
function hwWeekIntake(days, prev, today) {
  const kcal = (ds) => ds.map(nutritionOn).filter(Boolean).map((n) => n.kcal);
  const now = kcal(days.filter((d) => d < today)), was = hwMeanOf(kcal(prev));
  const last = was ? ` · last week ${fmtInt(was)}` : "";
  if (!now.length) return statTile("Eaten", "–", "", `Finished days only${last}`, "", { open: "pNutrition" });
  return statTile("Eaten", fmtInt(hwMeanOf(now)), "kcal", `a day${last}`, "", { open: "pNutrition" });
}
