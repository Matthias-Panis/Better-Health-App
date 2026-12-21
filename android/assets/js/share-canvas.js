// Drawing for share images (share-cards.js, share-run.js): a 1080×1350 canvas in the app's colors,
// with a header, a big number, a row of stats, a panel for a chart and a footer. Drawn on the phone.
"use strict";

const SC = { W: 1080, H: 1350, pad: 72, font: "Roboto, system-ui, sans-serif" };

/** A new share image in the colors of `pageEl` (its accent follows Settings › Colors): {g, cv, c}. */
function scNew(pageEl) {
  const cv = document.createElement("canvas");
  cv.width = SC.W; cv.height = SC.H;
  const g = cv.getContext("2d"), c = scColors(pageEl);
  g.fillStyle = c.bg; g.fillRect(0, 0, SC.W, SC.H);
  g.textBaseline = "alphabetic";
  return { cv, g, c };
}

function scColors(el) {
  const cs = getComputedStyle(el), root = getComputedStyle(document.documentElement);
  const v = (n, from) => (from || cs).getPropertyValue(n).trim();
  const color = document.documentElement.dataset.theme === "color", accent = v("--teal") || "#0d7680";
  const hue = (n) => (color && v(n, root)) || accent;
  return { bg: v("--bg") || "#f6f3f1", card: v("--card") || "#fff", ink: v("--ink") || "#1a1817", mute: v("--mute") || "#6b625e",
    track: v("--track") || "#f0eae7", accent, steps: hue("--c-steps"), sleep: hue("--c-sleep"), heart: hue("--c-heart"), act: hue("--c-act") };
}

function scFont(size, weight) { return `${weight || 400} ${size}px ${SC.font}`; }

/** Text at (x, y) on its baseline; returns its width. Too wide for `max`: made smaller to fit. */
function scText(s, text, x, y, size, opts) {
  const o = opts || {}, g = s.g;
  let px = size;
  g.font = scFont(px, o.weight);
  while (o.max && px > 12 && g.measureText(text).width > o.max) g.font = scFont(--px, o.weight);
  g.fillStyle = o.color || s.c.ink;
  g.textAlign = o.align || "left";
  g.fillText(text, x, y);
  return g.measureText(text).width;
}

function scRound(s, x, y, w, h, r, fill) {
  const g = s.g;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}

/** "Better Health" and the date (default today) on top, then the title and a line under it. Returns the y below. */
function scHeader(s, title, sub, accent, date) {
  const p = SC.pad;
  scRound(s, p, 70, 18, 18, 9, accent || s.c.accent);
  scText(s, "Better Health", p + 32, 88, 30, { weight: 600, color: s.c.mute });
  scText(s, fmtDayLong(date || todayStr()), SC.W - p, 88, 30, { color: s.c.mute, align: "right" });
  scText(s, title, p, 196, 72, { weight: 700, max: SC.W - 2 * p });
  if (sub) scText(s, sub, p, 248, 34, { color: s.c.mute, max: SC.W - 2 * p });
  return sub ? 268 : 216;
}

/** The big number and its unit, in the accent color. Returns the y below. */
function scHero(s, y, value, unit, color) {
  const w = scText(s, value, SC.pad - 6, y + 160, 176, { weight: 700, color: color || s.c.accent });
  if (unit) scText(s, unit, SC.pad + w + 14, y + 160, 44, { weight: 500, color: s.c.mute });
  return y + 200;
}

/** Up to three stats side by side: [{k: label, v: value, u: unit}]. Returns the y below. */
function scStats(s, y, cells) {
  const list = cells.filter(Boolean).slice(0, 3), w = (SC.W - 2 * SC.pad) / 3;
  list.forEach((cell, i) => {
    const x = SC.pad + i * w;
    scText(s, cell.k, x, y + 36, 30, { color: s.c.mute, max: w - 16 });
    const vw = scText(s, cell.v, x, y + 100, 56, { weight: 700, max: w - 16 - (cell.u ? 60 : 0) });
    if (cell.u) scText(s, cell.u, x + vw + 8, y + 100, 28, { weight: 500, color: s.c.mute });
  });
  return y + 130;
}

/** The panel at the bottom for a chart or route: its inner box {x, y, w, h}. */
function scPanel(s, y) {
  const p = SC.pad, bottom = SC.H - 120;
  scRound(s, p - 16, y, SC.W - 2 * p + 32, bottom - y, 44, s.c.card);
  return { x: p + 24, y: y + 40, w: SC.W - 2 * p - 48, h: bottom - y - 80 };
}

function scFooter(s, text) {
  scText(s, text || "Made with Better Health · from Health Connect", SC.W / 2, SC.H - 52, 28, { color: s.c.mute, align: "center" });
}

/**
 * Bars in `box`: values [{v, label}], an optional goal line, the last bar full color and the rest
 * softer. Labels under the bars; `lo` lifts the bottom (for ranges, see scRanges).
 */
function scBars(s, box, items, opts) {
  const o = opts || {}, g = s.g, n = items.length, top = Math.max(o.goal || 0, ...items.map((x) => x.v)) * 1.1 || 1;
  const chartH = box.h - 56, gap = n > 14 ? 8 : 18, bw = (box.w - gap * (n - 1)) / n;
  items.forEach((it, i) => {
    const h = Math.max(it.v > 0 ? 8 : 0, (it.v / top) * chartH), x = box.x + i * (bw + gap);
    g.globalAlpha = i === n - 1 || o.allFull ? 1 : 0.55;
    if (h) scRound(s, x, box.y + chartH - h, bw, h, Math.min(14, bw / 2), o.color || s.c.accent);
    g.globalAlpha = 1;
    if (it.label) scText(s, it.label, x + bw / 2, box.y + box.h - 6, n > 14 ? 24 : 28, { color: s.c.mute, align: "center" });
  });
  if (o.goal) scGoalLine(s, box, box.y + chartH - (o.goal / top) * chartH, o.goalText);
}

/** The dashed goal line across the bars; its label sits above the chart, never on a bar. */
function scGoalLine(s, box, y, text) {
  scDash(s, box.x, box.x + box.w, y);
  if (!text) return;
  const w = scText(s, text, box.x + box.w, box.y - 10, 26, { color: s.c.mute, align: "right" });
  scDash(s, box.x + box.w - w - 60, box.x + box.w - w - 14, box.y - 19);
}

function scDash(s, x0, x1, y) {
  const g = s.g;
  g.save();
  g.setLineDash([10, 10]); g.lineWidth = 3; g.strokeStyle = s.c.mute; g.globalAlpha = 0.7;
  g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
  g.restore();
}
