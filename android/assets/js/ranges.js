// Days, weeks, months and years as rows of bars: which dates each bar holds, its labels, and the titles
// for the dates in view. Shared by the Steps and Heart rate screens.
"use strict";

/** The bar that holds `date`: the day, the Monday of its week, or the 1st of its month. */
function rangeKey(range, date) {
  if (range === "weeks") return weekStart(date);
  if (range === "months") return date.slice(0, 8) + "01";
  if (range === "years") return date.slice(0, 8) + "01"; // Years on Steps shows months, a year per screen
  return date;
}

/** One bucket per bar from `first` to today, oldest first: {key, dates, label, sub, name, now}. */
function rangeBuckets(range, first, today) {
  if (range === "weeks") return weekBuckets(first, today);
  if (range === "months") return monthBuckets(first, today);
  if (range === "years") return yearBuckets(first, today);
  const n = Math.round((dateObj(today) - dateObj(first)) / DAY_MS) + 1;
  return dateRange(today, Math.max(7, n)).map((d) => {
    const o = dateObj(d);
    return { key: d, dates: [d], label: o.getDate() === 1 ? `1 ${MONTHS[o.getMonth()]}` : String(o.getDate()),
      name: fmtDayLong(d), now: d === today };
  });
}

function weekBuckets(first, today) {
  const out = [];
  for (let start = weekStart(first); start <= today; start = addDays(start, 7)) {
    const o = dateObj(start), dates = dateRange(addDays(start, 6), 7);
    out.push({ key: start, dates, label: String(o.getDate()), sub: o.getDate() <= 7 ? MONTHS[o.getMonth()] : "",
      name: `Week of ${fmtDayLong(start)}`, now: dates.includes(today) });
  }
  return out;
}

function monthBuckets(first, today) {
  const out = [], f = dateObj(first), t = dateObj(today);
  for (let m = new Date(f.getFullYear(), f.getMonth(), 1); m <= t; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const key = localDate(m.getTime()), n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    out.push({ key, dates: dateRange(addDays(key, n - 1), n), label: MONTHS[m.getMonth()],
      sub: m.getMonth() === 0 || !out.length ? String(m.getFullYear()) : "", name: `${MONTHS_LONG[m.getMonth()]} ${m.getFullYear()}`,
      now: key === rangeKey("months", today) });
  }
  return out;
}

/**
 * Steps' Years: every month from January of the first year to December of this one, so each screen of
 * 12 is one calendar year. A month only holds days from `first` to today (none yet: still to come).
 */
function yearMonthBuckets(first, today) {
  const end = `${today.slice(0, 4)}-12-31`;
  return monthBuckets(`${first.slice(0, 4)}-01-01`, end).map((x) => ({
    ...x, dates: x.dates.filter((d) => d >= first && d <= today), now: x.key === rangeKey("months", today),
    sub: x.key.slice(5, 7) === "01" ? x.key.slice(0, 4) : "",
  }));
}

/** One bar per year; the first year holds only the days from `first` on, so an average is not pulled down by days before your data. */
function yearBuckets(first, today) {
  const out = [];
  for (let y = Number(first.slice(0, 4)); y <= Number(today.slice(0, 4)); y++) {
    const from = out.length ? `${y}-01-01` : first, to = `${y}-12-31`;
    const n = Math.round((dateObj(to) - dateObj(from)) / DAY_MS) + 1;
    out.push({ key: `${y}-01-01`, dates: dateRange(to, n), label: String(y), name: String(y), now: y === Number(today.slice(0, 4)) });
  }
  return out;
}

/** Title for the dates in view: days and weeks as "14–20 Dec", months as "Jan – Dec 2026". */
function rangeTitle(range, a, b) {
  if (range === "years") return a.slice(0, 4) === b.slice(0, 4) ? a.slice(0, 4) : `${a.slice(0, 4)} – ${b.slice(0, 4)}`;
  return range === "months" ? monthSpan(a, b) : daySpan(a, b);
}

/** "14–20 Dec", "26 Oct – 20 Dec" or "28 Dec 2025 – 3 Jan 2026". */
function daySpan(a, b) {
  const x = dateObj(a), y = dateObj(b);
  if (a === b) return `${y.getDate()} ${MONTHS[y.getMonth()]} ${y.getFullYear()}`;
  if (x.getFullYear() !== y.getFullYear()) return `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()} – ${y.getDate()} ${MONTHS[y.getMonth()]} ${y.getFullYear()}`;
  if (x.getMonth() !== y.getMonth()) return `${x.getDate()} ${MONTHS[x.getMonth()]} – ${y.getDate()} ${MONTHS[y.getMonth()]}`;
  return `${x.getDate()}–${y.getDate()} ${MONTHS[y.getMonth()]}`;
}

