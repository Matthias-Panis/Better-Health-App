// Days, weeks and months as rows of bars: which dates each bar holds, its labels, and the titles
// for the dates in view. Shared by the Steps and Heart rate screens.
"use strict";

/** The bar that holds `date`: the day, the Monday of its week, or the 1st of its month. */
function rangeKey(range, date) {
  if (range === "weeks") return weekStart(date);
  if (range === "months") return date.slice(0, 8) + "01";
  return date;
}

/** One bucket per bar from `first` to today, oldest first: {key, dates, label, sub, name, now}. */
function rangeBuckets(range, first, today) {
  if (range === "weeks") return weekBuckets(first, today);
  if (range === "months") return monthBuckets(first, today);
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

/** Title for the dates in view: days and weeks as "14–20 Dec", months as "Jan – Dec 2026". */
function rangeTitle(range, a, b) { return range === "months" ? monthSpan(a, b) : daySpan(a, b); }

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
const ZOOM_LEVELS = { days: [7, 14, 30, 60, 90], weeks: [8, 16, 26, 52], months: [12, 24] };

function zoomPer(range, level) { return ZOOM_LEVELS[range][clampZoom(range, level)]; }
function clampZoom(range, level) { return Math.max(0, Math.min(ZOOM_LEVELS[range].length - 1, level || 0)); }

/** Heading of the summary card under a chart: which period its numbers cover. */
function periodHeading(range, a, b) {
  const kind = { days: "Week", weeks: "Weeks", months: "Months" }[range];
  return `<div class="head"><h2>${kind} · ${esc(rangeTitle(range, a, b))}</h2><span class="small mute">in view</span></div>`;
}

/** A hidden date field whose calendar opens with openPicker. */
function datePicker(id, min, max, value) {
  return `<input type="date" id="${id}" class="picker" min="${min}" max="${max}" value="${value}" aria-label="Pick a date" tabindex="-1">`;
}

function openPicker(input) {
  try { input.showPicker(); } catch (e) { input.focus(); input.click(); }
}

/** Days / Weeks / Months buttons; `on` is the range shown. */
function rangeChips(on) {
  const b = (r, label) => `<button data-range="${r}" class="${on === r ? "on" : ""}">${label}</button>`;
  return `<div class="chips">${b("days", "Days")}${b("weeks", "Weeks")}${b("months", "Months")}</div>`;
}
