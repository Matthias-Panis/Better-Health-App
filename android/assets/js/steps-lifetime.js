// Steps over your whole history: a bar per month for all of it at once, totals, averages and your
// best day, week, month and year.
"use strict";

function lifetimeSteps(today) {
  const first = firstStepsDay(today, true), n = Math.round((dateObj(today) - dateObj(first)) / DAY_MS) + 1;
  const w = windowStats([{ dates: dateRange(today, n) }], today);
  if (!w.total) return `<div class="card"><div class="empty">No steps yet.</div></div>`;
  const best = (range) => bestPeriod(stepsItems(range, today), today);
  const row = (label, x) => x ? `<tr><td>${label}</td><td>${esc(x.name)} · <span class="num">${fmtInt(x.total)}</span></td></tr>` : "";
  return `<div class="shead"><div class="daterange" style="pointer-events:none">Since ${esc(daySpan(first, first))}</div>
      <div><span class="avgtag">Total</span></div>
      <div class="sumbig"><span class="num">${fmtInt(w.total)}</span> steps</div></div>
    <div class="chartcap">Average steps a day, per month</div>${lifetimeBars(today)}
    <div class="card sumcard"><div class="head"><h2>Lifetime</h2><span class="small mute">${fmtInt(n)} days</span></div>
      <table class="t sum" style="margin-top:0">
      <tr><td>Average</td><td><span class="num">${fmtInt(w.average)}</span> steps a day</td></tr>
      <tr><td>Distance</td><td>about <span class="num">${fmtInt((w.total * 0.75) / 1000)}</span> km</td></tr>
      <tr><td>Days goal reached</td><td class="num">${fmtInt(w.goalDays)}/${fmtInt(n)}</td></tr>
      ${w.best ? `<tr><td>Best day</td><td>${esc(fmtDay(w.best.date))} · <span class="num">${fmtInt(w.best.value)}</span></td></tr>` : ""}
      ${row("Best week", best("weeks"))}${row("Best month", best("months"))}${row("Best year", best("years"))}
      </table></div>`;
}

/** Every month at once (no scrolling), labelled with the year in January. */
function lifetimeBars(today) {
  const months = stepsItems("months", today, true), years = new Set(months.map((x) => x.key.slice(0, 4))).size;
  const every = Math.ceil(years / 7);
  const items = months.map((x, i) => {
    const y = Number(x.key.slice(0, 4)), jan = x.key.slice(5, 7) === "01" || i === 0;
    return { ...x, sub: "", label: jan && (y % every === 0 || i === 0) ? String(y) : "" };
  });
  return scrollBars("lifeBars", items, { height: 130, perView: items.length, allLabels: true, width: 6, gap: 2,
    tickFmt: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)) });
}

/** A month tapped in the Lifetime chart opens its days. */
function bindLifetime(el, today) {
  const box = $("#lifeBars", el);
  if (!box) return;
  bindScrollBars(box, null, (key) => {
    const end = addDays(addDays(key, 31).slice(0, 8) + "01", -1);
    StepsView.range = "days";
    StepsView.day = end > today ? today : end;
    renderSteps(el);
    window.scrollTo(0, 0);
  });
}

/** The finished-or-current period with the most steps in total: {name, total}. */
function bestPeriod(items, today) {
  let top = null;
  for (const x of items) {
    const total = windowStats([x], today).total;
    if (total && (!top || total > top.total)) top = { name: x.name, total };
  }
  return top;
}
