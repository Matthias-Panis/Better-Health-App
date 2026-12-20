// Small helpers shared by every page: DOM, escaping, number and date formatting, icons, toast.
// (The core logic in engine.js already defines fmtPace, fmtDuration, localDate, dateRange, ...)
"use strict";

window.addEventListener("error", (e) => { console.error(e.message + " @" + e.filename + ":" + e.lineno); });

const MIN_MS = 60000;
const DAY_MS = 86400000;

function $(sel, root) { return (root || document).querySelector(sel); }

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** 8432 -> "8,432". */
function fmtInt(n) { return Math.round(n || 0).toLocaleString("en-US"); }

/** 8432 -> "8.4k" (for chart labels). */
function fmtK(n) { return n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(Math.round(n)); }

/** 7.4 -> "7.4", km with one or two decimals. */
function fmtKm(m) { const km = (m || 0) / 1000; return km >= 100 ? km.toFixed(0) : km.toFixed(2); }

/** Minutes -> "7 h 12 m". */
function fmtHm(min) {
  const m = Math.round(min || 0);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m` : `${m} m`;
}

/** Minutes -> "7 h 12" (compact). */
function fmtHmShort(min) {
  const m = Math.round(min || 0);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} m`;
}

/** Epoch ms -> "23:41". */
function fmtClock(t) {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-20" -> Date at local noon (safe for weekday and month lookups). */
function dateObj(date) { const [y, m, d] = date.split("-").map(Number); return new Date(y, m - 1, d, 12); }

function todayStr() { return localDate(Date.now()); }

function addDays(date, n) { const d = dateObj(date); d.setDate(d.getDate() + n); return localDate(d.getTime()); }

/** "2026-12-20" -> "Sun 20 Dec". */
function fmtDay(date) { const d = dateObj(date); return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; }

/** "Sunday 20 December". */
function fmtDayLong(date) {
  const d = dateObj(date);
  const long = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return `${long[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`;
}

/** "today", "yesterday", or "Sat 19 Dec". */
function fmtRelDay(date) {
  const t = todayStr();
  if (date === t) return "today";
  if (date === addDays(t, -1)) return "yesterday";
  return fmtDay(date);
}

/** "2 min ago", "3 h ago", or a date. */
function fmtAgo(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return fmtDay(localDate(t));
}

const clampPct = (x) => Math.max(0, Math.min(100, x * 100)).toFixed(1) + "%";

let toastTimer = 0;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 3200);
}
window.toast = toast;

/** Inline stroke icons (24x24). */
const ICONS = {
  steps: '<path d="M4 16v-2.4C4 11.5 3 10.5 3 8c0-2.7 1.5-6 4.5-6C9.4 2 10 3.8 10 5.5c0 3.1-2 5.7-2 8.7V16a2 2 0 1 1-4 0z"/><path d="M20 20v-2.4c0-2.1 1-3.1 1-5.6 0-2.7-1.5-6-4.5-6C14.6 6 14 7.8 14 9.5c0 3.1 2 5.7 2 8.7V20a2 2 0 1 0 4 0z"/>',
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  pulse: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  sync: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  run: '<circle cx="14" cy="4" r="2"/><path d="M8 21l3-6 3 2v4M6 12l3-4 4 1 3 4 3 1"/>',
  walk: '<circle cx="12" cy="4" r="2"/><path d="M10 21l1.5-6L14 17v4M8 11l2-3h3l2 4 2 1"/>',
  bike: '<circle cx="6" cy="17" r="3.5"/><circle cx="18" cy="17" r="3.5"/><path d="M6 17l4-8h5l3 8M10 9l3 8"/>',
  dumbbell: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  swim: '<path d="M2 18c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5"/><circle cx="16" cy="7" r="2"/><path d="M6 13l4-4 3 3 3-2"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
};

function icon(name, cls) { return `<svg class="i ${cls || ""}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`; }

/** Icon for a Health Connect exercise type. */
function exerciseIcon(type) {
  if (type === 33 || type === 34) return "run";
  if (type === 53 || type === 21) return "walk";
  if (type === 4 || type === 5) return "bike";
  if (type === 48 || type === 49) return "swim";
  if (type === 45 || type === 55 || type === 8) return "dumbbell";
  return "pulse";
}

/** Back button + title bar for a sub page. */
function pageBar(title, sub) {
  return `<div class="bar"><button class="round back" data-back aria-label="Back">${icon("back")}</button>
    <div><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</div></div>`;
}

/** Title bar for a page reached from the tab bar (no back button). */
function tabBar(title) { return `<div class="bar" style="padding-left:18px"><h1>${esc(title)}</h1></div>`; }

/** Calls back(1) on a swipe to the left (next) and back(-1) on a swipe to the right (previous). */
function onSwipe(el, back) {
  let x0 = null, y0 = 0;
  el.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) back(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/** Calls back(key) when a bar with data-key inside `el` is tapped. */
function onBarTap(el, back) {
  el.addEventListener("click", (e) => {
    const col = e.target.closest("[data-key]");
    if (col && el.contains(col)) back(col.dataset.key);
  });
}
