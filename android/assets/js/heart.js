// Heart rate: per day, week or month a bar from the lowest to the highest heart rate on a fixed
// 0-200 scale, with a dot at the resting or average heart rate (your choice), in a row you scroll
// through. The number on top follows the bars in view; tap its dates to pick a date. In days, tap a day for its heart rate through the day (heart-day.js); in weeks and
// months, a bar opens its days.
"use strict";

const HeartView = { range: "days", day: null, metric: "rest", zoom: {} }; // zoom: range -> level (ZOOM_LEVELS)

/** What the dot on each bar shows. */
const HEART_METRICS = {
  rest: { chip: "Resting", name: "resting heart rate" },
  avg: { chip: "Average", name: "average heart rate" },
};

function renderHeart(el, opts) {
  const today = todayStr();
  if (opts && opts.entered) { HeartView.range = "days"; HeartView.day = today; }
  if (!HeartView.day || HeartView.day > today) HeartView.day = today;
  if (!HEART_METRICS[HeartView.metric]) HeartView.metric = "rest";
  if (!heartDays().length) {
    el.innerHTML = tabBar("Heart rate") + `<div class="card"><div class="empty">No heart rate yet. Wear your watch and sync; it shows up here.</div></div>`;
    return;
  }
  const items = heartItems(HeartView.range, today);
  el.innerHTML = tabBar("Heart rate") + rangeChips(HeartView.range) + metricChips() + `<div class="shead" id="heartHead"></div>` +
    `<div class="chartcap">${heartCaption(HeartView.range)}</div>` + heartBars(items) +
    `<div id="heartDay">${HeartView.range === "days" ? heartDayCard(HeartView.day, today) : ""}</div>` + `<div class="card sumcard" id="heartSum"></div>` +
    datePicker("heartPick", firstHeartDay(today), today, HeartView.day);
  bindHeartControls(el, items, today);
}

/** Dates with heart rate, oldest first. */
function heartDays() { return Object.keys(Store.data.heart || {}).sort(); }

function firstHeartDay(today) {
  const d = heartDays()[0];
  return d && d > addDays(today, -400) ? d : addDays(today, -400);
}

function heartOn(date) { return Store.data.heart[date] || { date }; }

function metricChips() {
  const b = (m) => `<button data-metric="${m}" class="${HeartView.metric === m ? "on" : ""}">${HEART_METRICS[m].chip}</button>`;
  return `<div class="chips small">${Object.keys(HEART_METRICS).map(b).join("")}</div>`;
}

/** Bars from the lowest to the highest heart rate of a day, week or month, the dot at the chosen one. */
function heartItems(range, today) {
  const m = HeartView.metric, name = HEART_METRICS[m].name;
  return rangeBuckets(range, firstHeartDay(today), today).map((x) => {
    const days = x.dates.map(heartOn), lo = heartMetric(days, "min"), hi = heartMetric(days, "max"), mark = Math.round(heartMetric(days, m));
    const aria = hi ? `${x.name}: ${lo}–${hi} bpm, ${name} ${mark || "–"}` : `${x.name}: not measured`;
    return { ...x, value: hi, from: lo, mark, aria };
  });
}

function heartBars(items) {
  const days = HeartView.range === "days";
  return scrollBars("heartBars", items, { height: 150, floor: heartFloor(), fixedMax: 200, avg: true, tickFmt: String, width: days ? 42 : 30, gap: days ? 8 : 12, perView: zoomPer(HeartView.range, HeartView.zoom[HeartView.range]), selected: days ? HeartView.day : null }) +
    `<div class="glegend"><b class="rangesw"></b>Lowest to highest<b class="mksw"></b>${HEART_METRICS[HeartView.metric].chip}<i class="dot"></i>Average in view</div>`;
}

/** The scale starts at your lowest reading ever, rounded down to 10 (say 40 bpm), and runs to 200. */
function heartFloor() {
  const lows = heartDays().map((d) => Store.data.heart[d].min).filter((v) => v > 0);
  return lows.length ? Math.max(0, Math.floor((Math.min(...lows) - 2) / 10) * 10) : 40;
}

/** What the bars show, above the chart. */
function heartCaption(range) {
  const per = { days: "day", weeks: "week", months: "month" }[range];
  return `Heart rate per ${per}, bpm · dot: ${HEART_METRICS[HeartView.metric].name}${range === "days" ? "" : " (average)"}`;
}

