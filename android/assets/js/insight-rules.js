// The suggestions on Home (insights.js): small rules on your own data, each comparing with your own
// normal rather than with general targets, and each staying quiet unless something stands out.
// A rule returns null or {key, tone (warn | good | info), area, icon, title, text, open, id?}; `key`
// says what the suggestion is about, so a dismissed one stays away until something new happens.
"use strict";

const INSIGHT_RULES = [restingUpRule, recoveryRule, shortSleepRule, trainingLoadRule, bedtimeRule, proteinRule,
  newRecordRule, vo2Rule, restingDownRule, greatSleepRule, stepStreakRule, stepsToGoRule, noWorkoutRule];

const ruleMean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const ruleDays = (today, from, to) => dateRange(addDays(today, -from), to - from + 1); // days `to` back up to `from` back

/** Awake resting heart rate of these days, the days without one left out. */
function ruleResting(days) { return days.map((d) => restingOf(heartOn(d))).filter((v) => v > 0); }

/** Resting heart rate 5 bpm or more above your normal on each of the last 2 days. */
function restingUpRule({ today }) {
  const base = ruleResting(ruleDays(today, 3, 32));
  if (base.length < 10) return null;
  const normal = ruleMean(base), last = [addDays(today, -1), today].map((d) => restingOf(heartOn(d)));
  if (!last.every((v) => v && v >= normal + 5)) return null;
  const up = Math.round(ruleMean(last) - normal);
  return { key: `rest-up:${addDays(today, -1)}`, tone: "warn", area: "heart", icon: "heart", open: "pHeart",
    title: `Resting heart rate ${up} bpm above your normal`,
    text: `${Math.round(ruleMean(last))} bpm for 2 days, against ${Math.round(normal)} usually. That can mean stress, a cold coming on or too little recovery: maybe an easy day.` };
}

/** Resting heart rate clearly lower than a few months ago: fitness going up. */
function restingDownRule({ today }) {
  const now = ruleResting(ruleDays(today, 0, 13)), then = ruleResting(ruleDays(today, 60, 89));
  if (now.length < 10 || then.length < 15) return null;
  const down = ruleMean(then) - ruleMean(now);
  if (down < 3) return null;
  return { key: `rest-down:${weekStart(today)}`, tone: "good", area: "heart", icon: "heart", open: "pHeart",
    title: `Resting heart rate down ${Math.round(down)} bpm`,
    text: `${Math.round(ruleMean(now))} bpm the last 2 weeks, ${Math.round(ruleMean(then))} two to three months ago. A sign your fitness is improving.` };
}

/** Under your sleep target by half an hour or more on 3 of the last 4 nights. */
function shortSleepRule({ today, all }) {
  const target = Store.settings.sleepTargetMin, last4 = dateRange(today, 4).map((d) => all.get(d)).filter(Boolean);
  if (last4.length < 3) return null;
  const mins = last4.map((s) => sleepStats(s).asleepMin), short = mins.filter((m) => m < target - 30).length;
  if (short < 3) return null;
  const debt = mins.reduce((a, m) => a + Math.max(0, target - m), 0);
  return { key: `short-sleep:${today}`, tone: "warn", area: "sleep", icon: "moon", open: "pSleep",
    title: `Short sleep ${short} of the last ${last4.length} nights`,
    text: `About ${fmtHmShort(debt)} behind your ${fmtHmShort(target)} a night. An earlier night would help you catch up.` };
}

/** Bedtime this week an hour or more off from the four weeks before. */
function bedtimeRule({ today, all }) {
  const bed = (days) => days.map((d) => all.get(d)).filter(Boolean).map((s) => eveningMin(s.start));
  const now = bed(ruleDays(today, 0, 6)), before = bed(ruleDays(today, 7, 34));
  if (now.length < 4 || before.length < 14) return null;
  const shift = ruleMean(now) - ruleMean(before);
  if (Math.abs(shift) < 60) return null;
  return { key: `bedtime:${weekStart(today)}`, tone: "info", area: "sleep", icon: "moon", open: "pSleep",
    title: `Bedtime ${fmtHmShort(Math.abs(shift))} ${shift > 0 ? "later" : "earlier"} this week`,
    text: `Around ${minClock(Math.round(ruleMean(now)))}, against ${minClock(Math.round(ruleMean(before)))} the weeks before. A steady bedtime makes sleep better.` };
}

/** Last night's sleep the best of the last month. */
function greatSleepRule({ today, all }) {
  const last = scoreFor(today, all);
  if (!last) return null;
  const month = ruleDays(today, 1, 30).filter((d) => all.has(d)).map((d) => scoreFor(d, all).score);
  if (month.length < 10 || last.score <= Math.max(...month) || last.score < 80) return null;
  return { key: `great-sleep:${today}`, tone: "good", area: "sleep", icon: "moon", open: "pSleep",
    title: `Best night of the month: ${last.score}`, text: `${fmtHmShort(last.stats.asleepMin)} asleep. Whatever you did yesterday, it worked.` };
}

/** A hard or long workout yesterday (not a walk) and a short night after it. */
function recoveryRule({ today, all }) {
  const night = all.get(today), y = addDays(today, -1);
  if (!night) return null;
  const hard = sessions().filter((s) => localDate(s.start) === y && sportGroupOf(s).label !== "Walking")
    .find((s) => (s.end - s.start) >= 60 * 60000 || (s.avgHr && s.avgHr >= 0.8 * Store.settings.maxHr));
  const asleep = sleepStats(night).asleepMin;
  if (!hard || asleep >= Store.settings.sleepTargetMin - 60) return null;
  return { key: `recovery:${today}`, tone: "warn", area: "act", icon: "run", open: "pRun", id: hard.id,
    title: "Take it easy today", text: `A ${fmtHmShort((hard.end - hard.start) / 60000)} ${esc(exerciseName(hard.type).toLowerCase())} yesterday and only ${fmtHmShort(asleep)} of sleep: your body is still recovering.` };
}

