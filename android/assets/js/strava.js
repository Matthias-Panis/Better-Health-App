// Routes from Strava, read only. You connect your own Strava API app (Settings › Strava: new Strava
// apps only let their owner connect, and its secret cannot ship in a public app). After each sync the
// app lists your Strava activities since the last check, matches each to a Health Connect workout by
// start time, and for a matched workout without a route downloads its GPS track, elevation and heart
// rate: stored like a shared GPX file. Nothing from this app is sent to Strava. The keys and the login
// are kept in their own file in the app's private storage ("strava"), not in the settings.
"use strict";

const STRAVA_API = "https://www.strava.com/api/v3";
const STRAVA_REDIRECT = "betterhealth://localhost/strava"; // "localhost" is a callback domain Strava always accepts
const STRAVA_PER_RUN = 40; // tracks downloaded per check: Strava allows 100 requests per 15 minutes
const Strava = { state: null, busy: false, status: "" };

/** The saved state: {clientId, secret, access, refresh, expiresAt, athlete, after, pending, imported, lastCheck, error}. */
function stravaState() {
  if (!Strava.state) { try { Strava.state = JSON.parse(Bridge.loadText("strava") || "{}"); } catch (e) { Strava.state = {}; } }
  return Strava.state;
}
function stravaSave() { Bridge.saveText("strava", JSON.stringify(stravaState())); }
function stravaConnected() { return !!stravaState().refresh; }

/** Opens Strava's login page for your API app; Strava sends you back to onStravaRedirect. */
function stravaLogin() {
  const st = stravaState();
  const q = new URLSearchParams({ client_id: st.clientId, redirect_uri: STRAVA_REDIRECT, response_type: "code", approval_prompt: "auto", scope: "activity:read_all" });
  if (!Bridge.stravaOpen(`https://www.strava.com/oauth/mobile/authorize?${q}`)) toast("Could not open Strava");
}

window.onStravaRedirect = async function (r) {
  if (stravaConnected()) return; // Android can hand the same login back again after a restart
  if (r.error || !r.code) { toast(r.error === "access_denied" ? "Strava: not connected" : `Strava: ${r.error || "no code"}`); return; }
  if (!String(r.scope || "").includes("activity:read")) { toast("Strava: allow reading your activities to get routes"); return; }
  const res = await stravaTokenCall({ code: r.code, grant_type: "authorization_code" });
  if (!res) return;
  const st = stravaState();
  st.athlete = res.athlete ? [res.athlete.firstname, res.athlete.lastname].filter(Boolean).join(" ") : "";
  st.error = "";
  stravaSave();
  toast("Connected to Strava");
  rerenderSettings();
  stravaImport();
};

/** Exchanges a code or a refresh token for tokens; saves them. Null (with st.error) when it fails. */
async function stravaTokenCall(extra) {
  const st = stravaState();
  const form = new URLSearchParams({ client_id: st.clientId, client_secret: st.secret, ...extra }).toString();
  const r = await Bridge.stravaHttp("POST", "https://www.strava.com/oauth/token", form, "");
  let body = null;
  try { body = JSON.parse(r.body); } catch (e) { /* not JSON */ }
  if (r.status !== 200 || !body || !body.access_token) {
    st.error = r.status === 0 ? "No connection to Strava" : `Strava login failed (${r.status})`;
    if (extra.grant_type === "refresh_token" && (r.status === 400 || r.status === 401)) st.access = st.refresh = null; // access withdrawn
    stravaSave();
    toast(st.error);
    return null;
  }
  Object.assign(st, { access: body.access_token, refresh: body.refresh_token, expiresAt: body.expires_at * 1000 });
  stravaSave();
  return body;
}

/** A valid access token, refreshed when it has (nearly) run out. */
async function stravaToken() {
  const st = stravaState();
  if (st.access && st.expiresAt > Date.now() + 60000) return st.access;
  const res = await stravaTokenCall({ refresh_token: st.refresh, grant_type: "refresh_token" });
  return res ? res.access_token : null;
}

/** GET from the API: the parsed body, or throws {status}. */
async function stravaGet(path) {
  const token = await stravaToken();
  if (!token) throw { status: 401 };
  const r = await Bridge.stravaHttp("GET", STRAVA_API + path, "", token);
  if (r.status !== 200) throw { status: r.status };
  return JSON.parse(r.body);
}

/** Lists new activities, then downloads tracks for matched workouts; runs after each sync. */
async function stravaImport() {
  if (Strava.busy || !stravaConnected()) return;
  Strava.busy = true;
  const st = stravaState();
  let added = 0;
  try {
    stravaStatus("Checking Strava…");
    await stravaListNew(st);
    added = await stravaFetchTracks(st);
    st.error = "";
  } catch (e) {
    added = e.added || 0;
    st.error = e.status === 429 ? "Strava's limit for now: the rest comes with the next sync" : e.status === 401 ? "Strava access ended: connect again" : `Strava: ${e.status || e.message || e}`;
    if (e.status === 401) st.access = st.refresh = null;
  }
  st.lastCheck = Date.now();
  stravaSave();
  Strava.busy = false;
  stravaStatus("");
  if (added) { saveData(); toast(`${added} ${added === 1 ? "route" : "routes"} from Strava`); renderAll(); }
}

