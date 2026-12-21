// One workout over time: heart rate, pace, cadence and elevation as switchable charts, cadence and
// climb from Health Connect, and the route on the map colored by pace.
"use strict";

const RunChart = { series: "hr", at: null, geo: null };

/** The workout cut into about 120 equal slices: [{t, v}] per series, only those with data. */
function runSeries(s, detail, route, track) {
  const n = 120, span = s.end - s.start, slot = (t) => Math.min(n - 1, Math.max(0, Math.floor(((t - s.start) / span) * n)));
  const bins = (pairs) => {
    const sum = new Array(n).fill(0), cnt = new Array(n).fill(0);
    for (const [t, v] of pairs) if (t >= s.start && t <= s.end && Number.isFinite(v)) { sum[slot(t)] += v; cnt[slot(t)]++; }
    return sum.map((x, i) => (cnt[i] ? { t: s.start + ((i + 0.5) / n) * span, v: x / cnt[i] } : null)).filter(Boolean);
  };
  const out = {};
  const hr = runHr(detail, route);
  if (hr.length > 10) out.hr = bins(hr.map((x) => [x.t, x.bpm]));
  if (track.length > 10 && isDistanceSport(s.type)) out.pace = smooth(clipOutliers(runPace(track, s, 80)), 2);
  const cad = runCadenceSamples(detail);
  if (cad.length > 5 && isDistanceSport(s.type)) out.cad = bins(cad); // steps a minute say nothing in the gym
  if (out.hr) out.hr = smooth(out.hr, 1);
  if (route && route.pts.some((p) => p[3] != null)) out.ele = bins(route.pts.filter((p) => p[3] != null).map((p) => [p[2], p[3]]));
  for (const k of Object.keys(out)) if (out[k].length < 5) delete out[k];
  return out;
}

/** Each point averaged with `k` neighbours on both sides, so GPS jitter does not show as spikes. */
function smooth(pts, k) {
  return pts.map((p, i) => {
    const near = pts.slice(Math.max(0, i - k), i + k + 1);
    return { t: p.t, v: near.reduce((a, x) => a + x.v, 0) / near.length };
  });
}

/** Leaves out slices far from the run's usual pace (a stop at a crossing, a GPS jump). */
function clipOutliers(pts) {
  const sorted = pts.map((p) => p.v).sort((a, b) => a - b), mid = sorted[Math.floor(sorted.length / 2)];
  return pts.filter((p) => p.v > mid * 0.6 && p.v < mid * 1.6);
}

/** Pace (s/km) per slice from the distance track; stops (almost no distance) are left out. */
function runPace(track, s, n) {
  const span = s.end - s.start, out = [];
  const at = (t) => { // distance at time t, by straight line between track points
    let i = track.findIndex((p) => p.t >= t);
    if (i <= 0) return i === 0 ? track[0].d : track[track.length - 1].d;
    const a = track[i - 1], b = track[i];
    return a.d + ((b.d - a.d) * (t - a.t)) / Math.max(1, b.t - a.t);
  };
  for (let i = 0; i < n; i++) {
    const t0 = s.start + (i / n) * span, t1 = s.start + ((i + 1) / n) * span, dd = at(t1) - at(t0);
    if (dd > 2) out.push({ t: (t0 + t1) / 2, v: (t1 - t0) / 1000 / (dd / 1000) });
  }
  return out;
}

/** Steps a minute over time: Health Connect cadence samples, else the steps records of the app that counted most. */
function runCadenceSamples(detail) {
  if (!detail) return [];
  if (detail.cadence && detail.cadence.length > 5) return detail.cadence;
  const steps = stepsOfMainApp(detail);
  // short records (the last part-minute of the run) give odd rates, so only records of 45 s or more
  return steps.filter(([a, b]) => b - a >= 45000).map(([a, b, c]) => [(a + b) / 2, c / ((b - a) / 60000)]);
}

