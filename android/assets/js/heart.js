// Heart rate: all your days in one row to scroll through (heart-chart.js, heart-strip.js); Week, Month
// and Year set how much fits on the screen. On top the daily average of what is in view, ‹ › to scroll
// a screen, and tiles for it under it. Tap a day for its heart rate per hour (heart-day.js); in Year,
// a month opens that month.
"use strict";

const HeartView = { view: "week", anchor: null, day: null, line: "avg" }; // anchor: a date in the period shown
const HEART_VIEWS = ["week", "month", "year"];

function renderHeart(el, opts) {
  if (el.classList.contains("swbody")) el = el.parentElement; // a page kept from a swipe: draw the whole page
  const today = todayStr();
  if (opts && opts.entered) { HeartView.view = "week"; HeartView.anchor = HeartView.day = today; }
  if (!HeartView.anchor || HeartView.anchor > today) HeartView.anchor = today;
  if (!HeartView.day || HeartView.day > today) HeartView.day = today;
  if (!heartDays().length) {
    el.innerHTML = tabBar("Heart rate") + `<div class="card"><div class="empty">No heart rate yet. Wear your watch and sync; it shows up here.</div></div>`;
    return;
  }
  const items = heartSlotValues(heartStripSlots(HeartView.view, today), today), days = HeartView.view !== "year";
  el.innerHTML = tabBar("Heart rate") + rangeChips(HeartView.view, HEART_VIEWS) + `<div class="hhead" id="heartHead"><div id="heartHeadIn"></div>${heartLineChips()}</div>` +
    `<div class="hchartbox grow" id="heartChart" role="img" aria-label="Heart rate per day: lowest to highest, with the average">${heartStripBox()}</div>` + heartLegend() +
    `<div id="heartDay">${days ? heartDayCard(HeartView.day, today) : ""}</div>` + `<div class="card sumcard" id="heartSum"></div>` +
    datePicker("heartPick", firstHeartDay(today), today, HeartView.anchor);
  bindHeartControls(el, today);
  bindHeartStrip(el, items, today);
}

/** The daily average (or resting) of the days in view, and ‹ dates › to scroll a screen. */
function heartHeader(from, to, dates, today, atEnd) {
  const st = heartStats(dates.map(heartOn)), rest = HeartView.line === "rest";
  const big = rest ? Math.round(st.resting) : Math.round(st.average);
  const title = HeartView.view === "year" ? monthSpan(from, to) : daySpan(from, to);
  return `<div class="hnav"><button class="round" data-step="-1" aria-label="Earlier">${icon("back")}</button>
      <button class="daterange" data-pick aria-label="Pick a date">${esc(title)}</button>
      <button class="round" data-step="1" aria-label="Later"${atEnd ? " disabled" : ""}>${icon("next")}</button></div>
    <div class="avgtag">${rest ? "Resting awake" : "Daily average"}</div>
    <div class="sumbig"><span class="num">${big || "–"}</span> bpm</div>
    <div class="mute small">${rest ? `Asleep <b class="num">${Math.round(st.restingAsleep) || "–"}</b> bpm` : `Awake <b class="num">${st.lowest ? `${st.lowest.bpm}–${st.highest.bpm}` : "–"}</b> bpm · the time asleep left out`}</div>`;
}

/** Dates with heart rate, oldest first. */
function heartDays() { return Object.keys(Store.data.heart || {}).sort(); }

function firstHeartDay(today) {
  const d = heartDays()[0];
  return d && d > addDays(today, -400) ? d : addDays(today, -400);
}

/** The latest resting heart rate of the last 7 days, {date, bpm}, or null: a day has none until you sat still for a while. */
function latestResting(today) {
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, -i), bpm = restingOf(heartOn(date));
    if (bpm > 0) return { date, bpm };
  }
  return null;
}

function heartOn(date) { return Store.data.heart[date] || { date }; }

/** Average / Resting, beside the big number they switch; outside the part redrawn while scrolling, so they stay put. */
function heartLineChips() {
  return pillChips(HeartView.line, [["avg", "Average"], ["rest", "Resting"]], "line").replace('class="chips pills"', 'class="chips small pills hlinechips"');
}

function heartLegend() {
  return `<div class="hlegend"><span class="glegend" id="heartKey" style="margin:0">${heartKey()}</span></div>`;
}

function heartKey() {
  const key = HeartView.line === "rest" ? `<span class="hlsw"></span>Resting awake<span class="hlsw night"></span>Asleep` : `<span class="hlsw"></span>Average`;
  return `<span class="rangesw mutesw"></span>Awake range${key}`;
}

