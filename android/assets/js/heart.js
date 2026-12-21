// Heart rate: per day, week or month a box from the lowest to the highest heart rate, with the
// resting heart rate as a dash across each box, on one scale from 0 to just above the highest box
// in view, in a row you scroll through. The range on top follows the bars
// in view; tap its dates to pick a date. In days, tap a day for its heart rate per hour
// (heart-day.js); in weeks and months, a bar opens its days.
"use strict";

const HeartView = { view: "week", range: "days", day: null, zoom: {} }; // zoom: range -> level (ZOOM_LEVELS)
const HEART_VIEWS = ["week", "month", "year"];

/** Show a view: Week and Month are days (7 or 30 on screen), Year twelve months. */
function setHeartView(view) {
  const v = viewRange(view, "months");
  HeartView.view = view; HeartView.range = v.range;
  if (v.range === "days") HeartView.zoom.days = v.zoom;
}

function renderHeart(el, opts) {
  const today = todayStr();
  if (opts && opts.entered) { setHeartView("week"); HeartView.day = today; }
  if (!HeartView.day || HeartView.day > today) HeartView.day = today;
  if (!heartDays().length) {
    el.innerHTML = tabBar("Heart rate") + `<div class="card"><div class="empty">No heart rate yet. Wear your watch and sync; it shows up here.</div></div>`;
    return;
  }
  const items = heartItems(HeartView.range, today);
  el.innerHTML = tabBar("Heart rate") + rangeChips(HeartView.view, HEART_VIEWS) + `<div class="shead" id="heartHead"></div>` +
    `<div class="chartcap">${heartCaption(HeartView.range)}</div>` + heartBars(items) + heartLegend() +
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

function heartLegend() {
  return `<div class="glegend"><span class="rangesw mutesw boxsw"></span>Lowest to highest<span class="dashsw"></span>Resting</div>`;
}

/** A pill from the lowest to the highest heart rate, and the resting heart rate (a week or month: its average) on it. */
function heartItems(range, today) {
  return rangeBuckets(range, firstHeartDay(today), today).map((x) => {
    const days = x.dates.map(heartOn);
    const lo = heartMetric(days, "min"), hi = heartMetric(days, "max"), rest = Math.round(heartMetric(days, "rest"));
    return { ...x, value: hi, from: lo, mark: rest, aria: hi ? `${x.name}: ${lo}–${hi} bpm, resting ${rest || "–"}` : `${x.name}: not measured` };
  });
}

function heartBars(items) {
  const days = HeartView.range === "days";
  return scrollBars("heartBars", items, { height: 150, tickFmt: String, boxes: true, zero: true, width: days ? 42 : 30, gap: days ? 8 : 12, perView: zoomPer(HeartView.range, HeartView.zoom[HeartView.range]), selected: days ? HeartView.day : null }) +
    "";
}

/** What the bars show, above the chart. */
function heartCaption(range) {
  const per = { days: "day", weeks: "week", months: "month" }[range];
  return `Lowest to highest heart rate per ${per}, and resting, bpm`;
}

/** For the bars in view: the header above the chart and the details card under it. */
function heartSummary(visible, today) {
  const dates = visible.flatMap((x) => x.dates).filter((d) => d <= today);
  const st = heartStats(dates.map(heartOn)), rest = Math.round(st.resting), avg = Math.round(st.average);
  const fromApp = dates.some((d) => Store.data.heart[d] && Store.data.heart[d].rest);
  const head = `<button class="daterange" data-pick aria-label="Pick a date">${esc(rangeTitle(HeartView.range, dates[0], dates[dates.length - 1]))}${icon("next")}</button>
    <div><span class="avgtag">Resting</span></div>
    <div class="sumbig"><span class="num">${rest || "–"}</span> bpm</div>
    <div class="mute small">Range <b class="num">${st.lowest ? `${st.lowest.bpm}–${st.highest.bpm}` : "–"}</b> · Average <b class="num">${avg || "–"}</b> bpm</div>`;
  const tile = (label, x, cls) => statTile(label, x ? x.bpm : "–", "bpm", x ? esc(fmtDay(x.date)) : "", cls);
  const measured = dates.length ? Math.round((st.days / dates.length) * 100) : 0;
  const table = periodHeading(HeartView.range, dates[0], dates[dates.length - 1]) +
    statGrid([statTile("Resting", rest || "–", "bpm", fromApp ? "from Samsung Health" : "calmest 30 min a day"),
      statTile("Average", avg || "–", "bpm", "all readings")]) +
    statGrid([tile("Lowest", st.lowest, "down"), tile("Highest", st.highest, "up")]) +
    `<div class="gstrip"><div class="gstrip-h"><span class="k">Days measured</span><b class="num">${st.days}<span class="mute"> of ${dates.length} days</span></b></div>
      <div class="gbar"><i style="width:${measured}%"></i></div></div>`;
  return { st, head, table };
}

function bindHeartControls(el, items, today) {
  for (const b of el.querySelectorAll("[data-range]")) {
    b.addEventListener("click", () => { setHeartView(b.dataset.range); renderHeart(el); window.scrollTo(0, 0); });
  }
  swipeRanges(el, HEART_VIEWS, () => HeartView.view, (v, dir) => {
    setHeartView(v);
    renderHeart(el);
    slideIn(el, dir);
  });
  const box = $("#heartBars", el);
  bindScrollBars(box, rangeKey(HeartView.range, HeartView.day), (key) => tapHeartBar(el, items, key));
  let newest = items[items.length - 1];
  onPinch(box, (steps) => zoomHeart(el, newest, steps, today));
  watchBarsInView(box, (a, b) => {
    newest = items[b];
    const s = heartSummary(items.slice(a, b + 1), today);
    $("#heartHead", el).innerHTML = s.head;
    $("#heartSum", el).innerHTML = s.table;
  });
  onBarsRest(box, (i) => {
    const key = items[i].key;
    if (HeartView.range !== "days" || key === HeartView.day || key > today) return;
    HeartView.day = key;
    selectBar(box, key);
    $("#heartDay", el).innerHTML = heartDayCard(key, today);
  });
  $("#heartHead", el).addEventListener("click", (e) => { if (e.target.closest("[data-pick]")) openPicker($("#heartPick", el)); });
  $("#heartPick", el).addEventListener("change", (e) => jumpHeart(el, box, e.target.value));
}

/** Pinched: more or fewer bars on screen, keeping the newest bar in view on the right. */
function zoomHeart(el, newest, steps, today) {
  const r = HeartView.range, level = clampZoom(r, (HeartView.zoom[r] || 0) + steps);
  if (level === clampZoom(r, HeartView.zoom[r])) return;
  HeartView.zoom[r] = level;
  if (r === "days") HeartView.view = dayViewOf(level);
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
  setHeartView("month");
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
