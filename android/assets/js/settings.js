// Settings, like the Weight Trend app's: a menu into its pages (goals, workouts, Health Connect,
// suggestions, colors, and debug), and what the app is. The pages are in settings-pages.js, the
// suggestions page in insights.js, and Debug in troubleshoot.js.
"use strict";

/** A row that opens a page: icon, label, a short summary, and an arrow. */
function navRow(page, ic, label, sub, extra = "") {
  return `<button class="nav" data-open="${page}">${icon(ic)}<span class="navt">${label}<small>${sub}</small></span>${extra}</button>`;
}

function renderSettings(el) {
  const row = navRow;
  const hcDot = isConnected(Store.perms) || Store.perms === "unsupported" ? "" : `<span class="dot"></span>`;
  el.innerHTML = tabBar("Settings") +
    `<div class="card menu">
      ${row("pGoals", "trophy", "Goals and targets", goalsSummary())}
      ${row("pWorkoutSet", "run", "Workouts", workoutsSummary())}
      ${row("pHealthSet", "heart", "Health Connect", healthStatus(), hcDot)}
      ${row("pInsightSet", "sparkle", "Suggestions", insightsOn() ? "On Home every day" : "Off")}
      ${row("pColorSet", "palette", "Colors", Store.settings.theme === "android" ? "Android" : "Colorful")}
    </div>
    ${Store.settings.debug ? `<div class="card menu">${row("pCheck", "bug", "Debug", "What the app reads, for a bug report")}</div>` : ""}` + aboutCard();
  bindDebugUnlock(el);
}

function renderColorSet(el) {
  el.innerHTML = pageBar("Colors") + colorsCard();
  bindColorChips(el);
}

/** "10,000 steps · 2,400 kcal · 7 h 30 sleep" */
function goalsSummary() {
  const s = Store.settings;
  return `${fmtInt(s.stepGoal)} steps · ${fmtInt(s.kcal)} kcal · ${fmtHmShort(s.sleepTargetMin)} sleep`;
}

/** "Max 190 bpm · weather on · Strava" */
function workoutsSummary() {
  const s = Store.settings;
  return [`Max ${s.maxHr} bpm`, `weather ${s.weather === true ? "on" : "off"}`, stravaConnected() ? "Strava" : ""].filter(Boolean).join(" · ");
}

/** Colorful (a color per area) or Android (the phone's accent everywhere). */
function colorsCard() {
  const b = (t, label) => `<button data-theme-pick="${t}" class="${Store.settings.theme === t ? "on" : ""}">${label}</button>`;
  return `<div class="card">
    <div class="chips" style="margin:0">${b("color", "Colorful")}${b("android", "Android")}</div>
    <div class="small mute" style="margin:8px 2px 0">Both follow your phone's colors. Colorful also gives steps, food, sleep and activity each a color of their own.</div></div>${accentCard()}`;
}

/** The app's main color, from the phone's palette. Not below Android 12. */
function accentCard() {
  const rows = swatches(readThemeColors(), Store.settings.accent, darkQuery.matches);
  return rows ? `<div class="card"><b>Main color</b><div class="small mute">From your phone's palette. It changes along when you change that.</div>${rows}</div>` : "";
}

function bindColorChips(el) {
  for (const b of el.querySelectorAll("[data-accent-pick]")) {
    b.addEventListener("click", () => { Store.settings.accent = +b.dataset.accentPick; saveSettings(); applyThemeColors(); renderColorSet(el); });
  }
  for (const b of el.querySelectorAll("[data-theme-pick]")) {
    b.addEventListener("click", () => { Store.settings.theme = b.dataset.themePick; saveSettings(); applyThemeColors(); renderColorSet(el); });
  }
}

/** What the app is, and that your data stays here. */
function aboutCard() {
  const v = Bridge.appInfo().version;
  return `<div class="card brand" id="aboutCard"><span class="logo">${icon("heart")}</span><div><b>Better Health</b>
    <span>Your health data stays on this phone.${v && /^\d/.test(v) ? ` Version ${esc(v)}.` : ""}</span></div></div>`;
}

registerPage("pSettings", renderSettings);
registerPage("pColorSet", renderColorSet);
