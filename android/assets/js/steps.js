// Steps: one row of bars per range (days, weeks, months) that you scroll through freely. The
// summary on top follows the bars in view; tap its dates to pick a date from a calendar. In days,
// tap a day for its steps by hour; in weeks and months, tap a bar to open its days.
"use strict";

const StepsView = { view: "week", range: "days", day: null, zoom: {} }; // zoom: range -> level (ZOOM_LEVELS)
const STEPS_VIEWS = ["week", "month", "year", "lifetime"];

/** Show a view: Week and Month are days (7 or 30 on screen), Year the months of a calendar year. */
function setStepsView(view) {
  const v = viewRange(view, "years");
  StepsView.view = view; StepsView.range = v.range;
  if (v.range === "days") StepsView.zoom.days = v.zoom;
}

/** Opened from the tab bar or Home: days, today. Redrawn after a sync or coming back: as it was. */
function renderSteps(el, opts) {
  if (el.classList.contains("swbody")) el = el.parentElement; // a page kept from a swipe: draw the whole page
  const today = todayStr();
  if (opts && opts.entered) { setStepsView("week"); StepsView.day = opts.day && opts.day <= today ? opts.day : today; }
  if (!StepsView.day || StepsView.day > today) StepsView.day = today;
  if (StepsView.range === "lifetime") {
    el.innerHTML = tabBar("Steps") + rangeChips("lifetime", STEPS_VIEWS) + lifetimeSteps(today);
    bindRangeChips(el);
    bindLifetime(el, today);
    return;
  }
  const items = stepsItems(StepsView.range, today);
  el.innerHTML = tabBar("Steps") + rangeChips(StepsView.view, STEPS_VIEWS) + `<div class="shead" id="stepsHead"></div>` +
    `<div class="chartcap">${stepsCaption(StepsView.range)}</div>` + stepsBars(items) +
    `<div id="stepsDay">${StepsView.range === "days" ? dayCard(StepsView.day, today) : ""}</div>` + `<div class="card sumcard" id="stepsSum"></div>` +
    datePicker("stepsPick", firstStepsDay(today), today, StepsView.day) + stepsInsight(today);
  bindStepsControls(el, items, today);
}

function stepsBars(items) {
  const goal = Store.settings.stepGoal, days = StepsView.range === "days";
  return scrollBars("stepsBars", items, { height: 150, goal, avg: true, tickFmt: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)), width: days ? 42 : 30, gap: days ? 8 : 12, perView: zoomPer(StepsView.range, StepsView.zoom[StepsView.range]), selected: days ? StepsView.day : null, step: StepsView.range === "years" ? 12 : 0 }) +
    `<div class="glegend"><i class="gl"></i>Goal ${fmtK(goal)}<i class="dot"></i>Average</div>`;
}