/** Steps records of one app only (watch and phone both count during a run): the app with the most. */
function stepsOfMainApp(detail) {
  const all = (detail && detail.steps) || [], by = {};
  for (const r of all) by[r[3] || ""] = (by[r[3] || ""] || 0) + r[2];
  const top = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
  return all.filter((r) => (r[3] || "") === top);
}

/** Average cadence in steps a minute and the steps of the run, or null. */
function runCadence(s, detail) {
  if (!detail || !isDistanceSport(s.type)) return null;
  const steps = stepsOfMainApp(detail).reduce((a, r) => a + r[2], 0), cad = runCadenceSamples(detail);
  if (cad.length < 3) return null;
  return { spm: cad.reduce((a, x) => a + x[1], 0) / cad.length, steps }; // the same average as the chart
}

/** Climb in metres: from the GPX, else Health Connect's elevation gained. */
function runClimb(route, detail) {
  if (route) return elevationGain(route.pts.map(([, , t, ele]) => ({ t, ele })));
  return detail && detail.elev ? detail.elev.reduce((a, r) => a + r[2], 0) : 0;
}

const SERIES = {
  hr: { label: "Heart rate", unit: "bpm", fmt: (v) => String(Math.round(v)), color: "var(--c-heart, var(--tealtx))" },
  pace: { label: "Pace", unit: "/km", fmt: (v) => fmtPace(v), invert: true, color: "var(--c-blue, var(--tealtx))" },
  cad: { label: "Cadence", unit: "spm", fmt: (v) => String(Math.round(v)), color: "var(--c-green, var(--tealtx))" },
  ele: { label: "Elevation", unit: "m", fmt: (v) => String(Math.round(v)), color: "var(--c-orange, var(--tealtx))", area: true },
};

/** The chart card: a chip per series with data, the chart, and its average, low and high. */
function runChartCard(s, series) {
  const keys = Object.keys(SERIES).filter((k) => series[k]);
  if (!keys.length) return "";
  if (!series[RunChart.series]) RunChart.series = keys[0];
  const chips = keys.length > 1 ? `<div class="chips small runchips">${keys.map((k) =>
    `<button data-series="${k}" class="${k === RunChart.series ? "on" : ""}">${SERIES[k].label}</button>`).join("")}</div>` : "";
  RunChart.at = null;
  return `<div class="card runchart"><h2>Over time</h2>${chips}<div class="readout" id="runReadout">${readoutHint()}</div>
    <div id="runChartBody">${runChartBody(s, series)}</div></div>`;
}

function runChartBody(s, series) {
  const k = RunChart.series, pts = series[k], def = SERIES[k];
  const vals = pts.map((p) => p.v), avg = vals.reduce((a, v) => a + v, 0) / vals.length;
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const best = def.invert ? lo : hi, worst = def.invert ? hi : lo;
  if (k === "ele") return timeChart(s, pts, def, null) + statGrid([statTile("Lowest", def.fmt(lo), def.unit), statTile("Highest", def.fmt(hi), def.unit)]);
  return timeChart(s, pts, def, avg) + statGrid([statTile("Average", def.fmt(avg), def.unit),
    statTile(def.invert ? "Fastest" : "Highest", def.fmt(best), def.unit, `${def.invert ? "slowest" : "lowest"} ${def.fmt(worst)}`)]);
}

