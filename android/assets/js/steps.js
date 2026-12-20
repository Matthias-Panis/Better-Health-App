// Steps. Days: every day in a row you scroll sideways through; the day in the middle shows its
// steps by hour, with the totals of its week. Month and year: a period at a time; swipe the
// chart to move to the period before or after, tap a month in the year to open it.
"use strict";

const StepsView = { range: "week", offset: 0, day: null };

function renderSteps(el) {
  const today = todayStr();
  if (StepsView.range === "week" && !StepsView.day) StepsView.day = today;
  const p = stepsPeriod(today);
  pickStepsDay(p, today);
  const chart = p.kind === "week" ? daysScroller(today) : stepsChart(p, today);
  el.innerHTML = tabBar("Steps") + rangeChips() + `<div id="stepsHead">${periodNav(p)}</div>` + `<div id="stepsChart">${chart}</div>` +
    `<div id="stepsDay">${p.kind === "year" ? "" : dayCard(StepsView.day, today)}</div>` +
    `<div class="grid2" style="margin:14px 12px 0" id="stepsTotals">${stepsTotals(p)}</div>` + stepsInsight(today);
  bindStepsControls(el);
}

function rangeChips() {
  const b = (r, label) => `<button data-range="${r}" class="${StepsView.range === r ? "on" : ""}">${label}</button>`;
  return `<div class="chips">${b("week", "Days")}${b("month", "Month")}${b("year", "Year")}</div>`;
}

/** The period on screen: its dates (or months for a year), stats and the one before it. */
function stepsPeriod(today) {
  const goal = Store.settings.stepGoal, vals = stepValues(), off = StepsView.offset;
  if (StepsView.range === "year") return yearPeriod(today, off);
  if (StepsView.range === "month") return monthPeriod(today, off);
  const dates = dateRange(addDays(weekStart(StepsView.day || today), 6), 7);
  const prev = dateRange(addDays(dates[0], -1), 7);
  return {
    kind: "week", dates, title: `${fmtDay(dates[0])} – ${fmtDay(dates[6])}`,
    stats: periodStats(vals, dates, goal, today), prevStats: periodStats(vals, prev, goal, today),
  };
}

/** A calendar month, `off` months back. */
function monthPeriod(today, off) {
  const goal = Store.settings.stepGoal, vals = stepValues();
  const t = dateObj(today);
  const monthDates = (m) => {
    const first = new Date(t.getFullYear(), t.getMonth() - m, 1);
    const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return { first, dates: dateRange(localDate(new Date(first.getFullYear(), first.getMonth(), n).getTime()), n) };
  };
  const cur = monthDates(off), prev = monthDates(off + 1);
  return {
    kind: "month", dates: cur.dates, title: `${MONTHS_LONG[cur.first.getMonth()]} ${cur.first.getFullYear()}`,
    stats: periodStats(vals, cur.dates, goal, today), prevStats: periodStats(vals, prev.dates, goal, today),
  };
}

/** The selected day stays when it is in the period on screen; otherwise today, or the last day. */
function pickStepsDay(p, today) {
  if (p.kind === "year") return;
  if (StepsView.day && p.dates.includes(StepsView.day)) return;
  StepsView.day = p.dates.includes(today) ? today : p.dates.filter((d) => d <= today).pop() || p.dates[0];
}

/** Twelve months: the average per day in each. */
function yearPeriod(today, off) {
  const t = dateObj(today);
  const months = [];
  for (let i = 11; i >= 0; i--) months.push(new Date(t.getFullYear(), t.getMonth() - i - 12 * off, 1));
  const goal = Store.settings.stepGoal, vals = stepValues();
  const items = months.map((m) => {
    const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const st = periodStats(vals, dateRange(localDate(new Date(m.getFullYear(), m.getMonth(), days).getTime()), days), goal, today);
    return { month: m, stats: st };
  });
  const withData = items.filter((x) => x.stats.total > 0);
  const avg = withData.length ? withData.reduce((a, x) => a + x.stats.average, 0) / withData.length : 0;
  const total = items.reduce((a, x) => a + x.stats.total, 0);
  return { kind: "year", items, title: `${MONTHS[months[0].getMonth()]} ${months[0].getFullYear()} – ${MONTHS[months[11].getMonth()]} ${months[11].getFullYear()}`,
    stats: { average: avg, total, goalDays: items.reduce((a, x) => a + x.stats.goalDays, 0), best: null }, prevStats: null };
}