/** Activities since the last check go on the list to look at (only those with GPS). */
async function stravaListNew(st) {
  st.pending = st.pending || [];
  let after = st.after || Math.floor((Date.now() - 400 * DAY_MS) / 1000);
  for (let page = 1; page <= 5; page++) {
    const list = await stravaGet(`/athlete/activities?after=${after}&per_page=200&page=${page}`);
    for (const a of list) {
      const start = Date.parse(a.start_date);
      st.after = Math.max(st.after || 0, Math.floor(start / 1000));
      if (a.map && a.map.summary_polyline) st.pending.push({ id: a.id, start, end: start + a.elapsed_time * 1000, type: a.sport_type || a.type, name: a.name });
    }
    if (list.length < 200) break;
  }
}

/** Tracks for the waiting activities, newest first, up to STRAVA_PER_RUN; returns how many routes were added. */
async function stravaFetchTracks(st) {
  st.pending.sort((a, b) => b.start - a.start);
  let added = 0, fetched = 0;
  const keep = [];
  let stop = null;
  for (const a of st.pending) {
    if (stop) { keep.push(a); continue; }
    const s = stravaMatch(a);
    if (!s) { if (a.start > Date.now() - 3 * DAY_MS) keep.push(a); continue; } // Health Connect may not have it yet
    if (Store.data.routes[s.id]) continue;
    if (fetched >= STRAVA_PER_RUN) { keep.push(a); continue; }
    stravaStatus(`Getting routes from Strava… ${added + 1}`);
    fetched++;
    try {
      const route = stravaRoute(a, await stravaGet(`/activities/${a.id}/streams?keys=latlng,time,altitude,heartrate&key_by_type=true`));
      if (route) { Store.data.routes[s.id] = route; added++; st.imported = (st.imported || 0) + 1; }
    } catch (e) {
      // over the limit, logged out or offline: try again next time; anything else (deleted on Strava): skip it
      if (e.status === 429 || e.status === 401 || e.status === 0) { stop = e; keep.push(a); }
    }
  }
  st.pending = keep;
  if (added) saveData();
  if (stop) { stop.added = added; throw stop; }
  return added;
}

/** The Health Connect workout this Strava activity is: started within 10 minutes, the same kind preferred. */
function stravaMatch(a) {
  const near = sessions().filter((s) => Math.abs(s.start - a.start) <= 10 * 60000);
  const same = near.filter((s) => sportGroupOf(s).label === stravaSport(a.type));
  const pick = (xs) => xs.sort((x, y) => Math.abs(x.start - a.start) - Math.abs(y.start - a.start))[0];
  return pick(same) || pick(near) || null;
}

/** Strava's sport type in this app's groups (sport-records.js). */
function stravaSport(type) {
  if (/Run/.test(type)) return "Running";
  if (/Ride|Cycl|Velomobile|Handcycle/.test(type)) return "Cycling";
  if (/Swim/.test(type)) return "Swimming";
  if (type === "Hike") return "Hiking";
  if (type === "Walk") return "Walking";
  return "";
}

/** Strava streams as a route: points [lat, lon, time ms, elevation, heart rate], like a GPX file. */
function stravaRoute(a, streams) {
  const ll = streams.latlng && streams.latlng.data, time = streams.time && streams.time.data;
  if (!ll || !time || ll.length < 2) return null;
  const ele = streams.altitude ? streams.altitude.data : [], hr = streams.heartrate ? streams.heartrate.data : [];
  const pts = ll.map((p, i) => [p[0], p[1], a.start + time[i] * 1000, ele[i] ?? null, hr[i] ?? null]);
  return { name: a.name || "Strava", source: "strava", stravaId: a.id, pts: thin(pts, 2000) }; // plenty for the map and charts, and keeps the data file small
}

/** Disconnects: Strava withdraws the access, the login is forgotten (your app keys and routes stay). */
async function stravaDisconnect() {
  const st = stravaState();
  if (st.access) await Bridge.stravaHttp("POST", "https://www.strava.com/oauth/deauthorize", `access_token=${encodeURIComponent(st.access)}`, "");
  Object.assign(st, { access: null, refresh: null, expiresAt: 0, athlete: "", pending: [], after: 0, error: "" });
  stravaSave();
  toast("Disconnected from Strava");
}

/** The line under the Strava card while it works. */
function stravaStatus(text) {
  Strava.status = text;
  const el = document.getElementById("stravaStatus");
  if (el) el.textContent = text || stravaSummary();
}
