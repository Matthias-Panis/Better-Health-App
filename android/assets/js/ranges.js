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
 * The page for another range beside the current one, under the chips, hidden until a swipe shows it. Drawn in
 * place (off to the side, clipped to no height), so its bars and dates are laid out as for real; its own title
 * and chips are left out.
 */
function buildPeek(el, peek, range, dir) {
  const body = swipeBody(el);
  if (!body.length) return null;
  const layer = document.createElement("div");
  layer.className = "swpeek off";
  layer.setAttribute("aria-hidden", "true"); // drawn ahead and hidden: nothing to describe
  el.style.position = "relative";
  el.appendChild(layer);
  moveBody([layer], dir * (el.clientWidth || window.innerWidth));
  peek(range, layer);
  const c = layer.querySelector(".chips");
  for (let n = c; n; ) { const p = n.previousElementSibling; n.remove(); n = p; }
  const first = layer.firstElementChild;
  if (first) layer.style.top = (body[0].getBoundingClientRect().top - first.getBoundingClientRect().top) + "px";
  return layer;
}

/**
 * After a page is drawn: its neighbours (the range before and after) are drawn too, in a quiet moment, so a
 * swipe only has to slide them in. Drawing the page again (innerHTML) throws them away with it.
 */
function preparePeeks(el, keep) {
  const sw = el._swipe;
  if (!sw || !sw.peek) return;
  clearTimeout(sw.wait);
  sw.gen = (sw.gen || 0) + 1;
  const kept = new Set(Object.values(keep || {}));
  for (const l of Object.values(sw.peeks || {})) if (l && l.classList.contains("swpeek") && !kept.has(l)) l.remove(); // out of date
  sw.peeks = { ...(keep || {}) };
  const gen = sw.gen, todo = [1, -1].filter((d) => !sw.peeks[d]);
  const next = () => {
    if (gen !== sw.gen || !todo.length) return;
    whenQuiet(() => { if (gen === sw.gen) { buildPeek1(el, todo.shift()); next(); } }); // one page at a time
  };
  next();
}

/** Draws the neighbour on one side (dir 1 or -1) of the page's range, hidden, for a swipe. */
function buildPeek1(el, dir) {
  const sw = el._swipe, r = sw.ranges[sw.ranges.indexOf(sw.get()) + dir];
  if (el.hidden) { sw.pending = true; return; } // another page is on screen: drawn when this one is shown again
  sw.pending = false;
  if (r && el.isConnected && el.querySelector(".chips.pills")) sw.peeks[dir] = buildPeek(el, sw.peek, r, dir);
}

// Drawing a page ahead takes a whole frame or more on the phone, so it waits for a quiet moment: no finger on
// the screen for a short while (long enough for a swipe's slide to end, short enough to be ready for the next
// swipe), and the browser idle (or a moment later: some browsers rarely report idle).
const Quiet = { last: 0, down: 0 };
for (const t of ["touchstart", "touchmove", "touchend", "touchcancel", "wheel"]) {
  document.addEventListener(t, (e) => { Quiet.last = performance.now(); Quiet.down = e.touches ? e.touches.length : 0; }, { capture: true, passive: true });
}
const QUIET_MS = 300;

/** Calls fn once nothing was touched for QUIET_MS and the browser is idle. */
function whenQuiet(fn) {
  const idle = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 50 }), 50));
  const wait = Math.max(QUIET_MS - (performance.now() - Quiet.last), 50);
  setTimeout(() => idle(() => {
    if (Quiet.down || performance.now() - Quiet.last < QUIET_MS) whenQuiet(fn); // touched meanwhile: wait again
    else fn();
  }, { timeout: 300 }), wait);
}

/**
 * Going on to the neighbour that was drawn ahead: it becomes the page under the chips, as it is, instead of the
 * page being drawn again (the slow part of a swipe, and the title would blink). adopt(range, layer) switches
 * the page's state to it, or says no when the drawing is out of date (then the page is drawn again).
 */
function keepPeek(el, layer, range, dir) {
  const sw = el._swipe;
  if (!sw.adopt(range, layer)) return false;
  const back = stashBody(el, layer._key, -dir); // the page you came from: the neighbour on the other side now
  for (const d of [1, -1]) { const l = sw.peeks && sw.peeks[d]; if (l && l !== layer) l.remove(); }
  layer.classList.remove("swpeek", "off");
  layer.classList.add("swbody");
  layer.removeAttribute("aria-hidden");
  layer.style.top = "";
  const c = el.querySelector(".chips.pills"), i = sw.ranges.indexOf(range);
  keepScroll(layer, () => c.after(layer)); // first after the chips, so the page's own lookups (#ids) find this one
  for (const b of c.querySelectorAll("[data-range]")) b.classList.toggle("on", b.dataset.range === range);
  c.style.setProperty("--i", i);
  preparePeeks(el, back ? { [-dir]: back } : null);
  return true;
}

/** Runs move (which moves parts of `root` elsewhere on the page) and puts the sideways scrollers in it back
 * where they were: a moved element starts at the beginning again (bars back at your first day). */
function keepScroll(root, move) {
  const was = [...root.querySelectorAll(".sbars, .hscroll, .actfilter")].map((b) => [b, b.scrollLeft]);
  move();
  for (const [b, x] of was) if (b.scrollLeft !== x) b.scrollLeft = x;
}

/** Moves the page under the chips into a hidden layer to the side (dir), to be swiped back to. A page that was
 * itself kept from a swipe is that layer already (never wrapped again: nested pages would find each other's parts). */
