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
  return rangeBuckets(range, firstStepsDay(today, all || range === "years"), today).map((x) => {
    const v = range === "days" ? stepsOn(x.key) : periodStats(vals, x.dates, goal, today).average;
    const top = range === "days" && v ? fmtK(v) : "";
    return { ...x, value: v, top, hit: v >= goal, aria: `${x.name}: ${fmtInt(v)} steps${range === "days" ? "" : " a day"}` };
  });
}

/** The numbers for the bars in view, counting only days up to today. */
function windowStats(items, today) {
  const dates = items.flatMap((x) => x.dates).filter((d) => d <= today);
  const st = periodStats(stepValues(), dates, Store.settings.stepGoal, today);
  const done = st.days.filter((d) => d.value > 0 && d.date < today);
  const fewest = done.reduce((a, d) => (!a || d.value < a.value ? d : a), null);
  return { ...st, n: dates.length, fewest, first: dates[0], last: dates[dates.length - 1] };
}

/** Above the chart: the dates in view (tap to pick a date) and the average. */
function stepsHead(w, range) {
  return `<button class="daterange" data-pick aria-label="Pick a date">${esc(rangeTitle(range, w.first, w.last))}${icon("next")}</button>
    <div><span class="avgtag">Average</span></div>
    <div class="sumbig"><span class="num">${fmtInt(w.average)}</span> steps a day</div>`;
}

/** Under the chart: distance, total, goal days and the days with the most and fewest steps. */
function stepsDetails(w, range) {
  const day = (d) => `${esc(fmtDay(d.date))} · <span class="num">${fmtInt(d.value)}</span>`;
  return `${periodHeading(range, w.first, w.last)}<table class="t sum" style="margin-top:0">
      <tr><td>Total steps</td><td class="num">${fmtInt(w.total)}</td></tr>
      <tr><td>Distance</td><td>about <span class="num">${((w.average * 0.75) / 1000).toFixed(1)}</span> km a day</td></tr>
      <tr><td>Days goal reached</td><td class="num">${w.goalDays}/${w.n}</td></tr>
      ${w.best ? `<tr><td>Day with most steps</td><td>${day(w.best)}</td></tr>` : ""}
      ${w.fewest && w.n > 1 ? `<tr><td>Day with fewest steps</td><td>${day(w.fewest)}</td></tr>` : ""}
    </table>`;
}

/** What the bars show, above the chart. */
function stepsCaption(range) {
  return range === "days" ? "Steps per day" : `Average steps a day, per ${range.slice(0, -1)}`;
}
