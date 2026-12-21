// The numbers of one workout (run.js draws the page): the three main numbers on top, tiles for
// heart rate, calories, climb and fastest stretch, the km splits and the time in each heart rate zone.
"use strict";

/**
 * When Health Connect's totals for a workout did not arrive (distance, heart rate, calories), work
 * them out from its samples and keep them, so the list, records and VO2 max have them too.
 * Returns true when something was added.
 */
function fillTotals(s, detail, route) {
  let added = false;
  const set = (k, v) => { if (!s[k] && v > 0) { s[k] = v; added = true; } };
  if (isDistanceSport(s.type)) {
    const track = runTrack(s, detail, route);
    set("distance", track.length ? track[track.length - 1].d : 0);
  }
  const hr = runHr(detail, route).map((x) => x.bpm);
  if (hr.length > 10) { set("avgHr", hr.reduce((a, b) => a + b, 0) / hr.length); set("maxHr", Math.max(...hr)); }
  set("kcal", overlapSum(detail.kcal, s.start, s.end));
  return added;
}

/** The sum of [start, end, value] records over start..end, a record that sticks out counted for the part inside. */
function overlapSum(recs, start, end) {
  let sum = 0;
  for (const [a, b, v] of recs || []) {
    const inside = Math.min(b, end) - Math.max(a, start);
    if (inside > 0) sum += b > a ? (v * inside) / (b - a) : v;
  }
  return sum;
}

/** Distance, time and pace, big, in one card. Without a distance: time only. */
function runHero(s) {
  const dur = (s.end - s.start) / 1000, dist = s.distance && isDistanceSport(s.type);
  const big = (label, val, unit, cls) => `<div><div class="k">${label}</div><div class="n num ${cls || ""}">${val}${unit ? `<span class="u">${unit}</span>` : ""}</div></div>`;
  const cells = dist ? [big("Distance", fmtKm(s.distance), "km"), big("Time", fmtDuration(dur)), big("Pace", fmtPace(dur / (s.distance / 1000)), "/km", "teal")]
    : [big("Time", fmtDuration(dur))];
  return `<div class="card runhero">${cells.join("")}</div>`;
}

/** "Record: Longest run, Fastest 10 km+" when this run holds one of your records. */
function runRecordNote(s) {
  const labels = allRecordHolders()[s.id];
  if (!labels) return "";
  return `<button class="note recnote" data-open="pRecords">${icon("trophy")}<span><b>${labels.length === 1 ? "A record" : `${labels.length} records`}:</b> ${esc(labels.join(", "))}.</span></button>`;
}

/** Heart rate, calories, climb and the fastest 1 and 5 km, as tiles. */
function runTiles(s, route, track, detail) {
  const tiles = [];
  if (s.avgHr) tiles.push(statTile("Heart rate", Math.round(s.avgHr), "bpm avg", s.maxHr ? `max ${Math.round(s.maxHr)} bpm` : ""));
  if (s.kcal) tiles.push(statTile("Calories", fmtInt(s.kcal), "kcal", ""));
  const vo2 = vo2OfRun(s); // also with Samsung's VO2 max: it updates only now and then, this shows the run itself
  if (vo2) tiles.push(statTile("VO2 max", vo2.toFixed(1), "", "estimate from this run"));
  const cad = runCadence(s, detail);
  if (cad) tiles.push(statTile("Cadence", Math.round(cad.spm), "spm", cad.steps ? `${fmtInt(cad.steps)} steps` : ""));
  const gain = runClimb(route, detail);
  if (gain > 0) tiles.push(statTile("Climb", "+" + Math.round(gain), "m"));
  if ((s.type === 33 || s.type === 34) && track.length) {
    const b1 = bestEffort(track, 1000), b5 = bestEffort(track, 5000);
    if (b1) tiles.push(statTile("Fastest 1 km", fmtDuration(b1), "", b5 ? `5 km in ${fmtDuration(b5)}` : ""));
  }
  return tiles.length ? `<div class="stack-pad">${statGrid(tiles)}</div>` : "";
}