/** Workout time this week far above your usual week. */
function trainingLoadRule({ today }) {
  const mins = (from, to) => sessions().filter((s) => s.start >= dayStartMs(from) && s.start < dayStartMs(to)).reduce((a, s) => a + (s.end - s.start) / 60000, 0);
  const week = mins(addDays(today, -6), addDays(today, 1)), usual = mins(addDays(today, -34), addDays(today, -6)) / 4;
  if (week < 180 || usual < 30 || week < 1.6 * usual) return null;
  return { key: `load:${weekStart(today)}`, tone: "warn", area: "act", icon: "run", open: "pActivities",
    title: "A big training week", text: `${fmtHmShort(week)} of workouts in 7 days, against ${fmtHmShort(usual)} in a usual week. Plan a rest day so it pays off.` };
}

/** Usually active, but no workout for a week. */
function noWorkoutRule({ today }) {
  const all = sessions(), last = all[0];
  const usual = all.filter((s) => s.start >= dayStartMs(addDays(today, -63)) && s.start < dayStartMs(addDays(today, -7))).length / 8;
  if (!last || usual < 2 || last.start >= dayStartMs(addDays(today, -7))) return null;
  const days = Math.round((dayStartMs(today) - dayStartMs(localDate(last.start))) / DAY_MS);
  return { key: `no-workout:${last.id}`, tone: "info", area: "act", icon: "run", open: "pActivities",
    title: `${days} days without a workout`, text: `You usually do about ${Math.round(usual)} a week. Even a short one keeps the habit going.` };
}

/** A record in the last 3 days. */
function newRecordRule({ today }) {
  const holders = allRecordHolders(), from = dayStartMs(addDays(today, -2));
  const s = sessions().find((x) => x.start >= from && holders[x.id]);
  if (!s) return null;
  const labels = holders[s.id];
  return { key: `record:${s.id}`, tone: "good", area: "act", icon: "trophy", open: "pRun", id: s.id,
    title: labels.length > 1 ? `${labels.length} new records` : `New record: ${labels[0]}`,
    text: `On your ${esc(exerciseName(s.type).toLowerCase())} ${fmtRelDay(localDate(s.start)).toLowerCase()}${labels.length > 1 ? `: ${esc(labels.join(", "))}` : ""}. Nice work.` };
}

/** VO2 max a whole point or more up (or 1.5 down) over 4 weeks. */
function vo2Rule({ today }) {
  const { points: v } = vo2Points();
  if (v.length < 2) return null;
  const last = v[v.length - 1], before = [...v].reverse().find((x) => x.t <= last.t - 28 * DAY_MS);
  if (!before || Date.now() - last.t > 14 * DAY_MS) return null;
  const d = last.value - before.value;
  if (d < 1 && d > -1.5) return null;
  return { key: `vo2:${weekStart(today)}`, tone: d > 0 ? "good" : "info", area: "act", icon: "trend", open: "pVo2",
    title: `VO2 max ${d > 0 ? "up" : "down"} ${Math.abs(d).toFixed(1)} in 4 weeks`,
    text: d > 0 ? `Now ${last.value.toFixed(1)}. Your runs are getting easier for your heart.` : `Now ${last.value.toFixed(1)}. It moves slowly: a few steady runs bring it back.` };
}

/** The step goal reached 3 days or more in a row, up to yesterday (or today, once reached). */
function stepStreakRule({ today }) {
  const goal = Store.settings.stepGoal;
  let n = 0, d = stepsOn(today) >= goal ? today : addDays(today, -1);
  while (stepsOn(d) >= goal) { n++; d = addDays(d, -1); }
  if (n < 3) return null;
  return { key: `streak:${n}`, tone: "good", area: "steps", icon: "steps", open: "pSteps",
    title: `${n} days in a row at your step goal`, text: stepsOn(today) >= goal ? "Today counted too. Keep it going." : `${fmtInt(goal - stepsOn(today))} more steps today keeps the streak.` };
}

/** In the evening, close to the step goal: a walk gets you there. */
function stepsToGoRule({ today }) {
  const left = Store.settings.stepGoal - stepsOn(today), hour = new Date().getHours();
  if (hour < 17 || hour >= 22 || left <= 0 || left > 4500) return null;
  return { key: `to-go:${today}`, tone: "info", area: "steps", icon: "steps", open: "pSteps",
    title: `${fmtInt(left)} steps to your goal`, text: `About a ${Math.max(10, Math.round(left / 110 / 5) * 5)}-minute walk this evening gets you there.` };
}

/** Protein under 85% of your target on most finished days of the last week. */
function proteinRule({ today }) {
  const target = Store.settings.protein, days = ruleDays(today, 1, 7).map(nutritionOn).filter(Boolean);
  if (days.length < 5) return null;
  const low = days.filter((n) => n.protein < 0.85 * target).length;
  if (low < 5) return null;
  return { key: `protein:${weekStart(today)}`, tone: "info", area: "food", icon: "food", open: "pNutrition",
    title: `Protein under target ${low} of ${days.length} days`, text: `About ${Math.round(ruleMean(days.map((n) => n.protein)))} g a day, against your ${target} g. A protein-rich snack is an easy fix.` };
}
