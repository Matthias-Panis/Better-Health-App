// Start-up and the callbacks the Android app calls (window.onHealthData, ...).
"use strict";

function start() {
  loadStore();
  applyThemeColors();
  watchTheme();
  initNav();
  refreshPermissions();
  showCurrent();
  if (isConnected(Store.perms)) syncNow(false);
}

function refreshPermissions() { Store.perms = Bridge.permissions(); }

/** A sync finished. */
window.onHealthData = function (res) {
  Store.syncing = false;
  const food = (res.nutrition || []).slice(-3).map((n) => `${n.date} ${Math.round(n.kcal || 0)} kcal${n.updated ? " written " + new Date(n.updated).toLocaleTimeString() : ""} ${JSON.stringify(n.origins || [])}`);
  console.log(`sync: steps ${(res.steps || []).length} days, heart ${res.heart ? res.heart.length + " days" : "none"}, food ${JSON.stringify(food)}, errors ${JSON.stringify(res.errors || [])}`);
  mergeSync(res);
  if (Store.perms === "sample") attachSampleRoute();
  renderAll();
  if (res.errors && res.errors.length && Store.perms !== "sample") toast("Some data could not be read: see Settings › Data check");
};

/** The permission dialog closed. */
window.onHealthStatus = function () {
  refreshPermissions();
  renderAll();
  if (isConnected(Store.perms)) syncNow(false);
};

/** Back in the app: permissions may have changed, and new data may be there. */
window.onAppResume = function () {
  applyThemeColors();
  refreshPermissions();
  if (isConnected(Store.perms) && Date.now() - Store.data.lastSync > 2 * MIN_MS) syncNow(false);
  else renderAll();
};

window.onSessionDetail = function (res) {
  if (String(res.id).startsWith("sleep:")) onSleepHr(res.id.slice(6), res);
  else if (String(res.id).startsWith("hr:")) onHeartDay(res.id.slice(3), res);
  else onRunDetail(res);
};

window.onProbe = onProbeResult;

window.onShared = addSharedGpx;

document.addEventListener("DOMContentLoaded", start);
