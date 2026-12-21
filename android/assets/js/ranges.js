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
  const b = (v) => `<button data-range="${v}" class="${on === v ? "on" : ""}">${VIEW_LABELS[v]}</button>`;
  return `<div class="chips">${views.map(b).join("")}</div>`;
}

/**
 * Swipe sideways on the page to go to the next or previous range chip (Days, Weeks, Months, ...),
 * as with tabs. Not on the bar row, which scrolls through time itself. Listens once per page;
 * get() is the range now, go(range, dir) switches to it.
 */
function swipeRanges(el, ranges, get, go) {
  if (el.dataset.rangeSwipe) return;
  el.dataset.rangeSwipe = "1";
  let x0 = null, y0 = 0;
  el.addEventListener("touchstart", (e) => {
    x0 = e.touches.length === 1 && !e.target.closest(".sbars") ? e.touches[0].clientX : null;
    y0 = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
    const dir = dx < 0 ? 1 : -1, i = ranges.indexOf(get()) + dir;
    if (i >= 0 && i < ranges.length) go(ranges[i], dir);
  }, { passive: true });
}

/** The new range slides in from the side it came from. */
function slideIn(el, dir) {
  el.classList.remove("slide-l", "slide-r");
  void el.offsetWidth; // restart the animation
  el.classList.add(dir > 0 ? "slide-l" : "slide-r");
}
