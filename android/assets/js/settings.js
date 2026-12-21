// Settings (goals and targets, Health Connect) and the Data check page, which shows exactly what
// Health Connect holds and from which apps.
"use strict";

const GOAL_FIELDS = [
  ["stepGoal", "Steps per day", "", 1000, 50000],
  ["kcal", "Calories", "kcal per day", 800, 6000],
  ["protein", "Protein", "grams per day", 10, 400],
  ["carbs", "Carbs", "grams per day", 10, 800],
  ["fat", "Fat", "grams per day", 10, 300],
  ["sleepTargetMin", "Sleep you need", "minutes per night (450 = 7 h 30 m)", 240, 660],
  ["maxHr", "Max heart rate", "bpm, for heart rate zones", 120, 230],
];

function renderSettings(el) {
  el.innerHTML = tabBar("Settings") + colorsCard() + goalsCard() + weatherSettingCard() + stravaSettingsCard() + healthCard() +
    `<div class="card" style="padding:4px 16px"><button class="nav" data-open="pCheck">${icon("check")}Data check</button></div>`;
  bindColorChips(el);
  bindGoalInputs(el);
  bindWeatherSetting(el);
  bindStravaSettings(el);
  bindHealthButtons(el);
}

/** Colorful (a color per area) or Android (the phone's accent everywhere). */
function colorsCard() {
  const b = (t, label) => `<button data-theme-pick="${t}" class="${Store.settings.theme === t ? "on" : ""}">${label}</button>`;
  return `<div class="card"><h2>Colors</h2><div class="small mute" style="margin-top:2px">Menus use your phone's accent color. Colorful also gives steps, food, sleep and activity each their own color.</div>
    <div class="chips" style="margin:12px 0 0">${b("color", "Colorful")}${b("android", "Android")}</div></div>`;
}

function bindColorChips(el) {
  for (const b of el.querySelectorAll("[data-theme-pick]")) {
    b.addEventListener("click", () => { Store.settings.theme = b.dataset.themePick; saveSettings(); applyThemeColors(); renderSettings(el); });
  }
}

function goalsCard() {
  const s = Store.settings;
  const rows = GOAL_FIELDS.map(([key, label, sub, min, max]) => `<div class="field"><label for="g_${key}">${label}${sub ? `<small>${sub}</small>` : ""}</label>
    <input id="g_${key}" data-goal="${key}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${s[key]}"></div>`).join("");
  return `<div class="card"><h2 style="margin-bottom:6px">Goals and targets</h2>${rows}</div>`;
}

function bindGoalInputs(el) {
  for (const inp of el.querySelectorAll("[data-goal]")) {
    inp.addEventListener("change", () => {
      const f = GOAL_FIELDS.find((x) => x[0] === inp.dataset.goal);
      const v = Math.round(Number(inp.value));
      if (!Number.isFinite(v) || v < f[3] || v > f[4]) { inp.value = Store.settings[f[0]]; toast(`Between ${f[3]} and ${f[4]}`); return; }
      Store.settings[f[0]] = v;
      saveSettings();
      toast("Saved");
    });
  }
}

function healthCard() {
  const p = Store.perms;
  let status = "Connected";
  if (p === "sample") status = "Sample data (browser preview)";
  else if (p === "unsupported") status = "Needs Android 14 or newer";
  else if (!isConnected(p)) status = "Not connected";
  else if (p.history !== "granted") status = "Connected, last 30 days only (allow past data for more)";
  return `<div class="card"><h2>Health Connect</h2><p class="small mute" style="margin:4px 0 0">${esc(status)}</p>
    <div class="row" style="margin-top:12px"><button class="sec" id="hcConnect">Allow access</button><button class="sec" id="hcSettings">Open Health Connect</button>
    <button class="sec" id="hcResync">Sync everything again</button></div></div>`;
}

function bindHealthButtons(el) {
  $("#hcConnect", el).addEventListener("click", () => Bridge.connect());
  $("#hcSettings", el).addEventListener("click", () => Bridge.openHealthSettings());
  $("#hcResync", el).addEventListener("click", () => { syncNow(true); toast("Syncing everything…"); });
}

// ------------------------------------------------------------------ data check

function renderCheck(el) {
  el.innerHTML = pageBar("Data check", "What Health Connect holds, last 30 days") +
    `<div class="card" id="probeCard"><div class="empty">Reading…</div></div>` + permissionsCard() + syncCard() + appCard();
  Bridge.probe();
}

/** Called with the probe result: one row per record type. */
function onProbeResult(res) {
  Store.probe = res;
  console.log("probe " + JSON.stringify(res));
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
  card.innerHTML = `<h2 style="margin-bottom:6px">Records</h2><table class="t">${rows}</table>`;
}

function permissionsCard() {
  const p = Store.perms;
  if (!p || typeof p !== "object") return "";
  const rows = Object.keys(p).map((k) => `<tr><td>${esc(k.replace(/_/g, " "))}</td><td style="color:${p[k] === true || p[k] === "granted" ? "var(--ok)" : "var(--bad)"}">${esc(String(p[k]))}</td></tr>`).join("");
  return `<div class="card"><h2 style="margin-bottom:6px">Access</h2><table class="t">${rows}</table></div>`;
}

function syncCard() {
  const d = Store.data;
  const errs = (d.errors || []).map((e) => `<div class="small" style="color:var(--bad)">${esc(e)}</div>`).join("");
  const share = d.lastShare ? `<div class="small mute" style="margin-top:6px">Last shared file: ${esc(d.lastShare.name || "?")} (${esc(d.lastShare.mime || "no type")}, ${fmtInt(d.lastShare.size)} characters)</div>` : "";
  return `<div class="card"><h2>Sync</h2><div class="small mute">${d.lastSync ? "Last sync " + fmtAgo(d.lastSync) : "Not synced yet"} · ${Object.keys(d.steps).length} days of steps · ${Object.keys(d.sleep).length} nights · ${Object.keys(d.exercise).length} workouts · ${Object.keys(d.nutrition).length} days of nutrition · ${Object.keys(d.routes).length} routes</div>${errs}${share}</div>`;
}

function appCard() {
  const a = Bridge.appInfo();
  return `<div class="card"><h2>App</h2><div class="small mute">${esc(a.version || "")}${a.device ? " · " + esc(a.device) : ""}${a.sdk ? " · Android SDK " + a.sdk : ""}</div></div>`;
}

registerPage("pSettings", renderSettings);
registerPage("pCheck", renderCheck);
