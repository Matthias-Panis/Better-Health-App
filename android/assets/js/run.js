// One workout: the route on a map (from a shared GPX), key numbers, km splits and heart rate zones.
// Samples (speed, heart rate) are read from Health Connect when the page opens.
"use strict";

const RunView = { id: null };

function renderRun(el, opts) {
  if (opts.id) RunView.id = opts.id;
  const s = Store.data.exercise[RunView.id];
  if (!s) { el.innerHTML = pageBar("Workout") + `<div class="card"><div class="empty">This workout is no longer in Health Connect.</div></div>`; return; }
  const detail = Store.details[s.id];
  const route = Store.data.routes[s.id];
  const track = runTrack(s, detail, route);
  el.innerHTML = pageBar(s.title || runTitle(s), `${fmtDay(localDate(s.start))} · ${fmtClock(s.start)} · ${sourceName([s.origin])}`) +
    (route ? routeMap(route) : routeHint(s)) + runStats(s, route) + splitsCard(s, track, detail) + zonesCard(detail, route) + bestNote(s, track);
  if (!detail) Bridge.session(s.id, s.start, s.end, s);
}

/** "Evening run", "Morning walk", ... */
function runTitle(s) {
  const h = new Date(s.start).getHours();
  const part = h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
  return `${part} ${exerciseName(s.type).toLowerCase()}`;
}

/** Distance over time: from the GPX when there is one, else from Health Connect speed samples. */
function runTrack(s, detail, route) {
  if (route) return withDistance(route.pts.map(([lat, lon, t]) => ({ lat, lon, t })));
  if (detail && detail.speed && detail.speed.length > 10) return distanceFromSpeed(detail.speed.map(([t, v]) => ({ t, v })));
  if (detail && detail.dist && detail.dist.length > 3) {
    let d = 0;
    const out = [{ t: detail.dist[0][0], d: 0 }];
    for (const [, end, m] of [...detail.dist].sort((a, b) => a[0] - b[0])) { d += m; out.push({ t: end, d }); }
    return out;
  }
  return [];
}

/** Heart rate samples: Health Connect first, GPX heart rate as a fallback. */
function runHr(detail, route) {
  if (detail && detail.hr && detail.hr.length) return detail.hr.map(([t, bpm]) => ({ t, bpm }));
  if (route) return route.pts.filter((p) => p[4]).map((p) => ({ t: p[2], bpm: p[4] }));
  return [];
}

function routeMap(route) {
  const W = Math.min(window.innerWidth, 480) - 24, H = 240;
  const v = fitView(route.pts.map(([lat, lon]) => ({ lat, lon })), W, H, 22);
  if (!v) return "";
  const tiles = v.tiles.map((t) => `<img alt="" src="https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png" style="left:${t.left.toFixed(1)}px;top:${t.top.toFixed(1)}px">`).join("");
  const pts = thin(route.pts, 800).map(([lat, lon]) => v.project(lat, lon));
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1];
  return `<div class="map">${tiles}<svg width="${W}" height="${H}" role="img" aria-label="Map of the route">
    <path d="${d}" fill="none" style="stroke:var(--teal)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${ex}" cy="${ey}" r="6" fill="#a8174a" stroke="#fff" stroke-width="2.5"/>
    <circle cx="${sx}" cy="${sy}" r="7" fill="#2f8a4f" stroke="#fff" stroke-width="3"/></svg>
    <span class="chip">Route from GPX</span><span class="attr">© OpenStreetMap contributors</span></div>`;
}

function routeHint(s) {
  if (!isDistanceSport(s.type) || s.type === 34) return "";
  return `<div class="note" style="margin-top:14px"><span><b>No route yet.</b> In Samsung Health, open this workout, tap share and pick GPX, then choose Better Health. The map appears here.</span></div>`;
}

