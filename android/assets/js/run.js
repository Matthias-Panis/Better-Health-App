// One workout: the route on a map (from a shared GPX), then its numbers (run-cards.js).
// Samples (speed, heart rate) are read from Health Connect when the page opens.
"use strict";

const RunView = { id: null };

function renderRun(el, opts) {
  if (opts.id) RunView.id = opts.id;
  const s = Store.data.exercise[RunView.id];
  if (!s) { el.innerHTML = pageBar("Workout") + `<div class="card"><div class="empty">This workout is no longer in Health Connect.</div></div>`; return; }
  const detail = Store.details[s.id];
  const route = Store.data.routes[s.id];
  const track = runTrack(s, detail, route), series = runSeries(s, detail, route, track);
  el.innerHTML = pageBar(s.title || runTitle(s), `${fmtDay(localDate(s.start))} · ${fmtClock(s.start)} · ${sourceName([s.origin])}`) +
    (route ? routeMap(route) : routeHint(s)) + runHero(s) + runRecordNote(s) + runTiles(s, route, track, detail) + runCompareCard(s) +
    runChartCard(s, series) + splitsCard(s, track, detail) + zonesCard(s, detail, route) + weatherCard(s, route);
  bindRunChart(el, s, series, track);
  bindWeatherAsk(el);
  if (route) bindRunMap(el);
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

function routeHint(s) {
  if (!isDistanceSport(s.type) || s.type === 34) return "";
  return `<div class="note" style="margin-top:14px"><span><b>No route yet.</b> In Samsung Health, open this workout, tap share and pick GPX, then choose Better Health. The map appears here.</span></div>`;
}

/** Samples arrived for a workout: keep them and redraw if it is on screen. */
function onRunDetail(res) {
  Store.details[res.id] = res;
  const s = Store.data.exercise[res.id];
  const filled = !!(s && fillTotals(s, res, Store.data.routes[s.id]));
  if (filled) saveData();
  if (current() === "pRun" && RunView.id === res.id) renderRun(document.getElementById("pRun"), {});
  doneBackfill(res.id, filled);
}

// ------------------------------------------------------------------ adding a GPX route

/** A shared GPX waiting for a sync, when its workout was not in the app yet. */
const PendingGpx = { shared: null };

/**
 * A file was shared to the app: if it is a GPX track, attach it to the workout at that time. Shared
 * right after the run, the workout is often not synced yet: then it syncs first and tries again (retry).
 */
function addSharedGpx(shared, retry) {
  Store.data.lastShare = { name: shared.name, mime: shared.mime, size: (shared.text || "").length, t: Date.now() };
  saveData();
  if (!/<gpx[\s>]/i.test(shared.text || "")) { toast("That file is not a GPX route"); return; }
  const g = parseGpx(shared.text);
  const pts = g.points.filter((p) => Number.isFinite(p.t));
  if (pts.length < 2) { toast("The GPX file has no timed points"); return; }
  const s = matchSession(pts, Object.values(Store.data.exercise));
  if (!s && !retry && isConnected(Store.perms) && Store.perms !== "sample") {
    PendingGpx.shared = shared;
    toast("Syncing to find the workout of this route…");
    syncNow(); // does nothing while a sync is underway: its result is used instead
    return;
  }
  if (!s) { toast("No workout found at the time of this route. Check it is in Samsung Health, then share it again."); return; }
  Store.data.routes[s.id] = { name: g.name, pts: thin(pts, 5000).map((p) => [p.lat, p.lon, p.t, p.ele ?? null, p.hr ?? null]) };
  saveData();
  toast("Route added");
  openPage("pRun", { id: s.id });
}

/** After a sync: a GPX that was waiting for its workout gets another try. */
function retryPendingGpx() {
  const shared = PendingGpx.shared;
  PendingGpx.shared = null;
  if (shared) addSharedGpx(shared, true);
}

/** Browser preview only: give the latest run a sample route so the map can be seen. */
function attachSampleRoute() {
  const run = sessions().find((s) => s.type === 33);
  if (!run || Store.data.routes[run.id]) return;
  const g = parseGpx(Sample.gpx(run));
  Store.data.routes[run.id] = { name: g.name, pts: g.points.map((p) => [p.lat, p.lon, p.t, p.ele ?? null, null]) };
}

registerPage("pRun", renderRun);
