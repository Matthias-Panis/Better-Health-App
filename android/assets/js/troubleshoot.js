// Settings › Debug: for "why is something missing?". Per kind of data:
// can the app read it, which apps write it, and how much there is (last 30 days); then the sync.
// The raw numbers (record types, permissions, the device) are folded away, for bug reports.
"use strict";

/** [label, Health Connect record type, permission key] */
const CHECK_AREAS = [
  ["Steps", "StepsRecord", "steps"], ["Sleep", "SleepSessionRecord", "sleep"], ["Heart rate", "HeartRateRecord", "heart_rate"],
  ["Workouts", "ExerciseSessionRecord", "exercise"], ["Distance", "DistanceRecord", "distance"],
  ["Nutrition", "NutritionRecord", "nutrition"], ["VO2 max", "Vo2MaxRecord", "vo2_max"],
];

function renderCheck(el) {
  el.innerHTML = pageBar("Debug", "What Health Connect gives the app, last 30 days") +
    `<div class="card" id="checkAreas">${checkAreasHtml(Store.probe)}</div>` + `<div id="stepSources">${stepSourcesCard(Store.probe)}</div>` + checkSyncCard() + fpsCard() +
    `<div class="card"><details class="rawcheck"><summary>Details for a bug report</summary>
      <div id="probeCard"><div class="empty">Reading…</div></div>${permissionsCard()}${syncCard()}${appCard()}</details></div>` +
    `<div class="card"><div class="row"><button class="sec" id="hideDebug">Hide Debug</button></div>
      <div class="small mute" style="margin-top:8px">Tap the version under Settings 7 times to show it again.</div></div>`;
  Bridge.probe();
}

/** One row per kind of data: ✓ with its apps and count, no access, or nothing there. */
function checkAreasHtml(probe) {
  const p = Store.perms, perms = p && typeof p === "object" ? p : null;
  const rows = CHECK_AREAS.map(([label, type, perm]) => {
    const r = probe && !probe.note ? probe[type] : null, allowed = perms ? perms[perm] !== false : true;
    let state, cls;
    if (!allowed) { state = "No access: allow it in Health Connect"; cls = "bad"; }
    else if (r && r.error) { state = "Could not be read"; cls = "bad"; }
    else if (r && !r.count) { state = "Nothing in the last 30 days"; cls = "none"; }
    else if (r) { state = `${Object.keys(r.origins || {}).map((o) => sourceName([o])).join(", ") || "Read"} · ${fmtInt(r.count)}`; cls = "ok"; }
    else { state = p === "sample" ? "Sample data" : "Checking…"; cls = "none"; }
    return `<div class="chk ${cls}"><span class="chki">${cls === "ok" ? "✓" : cls === "bad" ? "!" : "–"}</span><b>${label}</b><span>${esc(state)}</span></div>`;
  }).join("");
  const past = perms && perms.history ? `<div class="small mute" style="margin-top:10px">Data from before you installed the app: ${perms.history === "granted" ? "allowed" : perms.history === "denied" ? "not allowed, so only the last 30 days are read" : "not available on this phone"}.</div>` : "";
  return `<h2 style="margin-bottom:6px">What the app can read</h2>${rows}${past}`;
}

/** The last sync, and whatever went wrong in it, in words. */
function checkSyncCard() {
  const d = Store.data, errs = d.errors || [];
  return `<div class="card"><h2>Sync</h2><div class="small mute" style="line-height:1.5">${d.lastSync ? `Last synced ${esc(fmtAgo(d.lastSync))}.` : "Not synced yet."}
    ${errs.length ? `<span style="color:var(--bad)">${errs.length === 1 ? "One kind of data" : `${errs.length} kinds of data`} could not be read; the details are below.</span>` : "Everything was read."}</div>
    <div class="row" style="margin-top:12px"><button class="sec" id="chkResync">Sync everything again</button></div></div>`;
}

function bindCheck(el) {
  const b = $("#chkResync", el);
  if (b) b.addEventListener("click", () => { syncNow(true); toast("Syncing everything…"); });
  bindFpsCard(el);
  $("#hideDebug", el).addEventListener("click", hideDebug);
}


/** Called with the probe result: the readable rows above, and one raw row per record type in the details. */
function onProbeResult(res) {
  Store.probe = res;
  console.log("probe " + JSON.stringify(res));
  const areas = $("#checkAreas");
  if (areas) areas.innerHTML = checkAreasHtml(res);
  const sources = $("#stepSources");
  if (sources) sources.innerHTML = stepSourcesCard(res);
  const card = $("#probeCard");
  if (!card) return;
  if (res.note) { card.innerHTML = `<div class="empty">${esc(res.note)}</div>`; return; }
  const rows = Object.keys(res).map((type) => {
    const r = res[type];
    if (r.error) return `<tr><td>${esc(type)}<br><span class="small" style="color:var(--bad)">${esc(r.error)}</span></td><td>–</td></tr>`;
    const origins = Object.keys(r.origins || {}).map((o) => `${esc(sourceName([o]))} ${r.origins[o]}`).join(", ");
    const extra = [r.samples ? `${fmtInt(r.samples)} samples` : "", r.avgSpanS ? `avg ${fmtDuration(r.avgSpanS)} each` : "", r.withRoute != null ? `${r.withRoute} with route` : ""].filter(Boolean).join(" · ");
    return `<tr><td>${esc(type.replace("Record", ""))}<br><span class="small mute">${origins || "no data"}${extra ? " · " + extra : ""}</span></td><td>${fmtInt(r.count)}</td></tr>`;
  }).join("");
  card.innerHTML = `<h3>Records</h3><table class="t">${rows}</table>`;
}

function permissionsCard() {
  const p = Store.perms;
  if (!p || typeof p !== "object") return "";
  const rows = Object.keys(p).map((k) => `<tr><td>${esc(k.replace(/_/g, " "))}</td><td style="color:${p[k] === true || p[k] === "granted" ? "var(--ok)" : "var(--bad)"}">${esc(String(p[k]))}</td></tr>`).join("");
  return `<h3>Access</h3><table class="t">${rows}</table>`;
}

function syncCard() {
  const d = Store.data;
  const errs = (d.errors || []).map((e) => `<div class="small" style="color:var(--bad)">${esc(e)}</div>`).join("");
  const share = d.lastShare ? `<div class="small mute" style="margin-top:6px">Last shared file: ${esc(d.lastShare.name || "?")} (${esc(d.lastShare.mime || "no type")}, ${fmtInt(d.lastShare.size)} characters)</div>` : "";
  return `<h3>Sync</h3><div class="small mute">${d.lastSync ? "Last sync " + fmtAgo(d.lastSync) : "Not synced yet"} · ${Object.keys(d.steps).length} days of steps · ${Object.keys(d.sleep).length} nights · ${Object.keys(d.exercise).length} workouts · ${Object.keys(d.nutrition).length} days of nutrition · ${Object.keys(d.routes).length} routes</div>${errs}${share}`;
}

function appCard() {
  const a = Bridge.appInfo();
  return `<h3>App</h3><div class="small mute">${esc(a.version || "")}${a.device ? " · " + esc(a.device) : ""}${a.sdk ? " · Android SDK " + a.sdk : ""}</div>`;
}

registerPage("pCheck", (el) => { renderCheck(el); bindCheck(el); });