/** "Jan – Dec 2026", "Oct 2025 – Mar 2026" or "December 2026". */
function monthSpan(a, b) {
  const x = dateObj(a), y = dateObj(b);
  if (x.getFullYear() !== y.getFullYear()) return `${MONTHS[x.getMonth()]} ${x.getFullYear()} – ${MONTHS[y.getMonth()]} ${y.getFullYear()}`;
  if (x.getMonth() === y.getMonth()) return `${MONTHS_LONG[y.getMonth()]} ${y.getFullYear()}`;
  return `${MONTHS[x.getMonth()]} – ${MONTHS[y.getMonth()]} ${y.getFullYear()}`;
}

/** Bars on screen per zoom level (pinch on a chart), from close up to far out. */
const ZOOM_LEVELS = { days: [7, 14, 30, 60, 90], weeks: [8, 16, 26, 52], months: [12, 24], years: [12] };

function zoomPer(range, level) { return ZOOM_LEVELS[range][clampZoom(range, level)]; }
function clampZoom(range, level) { return Math.max(0, Math.min(ZOOM_LEVELS[range].length - 1, level || 0)); }

/** Heading of the summary card under a chart: which period its numbers cover. */
function periodHeading(range, a, b) {
  const n = Math.round((dateObj(b) - dateObj(a)) / DAY_MS) + 1;
  const kind = range === "days" ? (n <= 7 ? "Week" : n <= 31 ? "Month" : "Days") : { weeks: "Weeks", months: "Year", years: "Year" }[range];
  return `<div class="head"><h2>${kind} · ${esc(rangeTitle(range, a, b))}</h2><span class="small mute">in view</span></div>`;
}

/** A hidden date field whose calendar opens with openPicker. */
function datePicker(id, min, max, value) {
  return `<input type="date" id="${id}" class="picker" min="${min}" max="${max}" value="${value}" aria-label="Pick a date" tabindex="-1">`;
}

function openPicker(input) {
  try { input.showPicker(); } catch (e) { input.focus(); input.click(); }
}

/**
 * The buttons say how much time a screen shows (Week, Month, Year, Lifetime), not what a bar is.
 * Each view is a range of bars and how many fit on screen: Week and Month are both days (7 or 30
 * on screen, ZOOM_LEVELS.days), Year is 12 months.
 */
const VIEW_LABELS = { week: "Week", month: "Month", year: "Year", lifetime: "Lifetime" };
const DAY_VIEWS = { week: 0, month: 2 }; // zoom level of the days range

/** {range, zoom} for a view; `yearRange` is the range a Year is made of on that screen. */
function viewRange(view, yearRange) {
  if (view in DAY_VIEWS) return { range: "days", zoom: DAY_VIEWS[view] };
  return { range: view === "year" ? yearRange : view, zoom: 0 };
}

/** After a pinch on days: the view that number of days on screen is closest to. */
function dayViewOf(level) { return level >= DAY_VIEWS.month ? "month" : "week"; }

/** The view buttons; `on` is the view shown. */
function rangeChips(on, views) {
  return pillChips(on, views.map((v) => [v, VIEW_LABELS[v]]));
}

/**
 * Chips with one highlight (the pill) that slides between them and follows a swipe. items: [[value, label]];
 * attr: the data attribute the buttons carry (data-range by default).
 */
function pillChips(on, items, attr = "range") {
  const i = items.findIndex(([r]) => r === on);
  const b = ([r, label]) => `<button data-${attr}="${r}" class="${on === r ? "on" : ""}">${label}</button>`;
  if (i < 0) return `<div class="chips">${items.map(b).join("")}</div>`;
  // The pill carries the labels again in the highlight color, shifted so they sit over the chips: as it slides,
  // the color moves with it, half on one label and half on the next.
  const copy = items.map(([, label]) => `<span>${label}</span>`).join("");
  return `<div class="chips pills" style="--n:${items.length};--i:${i}">${items.map(b).join("")}<span class="cpill" aria-hidden="true"><span class="cpill-in">${copy}</span></span></div>`;
}

/** Where the pill of the page's range chips stands now (a fraction while dragged), or null. */
function pillAt(el) {
  const c = el.querySelector(".chips.pills");
  return c ? parseFloat(c.style.getPropertyValue("--i")) : null;
}

/** After a redraw: the new pill starts where the old one was and slides to its chip. */
function slidePill(el, from) {
  const c = el.querySelector(".chips.pills");
  if (!c || from == null) return;
  const to = c.style.getPropertyValue("--i");
  c.classList.add("drag");
  c.style.setProperty("--i", from);
  void c.offsetWidth;
  c.classList.remove("drag");
  c.style.setProperty("--i", to);
}

/** Charts that use a sideways swipe themselves (scroll through time, read, pinch): no range swipe there. */
const OWN_SWIPE = ".sbars, #heartChart, .vplot, .tchart";

/** What moves with the finger: everything on a page (or a rendered copy) under its range chips. */
function swipeBody(el) {
  const c = el.querySelector(".chips.pills");
  const out = [];
  for (let n = c && c.nextElementSibling; n; n = n.nextElementSibling) if (!n.classList.contains("swpeek")) out.push(n);
  return out;
}

