// VO2 max estimated from your runs, for when the watch's own value is not in Health Connect
// (Samsung keeps it to itself). Per steady run of 15 minutes or more:
//   oxygen use at that speed (ACSM running equation):  VO2 = 3.5 + 0.2 × metres a minute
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
  if (min < 15 || s.distance < 2000) return null;
  const rest = restingAround(localDate(s.start)), max = Store.settings.maxHr;
  const f = (s.avgHr - rest) / (max - rest);
  if (f < 0.45 || f > 1) return null;
  const vo2 = 3.5 + 0.2 * (s.distance / min);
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
 * The VO2 max line over the year: at least 8 points of scale (so a change of 1 looks like 1, not
 * like a cliff), round values on the side, a month name every few months, and the last value marked.
 */
function vo2Chart(points) {
  if (points.length < 2) return `<div class="empty">Not enough runs yet for a trend.</div>`;
  const W = Math.min(window.innerWidth, 480) - 24 - 36, H = 140, padL = 28, padB = 20, padT = 8;
  let lo = Math.min(...points.map((p) => p.value)), hi = Math.max(...points.map((p) => p.value));
  if (hi - lo < 8) { const mid = (hi + lo) / 2; lo = mid - 4; hi = mid + 4; }
  const ticks = chartTicks(lo, hi, false), a = ticks[0], b = ticks[ticks.length - 1];
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const x = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - 6);
  const y = (v) => padT + (1 - (v - a) / (b - a)) * (H - padT - padB);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const grid = ticks.map((v) => `<line x1="${padL}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/><text x="0" y="${(y(v) + 4).toFixed(1)}">${v}</text>`).join("");
  let months = "";
  const d = new Date(t0); d.setDate(1); d.setMonth(d.getMonth() + 1);
  for (let k = 0; d.getTime() < t1; k++, d.setMonth(d.getMonth() + 1)) {
    if (k % 3) continue;
    months += `<text x="${x(d.getTime()).toFixed(1)}" y="${H - 4}" text-anchor="middle">${MONTHS_LONG[d.getMonth()].slice(0, 3)}${d.getMonth() === 0 ? " " + d.getFullYear() : ""}</text>`;
  }
  const last = points[points.length - 1];
  return `<svg class="tchart" width="${W}" height="${H}" role="img" aria-label="VO2 max over the last 12 months">${grid}
    <path d="${line}" fill="none" stroke="var(--tealtx)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(last.t).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="4.5" fill="var(--tealtx)"/>${months}</svg>`;
}
