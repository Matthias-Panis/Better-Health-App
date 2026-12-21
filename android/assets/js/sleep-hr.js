// Sleep: heart rate through the night. Per 10 minutes a pill from the lowest to the highest
// reading, a line through the averages, and the night's average and lowest under it.
// The readings are read from Health Connect once per night, when the night is opened.
"use strict";

const NightHr = {}; // wake-up date -> [{t, bpm}], or null while reading

const NIGHT_BUCKET_MS = 10 * MIN_MS;

/** The card, filled in once the readings are in. */
function nightHrCard(date) {
  return `<div class="card"><div class="head"><h2>Heart rate</h2><span class="small mute">through the night</span></div>
    <div id="nightHr" style="margin-top:8px">${nightHrBody(date)}</div></div>`;
}

function nightHrBody(date) {
  const hr = NightHr[date];
  if (hr === undefined || hr === null) return `<div class="empty">Reading heart rate…</div>`;
  if (!hr.length) return `<div class="empty">No heart rate this night (it needs the watch).</div>`;
  const low = hr.reduce((a, b) => (b.bpm < a.bpm ? b : a));
  const avg = Math.round(hr.reduce((a, b) => a + b.bpm, 0) / hr.length);
  return nightHrChart(hr) +
    `<div class="glegend" style="margin:8px 0 2px"><span class="rangesw mutesw"></span>Lowest to highest<i class="hrl"></i>Average</div>
    ${statGrid([statTile("Average", avg, "bpm"), statTile("Lowest", low.bpm, "bpm", `at ${fmtClock(low.t)}`, "down")])}`;
}

/** Readings grouped per 10 minutes: [{t, min, max, avg}], oldest first. */
function nightBuckets(hr) {
  const map = new Map();
  for (const x of hr) {
    const k = Math.floor(x.t / NIGHT_BUCKET_MS) * NIGHT_BUCKET_MS;
    const b = map.get(k) || { t: k, min: x.bpm, max: x.bpm, sum: 0, n: 0 };
    b.min = Math.min(b.min, x.bpm); b.max = Math.max(b.max, x.bpm); b.sum += x.bpm; b.n++;
    map.set(k, b);
  }
  return [...map.values()].sort((a, b) => a.t - b.t).map((b) => ({ t: b.t, min: b.min, max: b.max, avg: b.sum / b.n }));
}

/** Pills and the average line on a scale from 0, as the other heart rate charts. */
function nightHrChart(hr) {
  const H = 130, buckets = nightBuckets(hr);
  const t0 = buckets[0].t, t1 = buckets[buckets.length - 1].t + NIGHT_BUCKET_MS, span = t1 - t0;
  const top = Math.max(60, Math.ceil((Math.max(...buckets.map((b) => b.max)) * 1.1) / 10) * 10);
  const y = (v) => (Math.max(0, Math.min(top, v)) / top) * H;
  const x = (t) => ((t - t0) / span) * 100; // percent of the width
  const w = (NIGHT_BUCKET_MS / span) * 100;
  const pills = buckets.map((b) => {
    const h0 = y(b.min), ph = Math.max(4, y(b.max) - h0);
    return `<i style="left:${(x(b.t) + w * 0.2).toFixed(2)}%;width:${(w * 0.6).toFixed(2)}%;bottom:${Math.min(h0, H - ph).toFixed(1)}px;height:${ph.toFixed(1)}px"></i>`;
  }).join("");
  const line = buckets.map((b, i) => `${i ? "L" : "M"}${(x(b.t) + w / 2).toFixed(2)} ${(H - y(b.avg)).toFixed(1)}`).join("");
  const ticks = [0, ...niceTicks(0, top)].map((v) => `<div class="tick${v === 0 ? " zero" : ""}" style="bottom:${y(v)}px"><span class="num">${v}</span></div>`).join("");
  const labels = [0, 1 / 3, 2 / 3].map((f) => `<span style="left:${f * 100}%">${fmtClock(t0 + f * span)}</span>`).join("") +
    `<span style="right:0">${fmtClock(t1)}</span>`;
  return `<div class="hranges nighthr" style="height:${H}px">${ticks}<div class="npills">${pills}</div>
    <svg viewBox="0 0 100 ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${line}"/></svg></div>
    <div class="hlabels">${labels}</div>`;
}

/** Reads the night's readings once. */
function requestNightHr(date, s) {
  if (NightHr[date] !== undefined) return;
  NightHr[date] = null;
  Bridge.session("sleep:" + date, s.start, s.end, { start: s.start, end: s.end, distance: 0 });
}

/** Called from main.js when the samples of a "sleep:<date>" request arrive. */
function onSleepHr(date, res) {
  NightHr[date] = (res.hr || []).map(([t, bpm]) => ({ t, bpm }));
  const el = $("#nightHr");
  if (current() === "pSleep" && SleepView.date === date && el) el.innerHTML = nightHrBody(date);
}
