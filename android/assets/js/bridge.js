// The connection to the Android app (window.Android, see MainActivity.Bridge). In a browser there is
// no app: storage falls back to localStorage and Health Connect is replaced by sample data.
"use strict";

const inApp = typeof window.Android !== "undefined";

/** Strava requests waiting for their answer from the app (MainActivity.Bridge.stravaHttp). */
const StravaCalls = { n: 0, wait: {} };
window.onStravaHttp = function (id, res) {
  const done = StravaCalls.wait[id];
  delete StravaCalls.wait[id];
  if (done) done(res);
};

const Bridge = {
  loadText(key) {
    try { return inApp ? window.Android.loadFile(key) : localStorage.getItem("bh." + key); } catch (e) { return null; }
  },

  saveText(key, text) {
    try { if (inApp) window.Android.saveFile(key, text); else localStorage.setItem("bh." + key, text); } catch (e) { /* storage full */ }
  },

  /** "sample" in a browser, "unsupported" below Android 14, else {steps: true, ..., history: "granted"}. */
  permissions() {
    if (!inApp) return "sample";
    const p = window.Android.hcPermissions();
    if (p === "unsupported") return p;
    try { return JSON.parse(p); } catch (e) { return {}; }
  },

  connect() { if (inApp) window.Android.hcConnect(); },

  /** Opens Strava's login page; the answer comes back in window.onStravaRedirect. In a browser: a stand-in. */
  stravaOpen(url) {
    if (!inApp) { if (url.includes("/oauth/")) StravaSample.redirect(); else window.open(url, "_blank"); return true; }
    return !!(window.Android.stravaOpen && window.Android.stravaOpen(url));
  },

  /** An HTTPS request to Strava: a promise of {status, body}. In a browser: the stand-in's answers. */
  stravaHttp(method, url, form, token) {
    if (!inApp) return new Promise((res) => setTimeout(() => res(StravaSample.answer(method, url)), 150));
    if (!window.Android.stravaHttp) return Promise.resolve({ status: 0, body: "update the app" });
    const id = String(++StravaCalls.n);
    return new Promise((res) => {
      StravaCalls.wait[id] = res;
      setTimeout(() => window.onStravaHttp(id, { status: 0, body: "timed out" }), 60000); // never wait forever
      window.Android.stravaHttp(id, method, url, form || "", token || "");
    });
  },

  /** The Weight Trend app's current trend {kg, pace, time, method}, or null. In a browser: a sample. */
  weightTrend() {
    if (!inApp) return { kg: 78.4, pace: -0.32, time: Date.now() - 5 * 3600000, method: "kalman" };
    try { const j = window.Android.weightTrend && window.Android.weightTrend(); return j ? JSON.parse(j) : null; } catch (e) { return null; }
  },

  /** Opens Weight Trend; false when it is not installed (or in a browser). */
  openWeightTrend() { return inApp && window.Android.openWeightTrend ? window.Android.openWeightTrend() : false; },

  openHealthSettings() { if (inApp) window.Android.hcOpenSettings(); },

  /** Asks for data since `sinceMs` (heart rate since `heartSinceMs`, steps since `stepsSinceMs`); the answer arrives in window.onHealthData. */
  sync(sinceMs, heartSinceMs, stepsSinceMs) {
    const stepSource = Store.settings.stepSource;
    if (inApp) window.Android.hcSync(sinceMs, heartSinceMs, stepsSinceMs, stepSource);
    else setTimeout(() => window.onHealthData({ ...Sample.data(), stepSource }), 300);
  },

  /** All steps before `untilMs`, per day; the answer arrives in window.onStepsHistory. */
  stepsHistory(untilMs) {
    if (inApp && window.Android.hcStepsHistory) window.Android.hcStepsHistory(untilMs, Store.settings.stepSource);
  },

  /** The apps that wrote steps; the answer arrives in window.onStepSources (steps-from.js). */
  stepSources() {
    if (inApp) window.Android.hcStepSources();
    else setTimeout(() => window.onStepSources({ "com.sec.android.app.shealth": { yesterday: 12480 }, "com.android.healthconnect.phone": { yesterday: 9120 } }), 100);
  },

  /** Samples for one session; the answer arrives in window.onSessionDetail. */
  session(id, start, end, sampleSession) {
    if (inApp) window.Android.hcSession(id, start, end);
    else setTimeout(() => window.onSessionDetail(Sample.detail({ ...sampleSession, id })), 200);
  },

  probe() {
    if (inApp) window.Android.hcProbe();
    else setTimeout(() => window.onProbe({ note: "Sample data in a browser: no Health Connect here." }), 100);
  },

  /** The phone's animation speed: 1 normal, 0.5 twice as fast, 0 off. 1 in a browser. */
  animationScale() {
    try { return inApp && window.Android.animationScale ? Number(window.Android.animationScale()) : 1; } catch (e) { return 1; }
  },

  /** Lets the PC record a performance timeline over adb (Debug › Show frame rate), or stops it. */
  inspectable(on) {
    try { if (inApp && window.Android.inspectable) window.Android.inspectable(!!on); } catch (e) { /* older app */ }
  },

  /** The screen's refresh rate in Hz now, or 0 (in a browser, or an older app). */
  refreshRate() {
    try { return inApp && window.Android.refreshRate ? Math.round(window.Android.refreshRate()) : 0; } catch (e) { return 0; }
  },

  appInfo() {
    if (!inApp) return { version: "browser preview" };
    try { return JSON.parse(window.Android.appInfo()); } catch (e) { return {}; }
  },
};

/** True when Health Connect access is granted for at least one data type (or sample mode). */
function isConnected(perms) {
  if (perms === "sample") return true;
  if (!perms || typeof perms !== "object") return false;
  return Object.keys(perms).some((k) => perms[k] === true);
}