/** A line over the workout's minutes, with a dashed average; heart rate gets the zone bands behind it. */
function timeChart(s, pts, def, avg) {
  const full = Math.max(240, window.innerWidth - 24 - 36), padR = 36, W = full - padR, H = 150, padL = 2, padB = 20, padT = 8; // W: where the plot ends; the scale is right of it
  const ticks = chartTicks(Math.min(...pts.map((p) => p.v)), Math.max(...pts.map((p) => p.v)), def.invert);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const span = s.end - s.start;
  const x = (t) => padL + ((t - s.start) / span) * (W - padL);
  const y = (v) => { const f = (v - lo) / (hi - lo); return padT + (def.invert ? f : 1 - f) * (H - padT - padB); };
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  RunChart.geo = { padL, W, top: padT, bottom: H - padB, start: s.start, span, x, y, pts, color: def.color };
  const area = def.area ? `<path d="${line} L${x(pts[pts.length - 1].t).toFixed(1)} ${y(lo).toFixed(1)} L${x(pts[0].t).toFixed(1)} ${y(lo).toFixed(1)}Z" fill="${def.color}" opacity=".18"/>` : "";
  const bands = def === SERIES.hr ? zoneBands(lo, hi, y, padL, W) : "";
  const labels = ticks.map((v) => `<line x1="${padL}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/><text x="${W + 6}" y="${(y(v) + 4).toFixed(1)}">${def.fmt(v)}</text>`).join("");
  const mins = span / 60000, step = mins > 90 ? 30 : mins > 40 ? 10 : 5;
  let xt = "";
  for (let m = 0; m <= mins; m += step) xt += `<text x="${x(s.start + m * 60000).toFixed(1)}" y="${H - 4}" text-anchor="${m ? "middle" : "start"}">${m}${m ? "" : " min"}</text>`;
  return `<svg class="tchart" width="${full}" height="${H}" role="img" aria-label="${def.label} during the workout">${bands}
${labels}
    ${avg == null ? "" : `<line x1="${padL}" x2="${W}" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}" class="avg"/>`}${area}
    <path d="${line}" fill="none" stroke="${def.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>${xt}
    <line class="scrub" x1="0" x2="0" y1="${padT}" y2="${H - padB}" visibility="hidden"/><circle class="scrubdot" r="5" fill="${def.color}" visibility="hidden"/></svg>`;
}

/** Three or four round values around lo..hi: 120 140 160, or for pace whole half-minutes: 5:00 5:30 6:00. */
function chartTicks(lo, hi, pace) {
  const steps = pace ? [10, 15, 30, 60, 120] : [1, 2, 5, 10, 20, 25, 50, 100, 200];
  const step = steps.find((st) => Math.ceil(hi / st) - Math.floor(lo / st) <= 4) || steps[steps.length - 1];
  let a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
  if (a === b) b += step;
  const out = [];
  for (let v = a; v <= b + 1e-9; v += step) out.push(v);
  return out;
}

/** Faint horizontal bands for the heart rate zones inside the chart's range. */
function zoneBands(lo, hi, y, x0, x1) {
  const max = Store.settings.maxHr;
  return ZONES.map((z) => {
    const a = Math.max(lo, z.from * max), b = Math.min(hi, z.to === 1 ? 999 : z.to * max);
    return b > a ? `<rect x="${x0}" width="${x1 - x0}" y="${y(b).toFixed(1)}" height="${(y(a) - y(b)).toFixed(1)}" fill="${z.color}" opacity=".13"/>` : "";
  }).join("");
}

function readoutHint() { return `<span class="mute">Touch the chart to see one moment of the run</span>`; }

/** The value of a series nearest to time t, or null when there is none within two minutes. */
function valueAt(pts, t) {
  let best = null;
  for (const p of pts || []) if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
  return best && Math.abs(best.t - t) < 120000 ? best.v : null;
}

/** Above the chart: the minute touched and every series at that moment, plus the distance so far. */
function readoutAt(s, series, track, t) {
  const sec = Math.round((t - s.start) / 1000), parts = [];
  for (const k of Object.keys(SERIES)) {
    const v = valueAt(series[k], t);
    if (v != null) parts.push(`<span class="${k === RunChart.series ? "on" : ""}"><small>${SERIES[k].label}</small><b class="num">${SERIES[k].fmt(v)}</b><i>${SERIES[k].unit}</i></span>`);
  }
  let km = "";
  if (track && track.length && isDistanceSport(s.type)) {
    const p = track.reduce((a, q) => (Math.abs(q.t - t) < Math.abs(a.t - t) ? q : a), track[0]);
    km = ` · ${(p.d / 1000).toFixed(2)} km`;
  }
  return `<div class="rtime num">${fmtDuration(sec)} in${km}</div><div class="rvals">${parts.join("")}</div>`;
}

/** Puts the line and the dot at time t on the chart that is shown now. */
function placeScrub(el, t) {
  const g = RunChart.geo, svg = $(".tchart", el);
  if (!g || !svg) return;
  const line = $(".scrub", svg), dot = $(".scrubdot", svg), x = g.x(t).toFixed(1), v = valueAt(g.pts, t);
  line.setAttribute("x1", x); line.setAttribute("x2", x); line.setAttribute("visibility", "visible");
  if (v == null) { dot.setAttribute("visibility", "hidden"); return; }
  dot.setAttribute("cx", x); dot.setAttribute("cy", g.y(v).toFixed(1)); dot.setAttribute("visibility", "visible");
}

/**
 * Chips switch the chart without drawing the whole page again. Touching or dragging along the chart
 * puts a line at that moment and shows every value then; the page still scrolls up and down.
 */
function bindRunChart(el, s, series, track) {
  el.onclick = (e) => {
    const b = e.target.closest("[data-series]");
    if (!b) return;
    RunChart.series = b.dataset.series;
    for (const c of el.querySelectorAll("[data-series]")) c.classList.toggle("on", c === b);
    $("#runChartBody", el).innerHTML = runChartBody(s, series);
    if (RunChart.at) { placeScrub(el, RunChart.at); $("#runReadout", el).innerHTML = readoutAt(s, series, track, RunChart.at); }
  };
  const show = (e) => {
    const svg = e.target.closest && e.target.closest(".tchart"), g = RunChart.geo;
    if (!svg || !g) return;
    const px = e.clientX - svg.getBoundingClientRect().left;
    const t = g.start + Math.min(1, Math.max(0, (px - g.padL) / (g.W - g.padL))) * g.span;
    RunChart.at = t;
    placeScrub(el, t);
    markRunMap(t);
    $("#runReadout", el).innerHTML = readoutAt(s, series, track, t);
  };
  el.onpointerdown = (e) => { if (e.target.closest(".tchart")) { RunChart.drag = true; show(e); } };
  el.onpointermove = (e) => { if (RunChart.drag) show(e); };
  el.onpointerup = el.onpointercancel = () => { RunChart.drag = false; };
}

/** Pace colors for the route, slow to fast. */
const PACE_COLORS = ["#3d9be9", "#2fb35a", "#e6c619", "#f08c20", "#e5484d"];

/**
 * A pace color for each point of the route, slow (blue) to fast (red) compared with the rest of the
 * run, or null when there is too little to go on. The pace at each point is taken over about 150 m
 * around it, so GPS jitter does not make the line speckled. run-map.js draws a stretch of one color
 * as one line.
 */
function paceColors(p) {
  if (p.length < 20) return null;
  const d = [0];
  for (let i = 1; i < p.length; i++) d.push(d[i - 1] + haversine(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]));
  const pace = p.map((_, i) => {
    let a = i, b = i;
    while (a > 0 && d[i] - d[a] < 75) a--;
    while (b < p.length - 1 && d[b] - d[i] < 75) b++;
    return d[b] - d[a] > 20 ? (p[b][2] - p[a][2]) / (d[b] - d[a]) : null;
  });
  const known = pace.filter((x) => x != null).sort((x, y) => x - y);
  if (known.length < 20) return null;
  const q = (f) => known[Math.floor(f * (known.length - 1))], cuts = [q(0.2), q(0.4), q(0.6), q(0.8)];
  return pace.map((v) => (v == null ? PACE_COLORS[0] : PACE_COLORS[4 - cuts.filter((c) => v > c).length]));
}

function paceLegend() {
  return `<div class="pacelegend"><span>Slower</span>${PACE_COLORS.map((c) => `<i style="background:${c}"></i>`).join("")}<span>Faster</span></div>`;
}