function periodNav(p) {
  const ch = p.prevStats ? change(p.stats.average, p.prevStats.average) : null;
  const pill = ch == null ? "" : `<div><small>vs ${p.kind === "week" ? "week" : "month"} before</small><span class="pill ${ch >= 0 ? "up" : "down"} num" style="margin-top:6px">${ch >= 0 ? "+" : ""}${Math.round(ch * 100)}%</span></div>`;
  const nav = p.kind === "week"
    ? `<div class="period" style="justify-content:center;min-height:40px"><div class="small mute" style="font-weight:500">Week ${esc(p.title)}</div></div>`
    : `<div class="period"><button class="round" data-step="1" aria-label="Earlier">${icon("back")}</button>
    <div class="small mute" style="font-weight:500">${esc(p.title)}</div>
    <button class="round" data-step="-1" aria-label="Later" ${StepsView.offset === 0 ? "disabled" : ""}>${icon("next")}</button></div>`;
  return `${nav}
    <div class="stats" style="margin:8px 18px 0"><div><small>Average per day</small><div class="big num teal" style="font-size:32px">${fmtInt(p.stats.average)}</div></div>${pill}</div>`;
}

function stepsChart(p, today) {
  const goal = Store.settings.stepGoal;
  if (p.kind === "year") {
    const items = p.items.map((x, i) => ({ label: MONTHS[x.month.getMonth()][0], value: x.stats.average, top: "", hit: x.stats.average >= goal,
      key: String(11 - i + 12 * StepsView.offset), aria: `${MONTHS_LONG[x.month.getMonth()]}: ${fmtInt(x.stats.average)} a day` }));
    return barChart(items, { height: 170, goal, goalLabel: `Goal ${fmtK(goal)}`, gap: 5 });
  }
  const week = p.kind === "week";
  const items = p.stats.days.map((d) => ({
    label: week ? DAY_NAMES[dateObj(d.date).getDay()] : (dateObj(d.date).getDate() % 5 === 0 ? String(dateObj(d.date).getDate()) : ""),
    value: d.value, top: week ? fmtK(d.value) : "", hit: d.value >= goal, now: d.date === today,
    sel: d.date === StepsView.day, key: d.date, aria: `${fmtDayLong(d.date)}: ${fmtInt(d.value)} steps`,
  }));
  return barChart(items, { height: week ? 180 : 160, goal, goalLabel: `Goal ${fmtK(goal)}`, gap: week ? 10 : 3 });
}

/** Every day with steps (up to 400 days back), oldest first, as scrollable bars. */
function daysScroller(today) {
  const goal = Store.settings.stepGoal;
  const known = Object.keys(Store.data.steps).sort();
  const first = known.length && known[0] > addDays(today, -400) ? known[0] : addDays(today, -400);
  const n = Math.round((dateObj(today) - dateObj(first)) / DAY_MS) + 1;
  const items = dateRange(today, Math.max(7, n)).map((d) => {
    const o = dateObj(d), v = stepsOn(d);
    return { key: d, label: DAY_NAMES[o.getDay()], sub: o.getDate() === 1 ? MONTHS[o.getMonth()] : String(o.getDate()),
      value: v, top: v ? fmtK(v) : "", hit: v >= goal, now: d === today, aria: `${fmtDayLong(d)}: ${fmtInt(v)} steps` };
  });
  return scrollBars("stepsDays", items, { height: 150, goal, selected: StepsView.day }) + `<div class="glegend"><i></i>Goal ${fmtK(goal)}</div>`;
}

/** A day came to rest in the middle: show it and the totals of its week, without redrawing the bars. */
function showStepsDay(el, date) {
  const today = todayStr();
  StepsView.day = date;
  const p = stepsPeriod(today);
  $("#stepsHead", el).innerHTML = periodNav(p);
  $("#stepsDay", el).innerHTML = dayCard(date, today);
  $("#stepsTotals", el).innerHTML = stepsTotals(p);
}

