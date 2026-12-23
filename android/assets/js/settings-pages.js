// The pages behind Settings: goals and targets, workouts (max heart rate, weather, Strava) and
// Health Connect. Values are typed next to their unit and saved as soon as you leave the field.
"use strict";

/**
 * A value: {key, label, unit, min, max, note?, after? (when it changes others), show? and read? (for
 * a value not typed as a plain number, like sleep as 7:30)}.
 */
const GOAL_GROUPS = [
  { title: "Steps", icon: "steps", tint: "steps", fields: [{ key: "stepGoal", label: "Steps a day", unit: "steps", min: 1000, max: 50000, show: fmtInt }] },
  { title: "Nutrition", icon: "food", tint: "food", note: macroNote, fields: [
    { key: "kcal", label: "Calories", unit: "kcal", min: 800, max: 6000, show: fmtInt },
    { key: "protein", label: "Protein", unit: "g", min: 10, max: 400 },
    { key: "carbs", label: "Carbs", unit: "g", min: 10, max: 800 },
    { key: "fat", label: "Fat", unit: "g", min: 10, max: 300 }] },
  { title: "Sleep", icon: "moon", tint: "sleep", fields: [{ key: "sleepTargetMin", label: "Sleep you need", unit: "a night", min: 240, max: 660, show: sleepClock, read: readSleepClock }] },
];