/** Switches the line in place: the highlight slides over, the chart and header are redrawn, nothing else moves. */
function setHeartLine(el, line, today) {
  if (HeartView.line === line) return;
  HeartView.line = line;
  const c = el.querySelector("[data-line]").closest(".chips");
  c.style.setProperty("--i", line === "rest" ? 1 : 0);
  for (const b of c.querySelectorAll("[data-line]")) b.classList.toggle("on", b.dataset.line === line);
  $("#heartKey", el).innerHTML = heartKey();
  const box = $("#heartChart", el), st = box._strip;
  box.classList.remove("grow");
  st.scale = null; st.a = -1; // redraw with the new line and its scale
  heartStripMoved(el, today);
  refreshPeeks(el);
}

/** The tiles for the period shown. */
function heartSummary(dates, range) {
  const st = heartStats(dates.map(heartOn)), rest = Math.round(st.resting), avg = Math.round(st.average);
  const tile = (label, x, cls) => statTile(label, x ? x.bpm : "–", "bpm", x ? esc(fmtDay(x.date)) : "", cls);
  const measured = dates.length ? Math.round((st.days / dates.length) * 100) : 0;
  const table = periodHeading(range, dates[0], dates[dates.length - 1]).replace("in view", "") +
    statGrid([statTile("Resting", rest || "–", "bpm", "awake: calmest 30 min a day"),
      statTile("Resting asleep", Math.round(st.restingAsleep) || "–", "bpm", "calmest 30 min a night", "", { ic: "moon", tint: "sleep" })]) +
    statGrid([statTile("Average", avg || "–", "bpm", "while awake"), statTile("Asleep", Math.round(st.asleep) || "–", "bpm", "average a night", "", { ic: "moon", tint: "sleep" })]) +
    statGrid([tile("Lowest", st.lowest, "down"), tile("Highest", st.highest, "up")]) +
    `<div class="small mute" style="margin:2px 2px 8px">Lowest and highest while awake: the time you were asleep is left out.</div>` +

    `<div class="gstrip"><div class="gstrip-h"><span class="k">Days measured</span><b class="num">${st.days}<span class="mute"> of ${dates.length} days</span></b></div>
      <div class="gbar"><i style="width:${measured}%"></i></div></div>`;
  return table;
}

function bindHeartControls(el, today) {
  for (const b of el.querySelectorAll("[data-range]")) {
    b.addEventListener("click", () => { const from = pillAt(el); setHeartView(el, b.dataset.range); slidePill(el, from); });
  }
  swipeRanges(el, HEART_VIEWS, () => HeartView.view, (v) => setHeartView(el, v),
    (v, box) => { box._key = heartPeekKey(); renderOff(HeartView, () => { HeartView.view = v; HeartView.anchor = HeartView.day; }, renderHeart, box); },
    (v, box) => { // the page drawn ahead is kept when nothing changed since
      if (box._key !== heartPeekKey()) return false;
      HeartView.view = v; HeartView.anchor = HeartView.day;
      return true;
    });
  for (const b of el.querySelectorAll("[data-line]")) b.addEventListener("click", () => setHeartLine(el, b.dataset.line, today));
  $("#heartHead", el).addEventListener("click", (e) => {
    const s = e.target.closest("[data-step]");
    if (s) scrollHeartStrip(el, Number(s.dataset.step));
    else if (e.target.closest("[data-pick]")) openPicker($("#heartPick", el));
  });
  $("#heartChart", el).addEventListener("click", (e) => { const t = e.target.closest("[data-key]"); if (t) tapHeartSlot(el, t.dataset.key, today); });
  $("#heartDay", el).addEventListener("click", (e) => { const t = e.target.closest("[data-hour]"); if (t) showHourRead($("#heartDay", el), HeartView.day, Number(t.dataset.hour)); });
  $("#heartPick", el).addEventListener("change", (e) => { if (e.target.value) { HeartView.anchor = HeartView.day = e.target.value; renderHeart(el); } });
}

/** What a page drawn ahead depends on, besides the range. */
function heartPeekKey() { return [HeartView.day, HeartView.line, todayStr(), Store.data.heartV || 0, Object.keys(Store.data.heart || {}).length].join("|"); }

function setHeartView(el, view) { HeartView.view = view; HeartView.anchor = HeartView.day; renderHeart(el); }

/** A day shows its hours; a month (in Year) opens that month, ending on its last day. */
function tapHeartSlot(el, key, today) {
  if (HeartView.view === "year") {
    const first = key + "-01";
    if (first > today) return;
    const d = dateObj(first), last = addDays(first, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - 1);
    const from = pillAt(el);
    HeartView.view = "month";
    HeartView.anchor = HeartView.day = last > today ? today : last;
    renderHeart(el);
    slidePill(el, from);
    return;
  }
  if (key > today) return;
  HeartView.day = key;
  for (const r of el.querySelectorAll("#heartChart .on")) r.classList.remove("on");
  for (const r of el.querySelectorAll(`#heartChart [data-k="${key}"]`)) r.classList.add("on");
  $("#heartDay", el).innerHTML = heartDayCard(key, today);
  refreshPeeks(el);
}

registerPage("pHeart", renderHeart);