function stepsTotals(p) {
  const s = p.stats;
  const n = p.kind === "year" ? "" : ` <span style="font-size:14px;font-weight:500" class="mute">of ${p.dates.filter((d) => d <= todayStr()).length} days</span>`;
  return `<div class="tile"><div class="small mute">Total</div><div class="num" style="margin-top:4px;font-size:21px;font-weight:700">${fmtInt(s.total)}</div>
    <div class="small mute">about ${fmtInt((s.total * 0.75) / 1000)} km</div></div>
    <div class="tile"><div class="small mute">Goal reached</div><div class="num" style="margin-top:4px;font-size:21px;font-weight:700">${s.goalDays}${n}</div>
    <div class="small mute">${s.best ? `Best: ${fmtDay(s.best.date)}, ${fmtInt(s.best.value)}` : "&nbsp;"}</div></div>`;
}

/** The tapped day: its steps against the goal and, for the last 35 days, steps per hour. */
function dayCard(date, today) {
  if (!date) return "";
  const goal = Store.settings.stepGoal;
  const v = stepsOn(date);
  const hours = hourlyOn(date);
  const busy = hours.length ? busiestHour(hours) : null;
  const left = goal - v;
  const sub = date > today ? "Still to come" : v >= goal ? `Goal reached, ${fmtInt(v - goal)} over` : `${fmtInt(left)} under your goal`;
  return `<div class="card daycard"><div class="head"><h2>${esc(date === today ? "Today" : fmtDayLong(date))}</h2>${busy ? `<span class="small mute">Busiest: ${busy}</span>` : ""}</div>
    <div style="display:flex;align-items:baseline;gap:6px;margin-top:4px"><span class="big num teal">${fmtInt(v)}</span><span class="mute">steps</span></div>
    <div class="small mute">${sub}</div>${hours.length ? hourBars(hours) + hourNote(hours, v) : ""}</div>`;
}

/** Steps per hour come from the phone's own step counter; say so when the watch counted clearly more. */
function hourNote(hours, dayTotal) {
  const sum = hours.reduce((a, h) => a + h.value, 0);
  if (sum >= dayTotal * 0.9) return "";
  return `<div class="small mute" style="margin-top:8px">Per hour from your phone's step counter (${fmtInt(sum)} steps). Steps the watch counted without your phone are in the day total but not in this chart.</div>`;
}

function stepsInsight(today) {
  const q = quietWeekday(stepValues(), today);
  if (!q) return "";
  return `<div class="note"><span><b>${WEEKDAYS[q.weekday]}s are your quiet day.</b> Your last ${q.weeks} ${WEEKDAYS[q.weekday]}s averaged ${fmtInt(q.average)} steps, about ${fmtInt(q.others - q.average)} under the rest of the week.</span></div>`;
}

function bindStepsControls(el) {
  for (const b of el.querySelectorAll("[data-range]")) {
    b.addEventListener("click", () => { StepsView.range = b.dataset.range; StepsView.offset = 0; StepsView.day = null; renderSteps(el); window.scrollTo(0, 0); });
  }
  for (const b of el.querySelectorAll("[data-step]")) b.addEventListener("click", () => moveStepsPeriod(el, Number(b.dataset.step)));
  if (StepsView.range === "week") {
    bindScrollBars($("#stepsDays", el), StepsView.day, (d) => showStepsDay(el, d));
    return;
  }
  const chart = $("#stepsChart", el);
  onSwipe(chart, (dir) => moveStepsPeriod(el, -dir));
  onBarTap(chart, (key) => {
    if (StepsView.range === "year") { StepsView.range = "month"; StepsView.offset = Number(key); StepsView.day = null; }
    else StepsView.day = key;
    renderSteps(el);
  });
}

/** One period earlier (+1) or later (-1); never past the current one. */
function moveStepsPeriod(el, step) {
  const next = Math.max(0, StepsView.offset + step);
  if (next === StepsView.offset) return;
  StepsView.offset = next;
  renderSteps(el);
}

registerPage("pSteps", renderSteps);