function moveBody(parts, x, ms = 0) {
  for (const p of parts) {
    p.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1)` : "none";
    p.style.transform = x ? `translateX(${x}px)` : "";
  }
}

/**
 * Draws the page for another range into `box`, without changing what is shown: the view's state is set
 * for the render and put back after.
 */
function renderOff(state, change, render, box) {
  const saved = JSON.parse(JSON.stringify(state));
  try { change(); render(box); } finally { for (const k of Object.keys(state)) delete state[k]; Object.assign(state, saved); }
}

/**
 * The next range's page beside the current one, under the chips: it comes along with the finger. Drawn in
 * place (off to the side), so its bars and dates are laid out as for real; its own title and chips are left out.
 */
function showPeek(el, peek, range, x) {
  const body = swipeBody(el);
  if (!body.length) return null;
  const layer = document.createElement("div");
  layer.className = "swpeek";
  el.style.position = "relative";
  el.appendChild(layer);
  moveBody([layer], x);
  peek(range, layer);
  const c = layer.querySelector(".chips");
  for (let n = c; n; ) { const p = n.previousElementSibling; n.remove(); n = p; }
  const first = layer.firstElementChild;
  if (first) layer.style.top = (body[0].getBoundingClientRect().top - first.getBoundingClientRect().top) + "px";
  return layer;
}

/**
 * Swipe sideways on the page to go to the next or previous range chip (Days, Weeks, Months, ...), as
 * with tabs: the page under the chips follows the finger with the next range's page beside it (drawn by
 * peek(range), a detached element), and the chips' highlight moves along. Let go past a quarter of the
 * screen, or with a flick, and it goes on; else it springs back. Not on charts with a swipe of their own.
 * Listens once per page; get() is the range now, go(range, dir) switches to it.
 */
function swipeRanges(el, ranges, get, go, peek) {
  if (el.dataset.rangeSwipe) return;
  el.dataset.rangeSwipe = "1";
  let x0 = null, y0 = 0, t0 = 0, side = false, i0 = 0, layer = null, layerDir = 0;
  const W = () => el.clientWidth || window.innerWidth;
  const dropPeek = () => { if (layer) layer.remove(); layer = null; layerDir = 0; };
  el.addEventListener("touchstart", (e) => {
    x0 = e.touches.length === 1 && !e.target.closest(OWN_SWIPE) ? e.touches[0].clientX : null;
    y0 = e.touches[0].clientY; t0 = e.timeStamp; side = false; i0 = ranges.indexOf(get());
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (x0 === null) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (!side) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { x0 = null; return; } // scrolling the page
      if (Math.abs(dx) < 12) return;
      side = true;
    }
    const c = el.querySelector(".chips.pills");
    if (!c) return;
    const dir = dx < 0 ? 1 : -1, next = ranges[i0 + dir], w = W();
    const x = next ? Math.max(-w, Math.min(w, dx)) : dx * 0.2; // nothing further: it only gives a little
    c.classList.add("drag");
    c.style.setProperty("--i", (i0 - x / w).toFixed(3));
    if (next && peek && layerDir !== dir) { dropPeek(); layer = showPeek(el, peek, next, x + dir * w); layerDir = dir; }
    moveBody(swipeBody(el), x);
    if (layer) moveBody([layer], x + dir * w);
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, fast = Math.abs(dx) / Math.max(1, e.timeStamp - t0) > 0.5 && Math.abs(dx) > 40;
    x0 = null;
    const c = el.querySelector(".chips.pills"), from = pillAt(el), w = W(), ms = 260 * animScale();
    if (c) c.classList.remove("drag");
    const dir = dx < 0 ? 1 : -1, i = i0 + dir;
    if (side && (Math.abs(dx) >= w * 0.25 || fast) && i >= 0 && i < ranges.length) {
      dropPeek();
      go(ranges[i], dir);
      slidePill(el, from);
      const parts = swipeBody(el); // the new page carries on from where its preview was
      if (!ms) return;
      moveBody(parts, dx + dir * w);
      void el.offsetWidth;
      moveBody(parts, 0, ms);
      setTimeout(() => moveBody(parts, 0), ms + 30);
    } else if (side) { // not far enough: back to its chip
      if (c) c.style.setProperty("--i", i0);
      moveBody(swipeBody(el), 0, ms);
      if (layer) { const l = layer; moveBody([l], dir * w, ms); layer = null; layerDir = 0; setTimeout(() => l.remove(), ms + 30); }
    }
  }, { passive: true });
}

/** The new range slides in from the side it came from. */
function slideIn(el, dir) {
  el.classList.remove("slide-l", "slide-r");
  void el.offsetWidth; // restart the animation
  el.classList.add(dir > 0 ? "slide-l" : "slide-r");
}
