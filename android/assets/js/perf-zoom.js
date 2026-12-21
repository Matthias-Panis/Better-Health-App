// Pinch and read on the Performance charts, as on the VO2 max chart: two fingers zoom in or out and slide
// along, one finger (a tap or a drag) reads the day under it. Each chart keeps its own window.
"use strict";

const PerfZoom = {}; // id -> {series, opts, win: {from, to} | null, at}
const PERF_MIN_DAYS = 14;

/** A zoomable line chart with the line under it that reads it. names: a label per series for the readout. */
function perfZoomChart(id, series, opts, names) {
  const z = PerfZoom[id] || (PerfZoom[id] = {});
  Object.assign(z, { series, opts, names, at: null });
  const span = perfSpan(z);
  if (z.win && (z.win.from < span.from || z.win.to > span.to)) z.win = null;
  return `<div class="vplot zplot" data-zoom="${id}">${perfZoomSvg(z)}</div>
    <div class="hread small" data-zread="${id}">${z.win ? perfWinText(z.win) : "Pinch to zoom · tap the line to read it"}</div>`;
}

function perfZoomSvg(z) { return perfLineChart(z.series, { ...z.opts, ...(z.win || {}), at: z.at }); }

/** All the time the chart has. */
function perfSpan(z) {
  const ts = z.series.flatMap((s) => s.pts.map((p) => p.t));
  return { from: Math.min(...ts), to: Math.max(...ts) };
}

function bindPerfZoom(el) {
  for (const plot of el.querySelectorAll("[data-zoom]")) {
    const id = plot.dataset.zoom, z = PerfZoom[id], read = $(`[data-zread="${id}"]`, el);
    const down = new Map();
    let pinch = null, frame = 0;
    const redraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { plot.innerHTML = perfZoomSvg(z); }); };
    plot.addEventListener("pointerdown", (e) => {
      down.set(e.pointerId, e);
      try { plot.setPointerCapture(e.pointerId); } catch (err) { /* not a live pointer */ }
      if (down.size === 2) { z.at = null; pinch = perfPinchStart([...down.values()], plot, z); redraw(); }
      else if (down.size === 1) perfRead(z, plot, read, e.clientX, redraw);
    });
    plot.addEventListener("pointermove", (e) => {
      if (!down.has(e.pointerId)) return;
      down.set(e.pointerId, e);
      if (pinch && down.size === 2) { z.win = perfPinchWindow(pinch, [...down.values()], z); redraw(); }
      else if (!pinch && down.size === 1) perfRead(z, plot, read, e.clientX, redraw);
    });
    const up = (e) => {
      down.delete(e.pointerId);
      if (down.size < 2 && pinch) { pinch = null; read.innerHTML = perfWinText(z.win); }
    };
    plot.addEventListener("pointerup", up);
    plot.addEventListener("pointercancel", up);
    read.addEventListener("click", (e) => {
      if (!e.target.closest("[data-zreset]")) return;
      z.win = null; z.at = null; plot.innerHTML = perfZoomSvg(z);
      read.textContent = "Pinch to zoom · tap the line to read it";
    });
  }
}

/** The plot's width without the scale, and the time a screen x stands for. */
function perfTimeAt(plot, z, clientX) {
  const box = plot.getBoundingClientRect(), w = z.win || perfSpan(z), plotW = box.width - 44;
  const f = Math.max(0, Math.min(1, (clientX - box.left - 4) / plotW));
  return w.from + f * (w.to - w.from);
}

/** Marks the day under the finger and writes its values under the chart. */
function perfRead(z, plot, read, clientX, redraw) {
  const p = nearestPoint(z.series[0].pts, perfTimeAt(plot, z, clientX));
  if (!p) return;
  z.at = p.t;
  redraw();
  const fmt = z.opts.fmt || String, vals = z.series.map((s, i) => {
    const q = nearestPoint(s.pts, p.t);
    return `${z.names[i] ? esc(z.names[i]) + " " : ""}<b class="num">${esc(fmt(q.v))}</b>`;
  });
  read.innerHTML = `${esc(fmtDayLong(localDate(p.t)))} · ${vals.join(" · ")}`;
}

function perfPinchStart([a, b], plot, z) {
  const box = plot.getBoundingClientRect(), w = z.win || perfSpan(z), plotW = box.width - 44;
  const midClient = (a.clientX + b.clientX) / 2, mid = midClient - box.left - 4;
  return { w, plotW, midClient, mid, dist: Math.max(20, Math.abs(a.clientX - b.clientX)), at: w.from + (mid / plotW) * (w.to - w.from) };
}

/** Narrower or wider by the fingers' spread, the pinched time kept under their middle, within the data. */
function perfPinchWindow(p, [a, b], z) {
  const all = perfSpan(z), dist = Math.max(20, Math.abs(a.clientX - b.clientX));
  const span = Math.min(all.to - all.from, Math.max(PERF_MIN_DAYS * DAY_MS, (p.w.to - p.w.from) * (p.dist / dist)));
  const mid = p.mid + ((a.clientX + b.clientX) / 2 - p.midClient);
  const from = Math.max(all.from, Math.min(all.to - span, p.at - (mid / p.plotW) * span));
  return { from, to: from + span };
}

function perfWinText(w) {
  if (!w) return "Pinch to zoom · tap the line to read it";
  const f = (t) => { const d = new Date(t); return `${d.getDate()} ${MONTHS_LONG[d.getMonth()].slice(0, 3)}`; };
  return `${f(w.from)} – ${f(w.to)} · <button class="linkbtn" data-zreset>Show all</button>`;
}