function runStats(s, route) {
  const dur = (s.end - s.start) / 1000;
  const dist = s.distance && isDistanceSport(s.type);
  const cell = (label, val, unit, teal) => `<div class="st"><small>${label}</small><b class="num" ${teal ? 'style="color:var(--tealtx)"' : ""}>${val}${unit ? ` <span>${unit}</span>` : ""}</b></div>`;
  const cells = [];
  if (dist) cells.push(cell("Distance", fmtKm(s.distance), "km"));
  cells.push(cell("Time", fmtDuration(dur)));
  if (dist) cells.push(cell("Avg pace", fmtPace(dur / (s.distance / 1000)), "/km", true));
  if (s.avgHr) cells.push(cell("Avg heart rate", Math.round(s.avgHr), "bpm"));
  if (s.maxHr) cells.push(cell("Max heart rate", Math.round(s.maxHr), "bpm"));
  if (s.kcal) cells.push(cell("Calories", fmtInt(s.kcal), "kcal"));
  if (route) {
    const gain = elevationGain(route.pts.map(([, , t, ele]) => ({ t, ele })));
    if (gain > 0) cells.push(cell("Elevation", "+" + Math.round(gain), "m"));
  }
  return `<div class="grid3" style="margin:10px 12px 0">${cells.join("")}</div>`;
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
    <i style="width:${width(x.paceSPerKm).toFixed(0)}%"></i><b>${fmtPace(x.paceSPerKm)}</b><span class="mute">${x.avgHr ? Math.round(x.avgHr) : ""}</span></div>`).join("");
  return `<div class="card" style="padding-bottom:12px"><div class="head" style="margin-bottom:6px"><h2>Splits</h2><span class="small mute">Pace · heart rate</span></div>${rows}${splitNote(full)}</div>`;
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

function zonesCard(detail, route) {
  const hr = runHr(detail, route);
  if (hr.length < 10) return "";
  const z = hrZones(hr, Store.settings.maxHr);
  const colors = ["#b9dfe1", "#5fb7bd", "var(--teal)", "var(--warn)", "var(--claret)"];
  const names = ["Easy", "Aerobic", "Tempo", "Threshold", "Max"];
  return `<div class="card"><h2 style="margin-bottom:10px">Heart rate zones</h2>
    <div class="zones" aria-label="Time per heart rate zone">${z.map((f, i) => `<i style="width:${(f * 100).toFixed(1)}%;background:${colors[i]}"></i>`).join("")}</div>
    <div class="zl">${z.map((f, i) => `<div><b class="num">${Math.round(f * 100)}%</b>${names[i]}</div>`).join("")}</div>
    <div class="small mute" style="margin-top:8px">Zones by share of your max heart rate (${Store.settings.maxHr} bpm, change it in Settings).</div></div>`;
}

function bestNote(s, track) {
  if (!(s.type === 33 || s.type === 34) || !track.length) return "";
  const b5 = bestEffort(track, 5000), b1 = bestEffort(track, 1000);
  if (!b1) return "";
  return `<div class="note teal"><span><b>Fastest in this run:</b> 1 km in ${fmtDuration(b1)}${b5 ? `, 5 km in ${fmtDuration(b5)}` : ""}.</span></div>`;
}

/** Samples arrived for a workout: keep them and redraw if it is on screen. */
function onRunDetail(res) {
  Store.details[res.id] = res;
  if (current() === "pRun" && RunView.id === res.id) renderRun(document.getElementById("pRun"), {});
}

// ------------------------------------------------------------------ adding a GPX route

/** A file was shared to the app: if it is a GPX track, attach it to the workout at that time. */
function addSharedGpx(shared) {
  Store.data.lastShare = { name: shared.name, mime: shared.mime, size: (shared.text || "").length, t: Date.now() };
  saveData();
  if (!/<gpx[\s>]/i.test(shared.text || "")) { toast("That file is not a GPX route"); return; }
  const g = parseGpx(shared.text);
  const pts = g.points.filter((p) => Number.isFinite(p.t));
  if (pts.length < 2) { toast("The GPX file has no timed points"); return; }
  const s = matchSession(pts, Object.values(Store.data.exercise));
  if (!s) { toast("No workout found at the time of this route. Sync first, then share it again."); return; }
  Store.data.routes[s.id] = { name: g.name, pts: thin(pts, 5000).map((p) => [p.lat, p.lon, p.t, p.ele ?? null, p.hr ?? null]) };
  saveData();
  toast("Route added");
  openPage("pRun", { id: s.id });
}

/** Browser preview only: give the latest run a sample route so the map can be seen. */
function attachSampleRoute() {
  const run = sessions().find((s) => s.type === 33);
  if (!run || Store.data.routes[run.id]) return;
  const g = parseGpx(Sample.gpx(run));
  Store.data.routes[run.id] = { name: g.name, pts: g.points.map((p) => [p.lat, p.lon, p.t, p.ele ?? null, null]) };
}

registerPage("pRun", renderRun);
