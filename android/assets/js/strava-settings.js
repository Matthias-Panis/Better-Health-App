// Settings › Strava: set up your own Strava API app, connect, and see what came in.
"use strict";

function stravaSettingsCard() {
  const st = stravaState();
  const head = `<h2>Strava routes</h2><div class="small mute" style="margin-top:2px">Maps, elevation and heart rate for your workouts, from Strava. Read only: nothing from this app is sent to Strava.</div>`;
  if (stravaConnected()) {
    return `<div class="card">${head}
      <div class="stravaon"><span class="dot"></span><b>Connected${st.athlete ? ` as ${esc(st.athlete)}` : ""}</b></div>
      <div class="small mute" id="stravaStatus">${esc(Strava.status || stravaSummary())}</div>
      <div class="stravabtns"><button class="sec" id="stravaNow">Get routes now</button><button class="sec" id="stravaOff">Disconnect</button></div></div>`;
  }
  return `<div class="card">${head}
    <ol class="stravasteps small">
      <li>On <button class="linkbtn" id="stravaApi">strava.com/settings/api</button>, create an API app (any name, website and icon). Strava asks for a subscription for this.</li>
      <li>Set its <b>Authorization Callback Domain</b> to <b>localhost</b>.</li>
      <li>Copy its <b>Client ID</b> and <b>Client Secret</b> here, and connect.</li></ol>
    <div class="field"><label for="stravaId">Client ID</label><input id="stravaId" inputmode="numeric" autocomplete="off" value="${esc(st.clientId || "")}"></div>
    <div class="field"><label for="stravaSecret">Client Secret<small>stays on this phone</small></label><input id="stravaSecret" type="password" autocomplete="off" value="${esc(st.secret || "")}"></div>
    ${st.error ? `<div class="small" style="color:var(--bad);margin-top:6px">${esc(st.error)}</div>` : ""}
    <button class="pri" id="stravaConnect">Connect to Strava</button></div>`;
}

/** "12 routes from Strava · checked 10:42", or the last problem. */
function stravaSummary() {
  const st = stravaState();
  if (st.error) return st.error;
  const n = st.imported || 0, when = st.lastCheck ? ` · checked ${localDate(st.lastCheck) === todayStr() ? fmtClock(st.lastCheck) : fmtDay(localDate(st.lastCheck))}` : "";
  const waiting = (st.pending || []).length ? ` · ${st.pending.length} waiting` : "";
  return `${n} ${n === 1 ? "route" : "routes"} from Strava${when}${waiting}`;
}

function bindStravaSettings(el) {
  const c = $("#stravaConnect", el);
  if (c) c.addEventListener("click", () => {
    const st = stravaState(), id = $("#stravaId", el).value.trim(), secret = $("#stravaSecret", el).value.trim();
    if (!/^\d+$/.test(id) || !secret) { toast("Fill in the Client ID and Client Secret of your Strava app"); return; }
    Object.assign(st, { clientId: id, secret, error: "" });
    stravaSave();
    stravaLogin();
  });
  const api = $("#stravaApi", el);
  if (api) api.addEventListener("click", () => { if (!Bridge.stravaOpen("https://www.strava.com/settings/api")) toast("Could not open Strava"); });
  const now = $("#stravaNow", el);
  if (now) now.addEventListener("click", () => stravaImport());
  const off = $("#stravaOff", el);
  if (off) off.addEventListener("click", async () => { await stravaDisconnect(); renderSettings(el); });
}

/** Redraws Settings when it is on screen (after connecting). */
function rerenderSettings() { if (current() === "pSettings") renderSettings(document.getElementById("pSettings")); }
