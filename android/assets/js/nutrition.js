// Nutrition: the last 7 days of calories against your target, and average macros. The analysis
// stays in MacroFactor; this is the overview next to your other data.
"use strict";

function renderNutrition(el) {
  const today = todayStr();
  const dates = dateRange(today, 7);
  const days = dates.map((d) => ({ date: d, n: nutritionOn(d) }));
  el.innerHTML = pageBar("Nutrition", "Last 7 days, from MacroFactor") + kcalChart(days, today) + macroAverages(days, today) + nutritionNote();
}

function kcalChart(days, today) {
  const target = Store.settings.kcal;
  const items = days.map((x) => ({
    label: DAY_NAMES[dateObj(x.date).getDay()], value: x.n ? x.n.kcal : 0, top: x.n ? fmtK(x.n.kcal) : "–",
    hit: x.n && Math.abs(x.n.kcal - target) <= target * 0.1, now: x.date === today,
  }));
  const logged = days.filter((x) => x.n && x.date < today);
  const avg = logged.length ? logged.reduce((a, x) => a + x.n.kcal, 0) / logged.length : 0;
  return `<div class="stats" style="margin:8px 18px 0"><div><small>Average per day (complete days)</small>
    <div class="big num teal" style="font-size:32px">${logged.length ? fmtInt(avg) : "–"}<span class="u">kcal</span></div></div></div>
    ${barChart(items, { height: 170, goal: target, goalLabel: `Target ${fmtK(target)}` })}`;
}

function macroAverages(days, today) {
  const logged = days.filter((x) => x.n && x.date < today);
  if (!logged.length) return `<div class="card"><div class="empty">No complete days logged this week.</div></div>`;
  const avg = (k) => logged.reduce((a, x) => a + (x.n[k] || 0), 0) / logged.length;
  const s = Store.settings;
  const row = (label, k, goal, color) => {
    const v = avg(k);
    return `<div class="why"><div class="head"><b style="font-weight:600">${label}</b><b class="num">${fmtInt(v)}<span class="mute" style="font-weight:500"> / ${fmtInt(goal)} g</span></b></div>
      <div class="mb"><i style="width:${clampPct(v / goal)};background:${color}"></i></div></div>`;
  };
  return `<div class="card"><h2 style="margin-bottom:4px">Average macros</h2>
    ${row("Protein", "protein", s.protein, "var(--m-prot)")}${row("Carbs", "carbs", s.carbs, "var(--m-carb)")}${row("Fat", "fat", s.fat, "var(--m-fat)")}</div>`;
}

function nutritionNote() {
  return `<div class="note"><span>Targets are set in <b>Settings</b>. Health Connect does not pass on MacroFactor's own targets.</span></div>`;
}

registerPage("pNutrition", renderNutrition);
