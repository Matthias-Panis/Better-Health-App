// Steps over your whole history: a bar per month for all of it at once, totals, averages and your
// best day, week, month and year.
"use strict";

function lifetimeSteps(today) {
  const first = firstStepsDay(today, true), n = Math.round((dateObj(today) - dateObj(first)) / DAY_MS) + 1;
  const w = windowStats([{ dates: dateRange(today, n) }], today);
  if (!w.total) return `<div class="card"><div class="empty">No steps yet.</div></div>`;
  const best = (range) => bestPeriod(range === "years" ? rangeBuckets("years", first, today) : stepsItems(range, today), today);
  const tile = (label, x) => x ? statTile(label, fmtInt(x.total), "", esc(x.name), "up") : "";
  const dayTile = w.best ? statTile("Best day", fmtInt(w.best.value), "", esc(fmtDay(w.best.date)), "up") : "";
  return `<div class="shead"><div class="daterange" style="pointer-events:none">Since ${esc(daySpan(first, first))}</div>
      <div><span class="avgtag">Total</span></div>
      <div class="sumbig"><span class="num">${fmtInt(w.total)}</span> steps</div></div>
    <div class="chartcap">Average steps a day, per month</div>${lifetimeBars(today)}
    <div class="card sumcard"><div class="head"><h2>Lifetime</h2><span class="small mute">${fmtInt(n)} days</span></div>
      ${statGrid([statTile("Average", fmtInt(w.average), "steps/d"), statTile("Distance", `~${fmtInt((w.total * 0.75) / 1000)}`, "km", `~${((w.average * 0.75) / 1000).toFixed(1)} km/d`)])}
      ${goalStrip(w.days, Store.settings.stepGoal, today)}
      ${statGrid([dayTile, tile("Best week", shortWeek(best("weeks"))), tile("Best month", best("months")), tile("Best year", best("years"))].filter(Boolean))}
      </div>${recordsLink(`Goal streak ${goalStreak(today).best} days · and your workout bests`)}`;
}

/**
 * Where to write each year under the bars: {bar index: year}, a label starting at its bar. Each year is
 * in the middle of its own months, moved aside where two would touch. When there are too many years to
 * fit, evenly spread ones are left out, never the last. A short first year is left out if it has no room.
 */
function yearLabels(years, width) {
  const need = Math.ceil(30 / (width / years.length)), at = []; // bars a label takes, with some room
  years.forEach((year, i) => {
    if (!i || year !== years[i - 1]) at.push({ year, from: i });
    at[at.length - 1].to = i;
  });
  const every = Math.ceil(need / 12), last = at[at.length - 1].year;
  const kept = at.filter((x) => (last - x.year) % every === 0);
  while (!placeYears(kept, need, years.length - need)) kept.shift();
  return Object.fromEntries(kept.map((x) => [x.start, x.year]));
}

/** Gives each label its first bar. False if one ends up outside its own year. */
function placeYears(kept, need, end) {
  let min = 0, max = end;
  for (const x of kept) { x.start = Math.max(min, Math.round((x.from + x.to + 1 - need) / 2)); min = x.start + need; }
  for (const x of [...kept].reverse()) { x.start = Math.min(max, x.start); max = x.start - need; }
  return kept.length < 2 || (kept[0].start >= 0 && kept.slice(1, -1).every((x) => x.start + need / 2 >= x.from && x.start + need / 2 <= x.to + 1));
}

/** Every month at once (no scrolling), with the years under them. */
function lifetimeBars(today) {
  const months = stepsItems("months", today, true);
  const labels = yearLabels(months.map((x) => Number(x.key.slice(0, 4))), Math.min(window.innerWidth, 640) - 90);
  const items = months.map((x, i) => ({ ...x, sub: "", label: labels[i] ? String(labels[i]) : "" }));
  return scrollBars("lifeBars", items, { height: 130, perView: items.length, allLabels: true, width: 6, gap: 2,
    tickFmt: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)) });
}

/** A month tapped in the Lifetime chart opens its days. */
function bindLifetime(el, today) {
  const box = $("#lifeBars", el);
  if (!box) return;
  bindScrollBars(box, null, (key) => {
    const end = addDays(addDays(key, 31).slice(0, 8) + "01", -1);
    setStepsView("month");
    StepsView.day = end > today ? today : end;
    renderSteps(el);
    window.scrollTo(0, 0);
  });
}

/** A week as "7–13 Sep" instead of "Week of Monday 7 September", so the row fits on one line. */
function shortWeek(x) {
  return x && { ...x, name: daySpan(x.dates[0], x.dates[x.dates.length - 1]) };
}

/** The finished-or-current period with the most steps in total: {name, total}. */
function bestPeriod(items, today) {
  let top = null;
  for (const x of items) {
    const total = windowStats([x], today).total;
    if (total && (!top || total > top.total)) top = { name: x.name, dates: x.dates, total };
  }
  return top;
}
