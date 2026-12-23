// Steps bars: one row per range (days, weeks, months), oldest first, and the summary of the
// bars in view: average, total, goal days, the days with the most and fewest steps.
"use strict";

/** The first day to show: the first day with steps, at most 400 days back (years and lifetime: no limit). */
function firstStepsDay(today, all) {
  const known = Object.keys(Store.data.steps).sort();
  if (all && known.length) return known[0] < today ? known[0] : today;
  return known.length && known[0] > addDays(today, -400) ? known[0] : addDays(today, -400);
}

/** Bars for the range: a day's steps, or the average per day of a week or month. */
function stepsItems(range, today, all) {
  const goal = Store.settings.stepGoal, vals = stepValues();
  const first = firstStepsDay(today, all || range === "years");
  const buckets = range === "years" ? yearMonthBuckets(first, today) : rangeBuckets(range, first, today);
  return buckets.map((x) => {
    const v = range === "days" ? stepsOn(x.key) : x.dates.length ? periodStats(vals, x.dates, goal, today).average : 0;
    const top = range === "days" && v ? fmtK(v) : "";
    return { ...x, value: v, top, hit: v >= goal, aria: `${x.name}: ${fmtInt(v)} steps${range === "days" ? "" : " a day"}` };
  });
}

/** The numbers for the bars in view, counting only days up to today. */
function windowStats(items, today) {
  const span = items.flatMap((x) => x.dates), dates = span.filter((d) => d <= today);
  const st = periodStats(dates.map((date) => ({ date, value: stepsOn(date) })), dates, Store.settings.stepGoal, today); // only the days in view: not a list of all your days at every scroll step
  const done = st.days.filter((d) => d.value > 0 && d.date < today);
  const fewest = done.reduce((a, d) => (!a || d.value < a.value ? d : a), null);
  return { ...st, n: dates.length, fewest, first: dates[0], last: dates[dates.length - 1],
    span: span.map((date) => ({ date, value: stepsOn(date) })) }; // with the days still to come, for the goal strip
}

/**
 * Above the chart: the dates in view (tap to pick a date), and in days the steps of the selected day with the
 * average of the days in view under it; in years the average is the big number.
 */
function stepsHead(w, range, day) {
  if (range === "days") {
    return `<button class="daterange" data-pick aria-label="Pick a date">${esc(rangeTitle(range, w.first, w.last))}${icon("next")}</button>
    <div><span class="avgtag">${esc(day === todayStr() ? "Today" : fmtDay(day))}</span></div>
    <div class="sumbig"><span class="num">${fmtInt(stepsOn(day))}</span> steps</div>
    <div class="small mute headavg">Average ${fmtInt(w.average)} a day</div>`;
  }
  return `<button class="daterange" data-pick aria-label="Pick a date">${esc(rangeTitle(range, w.first, w.last))}${icon("next")}</button>
    <div><span class="avgtag">Average</span></div>
    <div class="sumbig"><span class="num">${fmtInt(w.average)}</span> steps a day</div>`;
}

/** Under the chart, as tiles: total and distance, which days reached the goal, the most and fewest steps. */
function stepsDetails(w, range) {
  const km = (w.total * 0.75) / 1000, perDay = (w.average * 0.75) / 1000;
  const top = [statTile("Total", fmtInt(w.total), "steps", `${w.n} ${w.n === 1 ? "day" : "days"}`), statTile("Distance", `~${km < 100 ? km.toFixed(1) : fmtInt(km)}`, "km", `~${perDay.toFixed(1)} km/d`)];
  const ends = [];
  if (w.best) ends.push(statTile("Most", fmtInt(w.best.value), "", esc(fmtDay(w.best.date)), "up"));
  if (w.fewest && w.n > 1) ends.push(statTile("Fewest", fmtInt(w.fewest.value), "", esc(fmtDay(w.fewest.date)), "down"));
  return periodHeading(range, w.first, w.last) + statGrid(top) + goalStrip(w.span, Store.settings.stepGoal, todayStr()) +
    (ends.length ? statGrid(ends) : "");
}

/** What the bars show, above the chart. */
function stepsCaption(range) {
  if (range === "days") return "Steps per day";
  return `Average steps a day, per ${range === "years" ? "month" : range.slice(0, -1)}`;
}