/** The selected day against the goal and, for the last 35 days, steps per hour. Its steps are the big number on top. */
function dayCard(date, today) {
  if (!date) return "";
  const goal = Store.settings.stepGoal;
  const v = stepsOn(date);
  const hours = hourlyOn(date);
  const busy = hours.length ? busiestHour(hours) : null;
  const left = goal - v;
  const sub = date > today ? "Still to come" : v >= goal ? `Goal reached, ${fmtInt(v - goal)} over` : `${fmtInt(left)} under your goal`;
  return `<div class="card daycard"><div class="head"><h2>${esc(date === today ? "Today" : fmtDayLong(date))}</h2>${busy ? `<span class="small mute" data-hournote="Busiest: ${busy}">Busiest: ${busy}</span>` : ""}</div>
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

/** What a Steps page drawn ahead depends on, besides the range. */
function stepsPeekKey() { return JSON.stringify([StepsView.day, { ...StepsView.zoom, days: 0 }, todayStr(), PageKeep.rev]); } // the days zoom comes with the range

function bindRangeChips(el) {
  swipeRanges(el, STEPS_VIEWS, () => StepsView.view, (v, dir) => {
    setStepsView(v);
    renderSteps(el);
  }, (v, box) => { box._key = stepsPeekKey(); renderOff(StepsView, () => setStepsView(v), renderSteps, box); },
  (v, box) => { // the page drawn ahead is kept when nothing changed since
    if (box._key !== stepsPeekKey()) return false;
    setStepsView(v);
    return true;
  });
  for (const b of el.querySelectorAll("[data-range]")) {
    b.addEventListener("click", () => { const from = pillAt(el); setStepsView(b.dataset.range); renderSteps(el); slidePill(el, from); window.scrollTo(0, 0); });
  }
}

function bindStepsControls(el, items, today) {
  bindRangeChips(el);
  const box = $("#stepsBars", el);
  bindScrollBars(box, stepsScrollKey(StepsView.range, StepsView.day), (key) => tapStepsBar(el, items, key));
  let rest = 0, newest = items[items.length - 1];
  watchBarsInView(box, (a, b) => {
    newest = items[b];
    showStepsWindow(el, box, items.slice(a, b + 1), today);
    clearTimeout(rest);
    if (StepsView.range === "days") rest = setTimeout(() => selectRightmost(el, box, items[b].key), 300);
  });
  onPinch(box, (steps) => zoomSteps(el, newest, steps, today));
  $("#stepsHead", el).addEventListener("click", (e) => { if (e.target.closest("[data-pick]")) openPicker($("#stepsPick", el)); });
  bindHourTap($("#stepsDay", el));
  $("#stepsPick", el).addEventListener("change", (e) => jumpSteps(el, box, e.target.value));
}

/** Pinched: more or fewer bars on screen, keeping the newest bar in view on the right. */
function zoomSteps(el, newest, steps, today) {
  const r = StepsView.range, level = clampZoom(r, (StepsView.zoom[r] || 0) + steps);
  if (level === clampZoom(r, StepsView.zoom[r])) return;
  StepsView.zoom[r] = level;
  if (r === "days") StepsView.view = dayViewOf(level);
  const last = newest.dates[newest.dates.length - 1];
  StepsView.day = last > today ? today : last;
  renderSteps(el);
}

/** The bars in view changed: redo the summary and move the average line. */
function showStepsWindow(el, box, visible, today) {
  const w = windowStats(visible, today);
  box._window = w;
  setStepsHead($("#stepsHead", el), stepsHead(w, StepsView.range, StepsView.day));
  setAvgLine(box, w.average);
  const sum = () => { $("#stepsSum", el).innerHTML = stepsDetails(w, StepsView.range); };
  clearTimeout(box._sumT);
  if (!box._sumShown) { box._sumShown = true; sum(); } // the first time at once: the page is being drawn
  else box._sumT = setTimeout(sum, 150); // while scrolling the tiles are off screen: once it slows down is soon enough
}

/** The header above the bars: drawn once, then while scrolling only its texts change (cheaper). */
function setStepsHead(head, html) {
  if (!head.firstElementChild) { head.innerHTML = html; return; }
  const tmp = document.createElement("div");
  tmp.innerHTML = html;
  for (const sel of [".daterange", ".avgtag", ".sumbig .num", ".headavg"]) {
    const now = head.querySelector(sel), next = tmp.querySelector(sel);
    if (!now && !next) continue; // only days have the average line
    if (!now || !next) { head.innerHTML = html; return; }
    if (now.innerHTML !== next.innerHTML) now.innerHTML = next.innerHTML;
  }
}

/** Days: another day is selected: its steps on top, and its hours below. */
function showStepsDay(el, date) {
  const w = $("#stepsBars", el)._window;
  if (w) setStepsHead($("#stepsHead", el), stepsHead(w, "days", date));
  $("#stepsDay", el).innerHTML = dayCard(date, todayStr());
}

/** Days: once scrolling has come to rest, the rightmost day in view is the one selected. */
function selectRightmost(el, box, key) {
  if (key === StepsView.day) return;
  StepsView.day = key;
  selectBar(box, key);
  showStepsDay(el, key);
}

/** In days, a tapped day shows its hours; a week or month (also in Years) opens its days. */
function tapStepsBar(el, items, key) {
  const today = todayStr();
  if (StepsView.range === "days") {
    StepsView.day = key;
    showStepsDay(el, key);
    return;
  }
  const dates = items.find((x) => x.key === key).dates;
  setStepsView("month");
  StepsView.day = dates[dates.length - 1] > today ? today : dates[dates.length - 1];
  renderSteps(el);
  window.scrollTo(0, 0);
}

/** A date picked in the calendar: scroll to its bar and select it (in days, show its hours too). */
function jumpSteps(el, box, date) {
  if (!date) return;
  StepsView.day = date;
  const key = rangeKey(StepsView.range, date);
  selectBar(box, key);
  if (StepsView.range === "days") showStepsDay(el, date);
  scrollBarsTo(box, stepsScrollKey(StepsView.range, date), true);
}

/** The bar to bring into view at the right edge: in Years the December of the year, so the whole year shows. */
function stepsScrollKey(range, date) {
  return range === "years" ? `${date.slice(0, 4)}-12-01` : rangeKey(range, date);
}

registerPage("pSteps", renderSteps);
