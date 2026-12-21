// Charts for the Performance page: lines over time (efficiency, fitness and fatigue) and the weekly
// easy / moderate / hard bars. As wide as the card, the scale on the right like the other charts.
"use strict";

/**
 * Lines over time: series [{pts: [{t, v}], cls}], the scale from the values (`pace` for seconds a
 * km, drawn faster-is-higher), dates under it from vo2TimeLabels. from/to: the time shown (all of it
 * by default); at: a time to mark with a line and dots (reading the chart).
 */
function perfLineChart(series, { pace = false, fmt = (v) => String(v), label = "", from = null, to = null, at = null } = {}) {
  const inWin = (p) => (from == null || p.t >= from) && (to == null || p.t <= to);
  const all = series.flatMap((s) => s.pts.filter(inWin));
  if (all.length < 2) return "";
  const W = Math.max(240, window.innerWidth - 24 - 36), H = 140, padL = 4, padR = 34, padB = 20, padT = 8, plotR = W - padR - 6;
  const vals = all.map((p) => p.v), ticks = chartTicks(Math.min(...vals), Math.max(...vals), pace);
  const a = ticks[0], b = ticks[ticks.length - 1], t0 = from ?? Math.min(...all.map((p) => p.t)), t1 = to ?? Math.max(...all.map((p) => p.t));
  const x = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (plotR - padL);
  const y = (v) => { const f = (v - a) / (b - a || 1); return padT + (pace ? f : 1 - f) * (H - padT - padB); };
  const grid = ticks.map((v) => `<line x1="${padL}" x2="${W - padR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/><text x="${W - padR + 6}" y="${(y(v) + 4).toFixed(1)}">${fmt(v)}</text>`).join("");
  const lines = series.map((s) => `<path class="pl ${s.cls}" d="${s.pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join("")}"/>`).join("");
  const last = series[0].pts[series[0].pts.length - 1], clip = `pclip${++perfLineChart.n}`;
  const lastDot = inWin(last) ? `<circle class="pl-dot ${series[0].cls}" cx="${x(last.t).toFixed(1)}" cy="${y(last.v).toFixed(1)}" r="4"/>` : "";
  const mark = at == null ? "" : `<line class="scrub" x1="${x(at).toFixed(1)}" x2="${x(at).toFixed(1)}" y1="${padT}" y2="${H - padB}"/>` +
    series.map((s) => { const p = nearestPoint(s.pts, at); return p ? `<circle class="scrubdot pl-dot ${s.cls}" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="5"/>` : ""; }).join("");
  return `<svg class="tchart perfchart" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
    <clipPath id="${clip}"><rect x="${padL}" y="0" width="${plotR - padL + 6}" height="${H}"/></clipPath>${grid}
    <g clip-path="url(#${clip})">${lines}${lastDot}${mark}</g>${vo2TimeLabels(t0, t1, x, H)}</svg>`;
}
perfLineChart.n = 0;

/** The point of pts closest in time to t, or null. */
function nearestPoint(pts, t) {
  let best = null;
  for (const p of pts) if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
  return best;
}

/** Per week a bar of easy, moderate and hard minutes, the week's start under it. */
function perfMixBars(weeks) {
  const top = Math.max(30, ...weeks.map((w) => w.easy + w.mod + w.hard));
  const seg = (min, cls) => (min > 0 ? `<i class="${cls}" style="height:${((min / top) * 100).toFixed(1)}%"></i>` : "");
  return `<div class="mixbars">${weeks.map((w) => {
    const d = dateObj(w.week), total = w.easy + w.mod + w.hard;
    return `<div class="mixcol"><span class="mixv num">${total ? Math.round(total) : ""}</span><div class="mixbar">${seg(w.hard, "hard")}${seg(w.mod, "mod")}${seg(w.easy, "easy")}</div>
      <span class="mixl">${d.getDate()} ${MONTHS[d.getMonth()]}</span></div>`;
  }).join("")}</div>`;
}