/** For the bars in view: the header above the chart and the details card under it. */
function heartSummary(visible, today) {
  const dates = visible.flatMap((x) => x.dates).filter((d) => d <= today);
  const st = heartStats(dates.map(heartOn)), big = Math.round(heartMetric(dates.map(heartOn), HeartView.metric));
  const fromApp = dates.some((d) => Store.data.heart[d] && Store.data.heart[d].rest);
  const day = (x) => x ? `<span class="num">${x.bpm}</span> bpm · ${esc(fmtDay(x.date))}` : "–";
  const head = `<button class="daterange" data-pick aria-label="Pick a date">${esc(rangeTitle(HeartView.range, dates[0], dates[dates.length - 1]))}${icon("next")}</button>
    <div><span class="avgtag">${HEART_METRICS[HeartView.metric].chip}</span></div>
    <div class="sumbig"><span class="num">${big || "–"}</span> bpm</div>`;
  const table = `${periodHeading(HeartView.range, dates[0], dates[dates.length - 1])}<table class="t sum" style="margin-top:0">
      <tr><td>Resting heart rate</td><td>${fromApp ? "from Samsung Health" : "calmest 30 min of each day"}</td></tr>
      <tr><td>Average heart rate</td><td><span class="num">${st.average ? Math.round(st.average) : "–"}</span> bpm</td></tr>
      <tr><td>Lowest</td><td>${day(st.lowest)}</td></tr>
      <tr><td>Highest</td><td>${day(st.highest)}</td></tr>
      <tr><td>Days measured</td><td class="num">${st.days}/${dates.length}</td></tr>
    </table>`;
  const vals = visible.map((x) => x.mark).filter((v) => v > 0);
  const line = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  return { st, head, table, line };
}

function bindHeartControls(el, items, today) {
  for (const b of el.querySelectorAll("[data-range]")) {
    b.addEventListener("click", () => { HeartView.range = b.dataset.range; renderHeart(el); window.scrollTo(0, 0); });
  }
  for (const b of el.querySelectorAll("[data-metric]")) {
    b.addEventListener("click", () => { HeartView.metric = b.dataset.metric; renderHeart(el); });
  }
  const box = $("#heartBars", el);
  bindScrollBars(box, rangeKey(HeartView.range, HeartView.day), (key) => tapHeartBar(el, items, key));
  let newest = items[items.length - 1];
  onPinch(box, (steps) => zoomHeart(el, newest, steps, today));
  watchBarsInView(box, (a, b) => {
    newest = items[b];
    const s = heartSummary(items.slice(a, b + 1), today);
    $("#heartHead", el).innerHTML = s.head;
    $("#heartSum", el).innerHTML = s.table;
    setAvgLine(box, s.line);
  });
  $("#heartHead", el).addEventListener("click", (e) => { if (e.target.closest("[data-pick]")) openPicker($("#heartPick", el)); });
  $("#heartPick", el).addEventListener("change", (e) => jumpHeart(el, box, e.target.value));
}

/** Pinched: more or fewer bars on screen, keeping the newest bar in view on the right. */
function zoomHeart(el, newest, steps, today) {
  const r = HeartView.range, level = clampZoom(r, (HeartView.zoom[r] || 0) + steps);
  if (level === clampZoom(r, HeartView.zoom[r])) return;
  HeartView.zoom[r] = level;
  const last = newest.dates[newest.dates.length - 1];
  HeartView.day = last > today ? today : last;
  renderHeart(el);
}

/** In days, a tapped day shows its heart rate through the day; a week or month opens its days. */
function tapHeartBar(el, items, key) {
  const today = todayStr();
  if (HeartView.range === "days") {
    HeartView.day = key;
    $("#heartDay", el).innerHTML = heartDayCard(key, today);
    return;
  }
  const dates = items.find((x) => x.key === key).dates;
  HeartView.range = "days";
  HeartView.day = dates[dates.length - 1] > today ? today : dates[dates.length - 1];
  renderHeart(el);
  window.scrollTo(0, 0);
}

function jumpHeart(el, box, date) {
  if (!date) return;
  HeartView.day = date;
  const key = rangeKey(HeartView.range, date);
  selectBar(box, key);
  if (HeartView.range === "days") $("#heartDay", el).innerHTML = heartDayCard(date, todayStr());
  scrollBarsTo(box, key, true);
}

registerPage("pHeart", renderHeart);
