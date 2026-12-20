// Heart rate: per day, week or month a pill from the lowest to the highest heart rate (Range), or a
// bar of the resting heart rate (Resting), on a scale from 0 to just above the highest bar in view,
// in a row you scroll through. The range on top follows the bars
// in view; tap its dates to pick a date. In days, tap a day for its heart rate per hour
// (heart-day.js); in weeks and months, a bar opens its days.
"use strict";

const HeartView = { range: "days", day: null, chart: "range", zoom: {} }; // chart: "range" or "rest" // zoom: range -> level (ZOOM_LEVELS)

function renderHeart(el, opts) {
  const today = todayStr();
  if (opts && opts.entered) { HeartView.range = "days"; HeartView.day = today; }
  if (!HeartView.day || HeartView.day > today) HeartView.day = today;
  if (!heartDays().length) {
    el.innerHTML = tabBar("Heart rate") + `<div class="card"><div class="empty">No heart rate yet. Wear your watch and sync; it shows up here.</div></div>`;
    return;
  }
  const items = heartItems(HeartView.range, today);
  el.innerHTML = tabBar("Heart rate") + rangeChips(HeartView.range) + chartChips() + `<div class="shead" id="heartHead"></div>` +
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

function chartChips() {
  const b = (c, label) => `<button data-chart="${c}" class="${HeartView.chart === c ? "on" : ""}">${label}</button>`;
  return `<div class="chips small">${b("range", "Range")}${b("rest", "Resting")}</div>`;
}

/** Range: bars from the lowest to the highest heart rate. Resting: the resting heart rate (a week or month: its average). */
function heartItems(range, today) {
  const rest = HeartView.chart === "rest";
  return rangeBuckets(range, firstHeartDay(today), today).map((x) => {
    const days = x.dates.map(heartOn);
    if (rest) {
      const v = Math.round(heartMetric(days, "rest"));
      return { ...x, value: v, aria: `${x.name}: resting ${v ? v + " bpm" : "not measured"}` };
    }
    const lo = heartMetric(days, "min"), hi = heartMetric(days, "max");
    return { ...x, value: hi, from: lo, aria: hi ? `${x.name}: ${lo}–${hi} bpm` : `${x.name}: not measured` };
  });
}

function heartBars(items) {
  const days = HeartView.range === "days";
  return scrollBars("heartBars", items, { height: 150, tickFmt: String, line: HeartView.chart === "rest", width: days ? 42 : 30, gap: days ? 8 : 12, perView: zoomPer(HeartView.range, HeartView.zoom[HeartView.range]), selected: days ? HeartView.day : null }) +
    "";
}

/** What the bars show, above the chart. */
function heartCaption(range) {
  const per = { days: "day", weeks: "week", months: "month" }[range];
  if (HeartView.chart === "rest") return range === "days" ? "Resting heart rate per day, bpm" : `Average resting heart rate per ${per}, bpm`;
  return `Lowest to highest heart rate per ${per}, bpm`;
}

/** For the bars in view: the header above the chart and the details card under it. */
function heartSummary(visible, today) {
  const dates = visible.flatMap((x) => x.dates).filter((d) => d <= today);
  const st = heartStats(dates.map(heartOn)), rest = Math.round(st.resting), avg = Math.round(st.average);
  const fromApp = dates.some((d) => Store.data.heart[d] && Store.data.heart[d].rest);
  const day = (x) => x ? `<span class="num">${x.bpm}</span> bpm · ${esc(fmtDay(x.date))}` : "–";
  const head = `<button class="daterange" data-pick aria-label="Pick a date">${esc(rangeTitle(HeartView.range, dates[0], dates[dates.length - 1]))}${icon("next")}</button>
    ${HeartView.chart === "rest" ? `<div><span class="avgtag">Resting</span></div>
    <div class="sumbig"><span class="num">${rest || "–"}</span> bpm</div>` : `<div><span class="avgtag">Range</span></div>
    <div class="sumbig"><span class="num">${st.lowest ? `${st.lowest.bpm}–${st.highest.bpm}` : "–"}</span> bpm</div>
    <div class="mute small">Resting <b class="num">${rest || "–"}</b> · Average <b class="num">${avg || "–"}</b> bpm</div>`}`;
  const table = `${periodHeading(HeartView.range, dates[0], dates[dates.length - 1])}<table class="t sum" style="margin-top:0">
      <tr><td>Resting heart rate</td><td>${fromApp ? "from Samsung Health" : "calmest 30 min of each day"}</td></tr>
      <tr><td>Average heart rate</td><td><span class="num">${st.average ? Math.round(st.average) : "–"}</span> bpm</td></tr>
      <tr><td>Lowest</td><td>${day(st.lowest)}</td></tr>
      <tr><td>Highest</td><td>${day(st.highest)}</td></tr>
      <tr><td>Days measured</td><td class="num">${st.days}/${dates.length}</td></tr>
    </table>`;
  return { st, head, table };
}

function bindHeartControls(el, items, today) {
  for (const b of el.querySelectorAll("[data-range]")) {
    b.addEventListener("click", () => { HeartView.range = b.dataset.range; renderHeart(el); window.scrollTo(0, 0); });
  }
  for (const b of el.querySelectorAll("[data-chart]")) {
    b.addEventListener("click", () => { HeartView.chart = b.dataset.chart; renderHeart(el); });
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