function stashBody(el, key, dir) {
  const parts = swipeBody(el);
  if (!parts.length) return null;
  const top = parts[0].getBoundingClientRect().top - el.getBoundingClientRect().top;
  let layer = parts.length === 1 && parts[0].classList.contains("swbody") ? parts[0] : null;
  moveBody(parts, 0);
  keepScroll(el, () => {
    if (layer) layer.classList.remove("swbody");
    else {
      layer = document.createElement("div");
      for (const p of parts) layer.appendChild(p);
    }
    layer.classList.add("swpeek", "off");
    el.appendChild(layer);
  });
  layer.setAttribute("aria-hidden", "true");
  layer._key = key;
  layer.style.top = `${top}px`;
  moveBody([layer], dir * (el.clientWidth || window.innerWidth));
  return layer;
}

/** Something on the page changed that its neighbours show too (a day picked): draws them again. */
function refreshPeeks(el) {
  const page = el.classList.contains("swbody") ? el.parentElement : el;
  if (page._swipe) preparePeeks(page);
}

/** The neighbour's page for this direction: the one drawn ahead, else drawn now. */
function takePeek(el, dir, range) {
  const sw = el._swipe;
  let layer = sw.peeks && sw.peeks[dir];
  if (!layer || !layer.isConnected) layer = buildPeek(el, sw.peek, range, dir);
  if (layer) layer.classList.remove("off");
  return layer;
}

/**
 * Swipe sideways on the page to go to the next or previous range chip (Days, Weeks, Months, ...), as
 * with tabs: the page under the chips follows the finger with the next range's page beside it (drawn by
 * peek(range, into), ahead of time), and the chips' highlight moves along. Let go past a quarter of the
 * screen, or with a flick, and it goes on; else it springs back. Not on charts with a swipe of their own.
 * Called on every drawing of the page: it listens once, and prepares the neighbours each time.
 * get() is the range now, go(range, dir) switches to it.
 */
function swipeRanges(el, ranges, get, go, peek, adopt) {
  if (el.classList.contains("swpeek") || el.classList.contains("swbody")) return; // a neighbour drawn ahead: no swiping of its own
  el._swipe = Object.assign(el._swipe || {}, { ranges, get, go, peek, adopt });
  preparePeeks(el);
  if (el.dataset.rangeSwipe) return;
  el.dataset.rangeSwipe = "1";
  const sw = el._swipe;
  let x0 = null, y0 = 0, t0 = 0, side = false, i0 = 0, layer = null, layerDir = 0, parts = [];
  const W = () => el.clientWidth || window.innerWidth;
  const hidePeek = () => { if (layer) { layer.classList.add("off"); moveBody([layer], layerDir * W()); } layer = null; layerDir = 0; };
  el.addEventListener("touchstart", (e) => {
    x0 = e.touches.length === 1 && !e.target.closest(OWN_SWIPE) ? e.touches[0].clientX : null;
    y0 = e.touches[0].clientY; t0 = e.timeStamp; side = false; i0 = sw.ranges.indexOf(sw.get());
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (x0 === null) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (!side) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { x0 = null; return; } // scrolling the page
      if (Math.abs(dx) < 12) return;
      side = true;
      parts = swipeBody(el);
    }
    const c = el.querySelector(".chips.pills");
    if (!c) return;
    const dir = dx < 0 ? 1 : -1, next = sw.ranges[i0 + dir], w = W();
    const x = next ? Math.max(-w, Math.min(w, dx)) : dx * 0.2; // nothing further: it only gives a little
    c.classList.add("drag");
    c.style.setProperty("--i", (i0 - x / w).toFixed(3));
    if (next && sw.peek && layerDir !== dir) { hidePeek(); layer = takePeek(el, dir, next); layerDir = dir; }
    moveBody(parts, x);
    if (layer) moveBody([layer], x + dir * w);
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, fast = Math.abs(dx) / Math.max(1, e.timeStamp - t0) > 0.5 && Math.abs(dx) > 40;
    x0 = null;
    const c = el.querySelector(".chips.pills"), from = pillAt(el), w = W(), ms = 260 * animScale();
    if (c) c.classList.remove("drag");
    const dir = dx < 0 ? 1 : -1, i = i0 + dir;
    if (side && (Math.abs(dx) >= w * 0.25 || fast) && i >= 0 && i < sw.ranges.length) {
      const kept = layer && sw.adopt && keepPeek(el, layer, sw.ranges[i], dir);
      layer = null; layerDir = 0;
      if (!kept) sw.go(sw.ranges[i], dir); // draws the page again, which also clears the old neighbours
      slidePill(el, from);
      const now = swipeBody(el); // the new page carries on from where its preview was
      if (!ms) { moveBody(now, 0); return; } // no animations: straight in place
      moveBody(now, dx + dir * w);
      void el.offsetWidth;
      moveBody(now, 0, ms);
      setTimeout(() => moveBody(now, 0), ms + 30);
    } else if (side) { // not far enough: back to its chip
      if (c) c.style.setProperty("--i", i0);
      moveBody(parts, 0, ms);
      if (layer) { const l = layer, d = layerDir; moveBody([l], d * w, ms); layer = null; layerDir = 0; setTimeout(() => l.classList.add("off"), ms + 30); }
    }
  }, { passive: true });
}

/** The new range slides in from the side it came from. */
function slideIn(el, dir) {
  el.classList.remove("slide-l", "slide-r");
  void el.offsetWidth; // restart the animation
  el.classList.add(dir > 0 ? "slide-l" : "slide-r");
}