function splitsCard(s, track, detail) {
  if (!isDistanceSport(s.type)) return "";
  if (!track.length) {
    return `<div class="card"><h2>Splits</h2><div class="empty">${detail ? "Health Connect has no speed details for this workout. Add the GPX route for splits." : "Loading…"}</div></div>`;
  }
  const sp = splits(track, runHr(detail, Store.data.routes[s.id]));
  if (!sp.length) return "";
  const full = sp.filter((x) => !x.partial);
  const fastest = Math.min(...full.map((x) => x.paceSPerKm));
  const slowest = Math.max(...sp.map((x) => x.paceSPerKm));
  const width = (p) => Math.max(8, Math.min(100, 100 - ((p - fastest) / Math.max(1, slowest - fastest + 20)) * 80));
  const rows = sp.map((x) => `<div class="sp num ${!x.partial && x.paceSPerKm === fastest ? "best" : ""}"><span class="mute">${x.partial ? (x.distanceM / 1000).toFixed(2) : x.index}</span>
    <i style="width:${width(x.paceSPerKm).toFixed(0)}%;background:var(--z${zoneOf(x.avgHr) + 1})"></i><b>${fmtPace(x.paceSPerKm)}</b><span class="mute">${x.avgHr ? Math.round(x.avgHr) : ""}</span></div>`).join("");
  return `<div class="card" style="padding-bottom:12px"><div class="head" style="margin-bottom:6px"><h2>Splits</h2><span class="small mute">km · pace · bpm</span></div>${rows}${splitNote(full)}
    <div class="small mute" style="margin-top:4px">Bar color: the heart rate zone of that km.</div></div>`;
}

/** "Negative split: the second half was 14 s/km faster." */
function splitNote(full) {
  if (full.length < 4) return "";
  const half = Math.floor(full.length / 2);
  const avg = (xs) => xs.reduce((a, x) => a + x.paceSPerKm, 0) / xs.length;
  const diff = Math.round(avg(full.slice(0, half)) - avg(full.slice(full.length - half)));
  if (Math.abs(diff) < 3) return `<div class="small mute" style="margin-top:6px">Even pacing from start to finish.</div>`;
  return `<div class="small mute" style="margin-top:6px">${diff > 0 ? `Negative split: the second half was ${diff} s/km faster.` : `The second half was ${-diff} s/km slower.`}</div>`;
}

/** The zone (0 to 4) of a heart rate, by share of your max heart rate. */
function zoneOf(bpm) {
  const p = (bpm || 0) / Store.settings.maxHr;
  return ZONES.findIndex((z) => p < z.to) < 0 ? 4 : ZONES.findIndex((z) => p < z.to);
}

const ZONES = [
  { name: "Easy", from: 0, to: 0.6, color: "var(--z1)" }, // colors in style.css: a scale in Colorful,
  { name: "Aerobic", from: 0.6, to: 0.7, color: "var(--z2)" }, // shades of the phone's accent in Android
  { name: "Tempo", from: 0.7, to: 0.8, color: "var(--z3)" },
  { name: "Threshold", from: 0.8, to: 0.9, color: "var(--z4)" },
  { name: "Max", from: 0.9, to: 1, color: "var(--z5)" },
];

/** Time in each zone, hardest on top: the zone, its bpm, a bar as long as the time, and the time. */
function zonesCard(s, detail, route) {
  const hr = runHr(detail, route);
  if (hr.length < 10) return "";
  const max = Store.settings.maxHr, share = hrZones(hr, max), dur = (s.end - s.start) / 1000;
  const secs = share.map((f) => f * dur), longest = Math.max(...secs);
  const bpm = (z) => z.from === 0 ? `under ${Math.round(z.to * max)}` : z.to === 1 ? `${Math.round(z.from * max)}+` : `${Math.round(z.from * max)}–${Math.round(z.to * max)}`;
  const rows = ZONES.map((z, i) => ({ z, i, t: secs[i] })).reverse().map(({ z, i, t }) => `<div class="zrow ${t ? "" : "none"}">
      <div class="zname"><em style="background:${z.color}">${i + 1}</em><div><b>${z.name}</b><small class="num">${bpm(z)} bpm</small></div></div>
      <div class="zbar"><i style="width:${longest ? ((t / longest) * 100).toFixed(1) : 0}%;background:${z.color}"></i></div>
      <b class="num ztime">${t >= 30 ? fmtDuration(t) : "–"}</b></div>`).join("");
  return `<div class="card"><div class="head" style="margin-bottom:8px"><h2>Heart rate zones</h2><span class="small mute">time in zone</span></div>${rows}
    <div class="small mute" style="margin-top:8px">From your max heart rate of ${max} bpm, set in Settings.</div></div>`;
}
