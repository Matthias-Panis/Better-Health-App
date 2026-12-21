// VO2 max estimated from your runs, for when the watch's own value is not in Health Connect
// (Samsung keeps it to itself). Per steady run of 20 minutes and 3 km or more (on
// shorter runs the heart rate is still climbing, so they look easier than they were):
//   oxygen use at that speed (Daniels and Gilbert's running equation, vo2AtSpeed in core/performance.ts;
//   the general ACSM equation came out about 25% higher than Samsung's VO2 max for the same runs)
//   effort as a share of your heart rate reserve:      f = (average − resting) / (max − resting)
//   VO2 max = 3.5 + (VO2 − 3.5) / f
// It is an estimate: it leans on the max heart rate in Settings, and on flat, steady running.
// The trend (vo2Estimates) is a weekly value over six weeks of runs, so it moves slowly.
"use strict";

/** Your resting heart rate around a date: the mean over the 30 days before it, or 60 without data. */
function restingAround(date) {
  const days = dateRange(date, 30).map(heartOn);
  return Math.round(heartMetric(days, "rest")) || 60;
}

/** The estimate for one run, or null when the run is too short, too easy or missing heart rate. */
function vo2OfRun(s) {
  if (!(s.type === 33 || s.type === 34) || !s.distance || !s.avgHr) return null;
  const min = (s.end - s.start) / 60000;
  if (min < 20 || s.distance < 3000) return null;
  const rest = restingAround(localDate(s.start)), max = Store.settings.maxHr;
  const f = (s.avgHr - rest) / (max - rest);
  if (f < 0.45 || f > 1) return null;
  const vo2 = vo2AtSpeed(s.distance / min);
  return 3.5 + (vo2 - 3.5) / f;
}

/**
 * One point a week, like a watch's VO2 max: the runs of the last six weeks, the highest and lowest
 * fifth left out (an odd hot day, a hilly or stop-start run), and the rest averaged. Fitness changes
 * over weeks, so the line moves slowly and one run hardly moves it.
 */
function vo2Estimates() {
  const runs = sessions().map((s) => ({ t: s.start, v: vo2OfRun(s) })).filter((x) => x.v);
  if (!runs.length) return [];
  const weeks = [...new Set(runs.map((r) => weekStart(localDate(r.t))))].sort();
  const out = [];
  for (const w of weeks) {
    const end = dayStartMs(addDays(w, 7)), from = dayStartMs(addDays(w, -35));
    const vals = runs.filter((r) => r.t >= from && r.t < end).map((r) => r.v).sort((a, b) => a - b);
    const cut = Math.floor(vals.length / 5), mid = vals.slice(cut, vals.length - cut);
    const last = runs.filter((r) => r.t < end).reduce((a, r) => Math.max(a, r.t), 0);
    out.push({ t: Math.min(last, Date.now()), value: Math.round((mid.reduce((a, v) => a + v, 0) / mid.length) * 10) / 10 });
  }
  return out;
}

/** Samsung's VO2 max when Health Connect has it, else the estimate: {points, estimated}. */
function vo2Points() {
  if (Store.data.vo2.length) return { points: Store.data.vo2, estimated: false };
  return { points: vo2Estimates(), estimated: true };
}

/**
 * The VO2 max line, as wide as the card: at least `minRange` points of scale (8 by default, so a
 * change of 1 looks like 1, not like a cliff; less when zoomed in), round values on the right, dates
 * spaced to fit, and the last value marked. `from` and `to` set the time shown (default: all the
 * points); the line runs on past the edges, clipped. Each shown point is in the svg (.vp) for reading.
 */
function vo2Chart(points, { from, to, minRange = 8 } = {}) {
  if (points.length < 2) return `<div class="empty">Not enough runs yet for a trend.</div>`;
  const W = Math.max(240, window.innerWidth - 24 - 36), H = 150, padL = 4, padR = 30, padB = 20, padT = 8, plotR = W - padR - 6;
  const t0 = from || points[0].t, t1 = to || Math.max(points[points.length - 1].t, from ? Date.now() : 0);
  const inView = points.filter((p) => p.t >= t0 && p.t <= t1), shown = inView.length ? inView : points;
  let lo = Math.min(...shown.map((p) => p.value)), hi = Math.max(...shown.map((p) => p.value));
  if (hi - lo < minRange) { const mid = (hi + lo) / 2; lo = mid - minRange / 2; hi = mid + minRange / 2; }
  const ticks = chartTicks(lo, hi, false), a = ticks[0], b = ticks[ticks.length - 1];
  const x = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (plotR - padL);
  const y = (v) => padT + (1 - (v - a) / (b - a)) * (H - padT - padB);
  const first = Math.max(0, points.findIndex((p) => p.t >= t0) - 1), lastIn = points.findIndex((p) => p.t > t1);
  const drawn = points.slice(first, lastIn < 0 ? points.length : lastIn + 1);
  const line = drawn.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const grid = ticks.map((v) => `<line x1="${padL}" x2="${W - padR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/><text x="${W - padR + 6}" y="${(y(v) + 4).toFixed(1)}">${v}</text>`).join("");
  const last = points[points.length - 1], clip = `vclip${++vo2Chart.n}`;
  const dots = inView.map((p) => `<circle class="vp" cx="${x(p.t).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="0" data-t="${p.t}" data-v="${p.value}"/>`).join("");
  return `<svg class="tchart vo2chart" width="${W}" height="${H}" role="img" aria-label="VO2 max over time">
    <clipPath id="${clip}"><rect x="${padL}" y="0" width="${plotR - padL + 6}" height="${H}"/></clipPath>${grid}
    <g clip-path="url(#${clip})"><path d="${line}" fill="none" stroke="var(--tealtx)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    ${last.t >= t0 && last.t <= t1 ? `<circle cx="${x(last.t).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="4.5" fill="var(--tealtx)"/>` : ""}</g>
    ${vo2TimeLabels(t0, t1, x, H)}${dots}
    <line class="scrub" y1="${padT}" y2="${H - padB}" visibility="hidden"/><circle class="scrubdot" r="5" fill="var(--tealtx)" visibility="hidden"/></svg>`;
}
vo2Chart.n = 0;

/** Month names under a long stretch (a few, evenly), day and month under a short one. */
function vo2TimeLabels(t0, t1, x, H) {
  const days = (t1 - t0) / DAY_MS, label = (t, text) => `<text x="${x(t).toFixed(1)}" y="${H - 4}" text-anchor="middle">${text}</text>`;
  let out = "";
  if (days <= 75) {
    const on = days <= 35 ? [1, 8, 15, 22] : [1, 15], d = new Date(t0); d.setHours(12, 0, 0, 0);
    for (; d.getTime() < t1; d.setDate(d.getDate() + 1)) {
      if (on.includes(d.getDate()) && d.getTime() > t0) out += label(d.getTime(), `${d.getDate()} ${MONTHS_LONG[d.getMonth()].slice(0, 3)}`);
    }
    return out;
  }
  const span = Math.round(days / 30), every = Math.max(1, Math.round(span / 4)), d = new Date(t0);
  d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() + 1);
  for (let k = 0; d.getTime() < t1; k++, d.setMonth(d.getMonth() + 1)) {
    if (k % every) continue;
    out += label(d.getTime(), `${MONTHS_LONG[d.getMonth()].slice(0, 3)}${d.getMonth() === 0 && span > 4 ? " " + d.getFullYear() : ""}`);
  }
  return out;
}