function sleepClock(min) { return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`; }
/** 7:30, 7.5 or 7 (hours) or 450 (minutes). */
function readSleepClock(text) {
  const m = text.trim().match(/^(\d{1,2})[:h. ]\s*(\d{1,2})?$/);
  if (m && text.includes(".") && !text.includes(":")) return Math.round(parseFloat(text) * 60);
  if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  const n = Number(text.replace(/[^\d]/g, ""));
  return n <= 12 ? n * 60 : n;
}

/** What protein, carbs and fat add up to, against the calories. */
function macroNote() {
  const st = Store.settings, sum = st.protein * 4 + st.carbs * 4 + st.fat * 9, off = sum - st.kcal;
  return `Protein, carbs and fat add up to ${fmtInt(sum)} kcal` + (Math.abs(off) <= 50 ? ", in line with your calories." : `, ${fmtInt(Math.abs(off))} ${off > 0 ? "over" : "under"} your calories.`);
}

const goalShow = (f, v) => (f.show ? f.show(v) : String(v));

/** One value: its label, and the value with its unit on the right, typed in place. */
function valueRow(f) {
  const v = Store.settings[f.key];
  return `<div class="vrow"><label for="g_${f.key}">${f.label}${f.note ? `<small>${esc(f.note(v))}</small>` : ""}</label>
    <span class="vf"><input id="g_${f.key}" data-goal="${f.key}" type="text" inputmode="${f.read ? "decimal" : "numeric"}" autocomplete="off" value="${goalShow(f, v)}"><span>${f.unit}</span></span></div>`;
}

/** Saves a value in range; the card's note follows, and `redraw` when the value changes others. */
function setGoal(el, f, v, quiet, redraw) {
  const inp = el.querySelector(`[data-goal="${f.key}"]`);
  if (!Number.isFinite(v) || v < f.min || v > f.max) {
    inp.value = goalShow(f, Store.settings[f.key]);
    toast(`Between ${goalShow(f, f.min)} and ${goalShow(f, f.max)}`);
    return;
  }
  Store.settings[f.key] = v;
  inp.value = goalShow(f, v);
  if (f.after) f.after();
  saveSettings();
  if (redraw) redraw();
  for (const n of el.querySelectorAll("[data-cardnote]")) n.textContent = GOAL_GROUPS.find((g) => g.title === n.dataset.cardnote).note();
  if (!quiet) toast("Saved");
}

function bindValueRows(el, fields, redraw) {
  const of = (key) => fields.find((x) => x.key === key);
  for (const inp of el.querySelectorAll("[data-goal]")) {
    const f = of(inp.dataset.goal);
    inp.addEventListener("focus", () => inp.select());
    inp.addEventListener("change", () => setGoal(el, f, Math.round(f.read ? f.read(inp.value) : Number(inp.value.replace(/[^\d]/g, ""))), false, redraw));
  }
}

function renderGoals(el) {
  el.innerHTML = pageBar("Goals and targets") + GOAL_GROUPS.map((g) =>
    `<div class="card goalcard tint tint-${g.tint}"><div class="gh"><span class="ico">${icon(g.icon)}</span><h2>${g.title}</h2></div>
      ${g.fields.map(valueRow).join("")}${g.note ? `<div class="gnote small mute" data-cardnote="${g.title}">${esc(g.note())}</div>` : ""}</div>`).join("") +
    `<div class="small mute" style="margin:2px 16px 16px;line-height:1.5">Saved as you change them. Tap a number to change it.</div>`;
  bindValueRows(el, GOAL_GROUPS.flatMap((g) => g.fields));
}

/** A Material switch row, like Weight Trend's. */
function switchRow(id, label, sub, on) {
  return `<label class="sw" for="${id}"><span>${label}${sub ? `<small>${sub}</small>` : ""}</span><input id="${id}" type="checkbox"${on ? " checked" : ""}></label>`;
}

function renderWorkoutSet(el) {
  el.innerHTML = pageBar("Workouts") +
    maxHeartCard() +
    `<div class="card"><h2>Which workouts</h2>${trackedSwitch()}</div>` +
    `<div class="card"><h2>Weather</h2>${switchRow("weatherOn", "Weather for workouts", "Fetched from Open-Meteo for outdoor workouts with a route. Sends only roughly where the route starts (to about 1 km) and the date.", Store.settings.weather === true)}</div>` +
    stravaSettingsCard();
  bindMaxHeart(el, () => { const y = window.scrollY; renderWorkoutSet(el); window.scrollTo(0, y); });
  $("#onlyTracked", el).addEventListener("change", (e) => { Store.settings.onlyTracked = e.target.checked; saveSettings(); renderAll(); });
  $("#weatherOn", el).addEventListener("change", (e) => { Store.settings.weather = e.target.checked; saveSettings(); });
  bindStravaSettings(el);
}

/** Health Connect's state in a few words. */
function healthStatus() {
  const p = Store.perms;
  if (p === "sample") return "Sample data (browser preview)";
  if (p === "unsupported") return "Needs Android 14 or newer";
  if (!isConnected(p)) return "Not connected";
  if (p.history !== "granted") return "Connected, last 30 days only";
  return "Connected";
}

function renderHealthSet(el) {
  const d = Store.data, p = Store.perms, ok = isConnected(p);
  const pastOnly = ok && p !== "sample" && p.history !== "granted";
  el.innerHTML = pageBar("Health Connect") +
    `<div class="card hcstate"><span class="logo${ok ? "" : " off"}">${icon("heart")}</span><div><b>${esc(healthStatus())}</b>
      <span>${d.lastSync ? `Last sync ${esc(fmtAgo(d.lastSync))}` : "Not synced yet"}</span></div>
      ${!ok || pastOnly ? `<button class="pri" id="hcConnect">${ok ? "Allow past data" : "Allow access"}</button>` : ""}</div>` +
    `<div class="card"><h2>Reads</h2><div class="small mute" style="line-height:1.5">Steps, sleep, heart rate and workouts (Samsung Health), nutrition (MacroFactor). Only reads: nothing is written, and nothing leaves the phone.</div>
      <div class="row" style="margin-top:12px"><button class="sec" id="hcResync">Sync everything again</button><button class="sec" id="hcSettings">Health Connect settings</button></div></div>` +
    `<div id="stepsFrom">${stepsFromCard()}</div>`;
  if (ok) Bridge.stepSources();
  bindStepsFrom(el);
  const c = $("#hcConnect", el);
  if (c) c.addEventListener("click", () => Bridge.connect());
  $("#hcSettings", el).addEventListener("click", () => Bridge.openHealthSettings());
  $("#hcResync", el).addEventListener("click", () => { syncNow(true); toast("Syncing everything…"); });
}

registerPage("pGoals", renderGoals);
registerPage("pWorkoutSet", renderWorkoutSet);
registerPage("pHealthSet", renderHealthSet);
