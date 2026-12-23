// Start-up and the callbacks the Android app calls (window.onHealthData, ...).
"use strict";

function start() {
  loadStore();
  applyThemeColors();
  applyAnimScale();
  watchTheme();
  initNav();
  showBuildFooter();
  refreshPermissions();
  showCurrent();
  if (isConnected(Store.perms)) syncNow(false);
}

function refreshPermissions() { Store.perms = Bridge.permissions(); }

/** A sync finished. */
window.onHealthData = function (res) {
  Store.syncing = false;
  console.log(`sync: steps ${(res.steps || []).length} days, heart ${res.heart ? res.heart.length + " days" : "none"}, errors ${JSON.stringify(res.errors || [])}`);
  mergeSync(res);
  if (res.stepSource !== Store.settings.stepSource) syncNow(false); // another source was picked meanwhile
  else if (!Store.data.stepsHistory && Store.perms !== "sample") Bridge.stepsHistory(res.stepsSince ?? res.since);
  if (Store.perms === "sample") attachSampleRoute();
  renderAll();
  retryPendingGpx();
  startBackfill();
  stravaImport();
  if (res.errors && res.errors.length && Store.perms !== "sample") toast(Store.settings.debug ? "Some data could not be read: see Settings › Debug" : "Some data could not be read. Check the app's access in Health Connect.");
};

/** All steps from before the synced period (read once, and again when days are read in a new way: STEPS_V). */
window.onStepsHistory = function (list, source) {
  if (source !== Store.settings.stepSource) return; // another source was picked meanwhile
  if (!list) { console.log("steps history: could not be read, again after the next sync"); return; }
  for (const x of list) Store.data.steps[x.date] = x.value;
  Store.data.stepsHistory = true;
  saveData();
  console.log(`steps history: ${list.length} days, from ${list.length ? list[0].date : "-"}`);
  renderAll();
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
  applyAnimScale(); // the speed may have been changed in Settings meanwhile
  refreshPermissions();
  renderAll(); // at once: data from other apps (the trend weight) may have changed while you were away
  if (isConnected(Store.perms) && Date.now() - Store.data.lastSync > 2 * MIN_MS) syncNow(false);
  for (const ms of [3000, 10000]) setTimeout(refreshWeightTile, ms);
};

window.onSessionDetail = function (res) {
  if (String(res.id).startsWith("sleep:")) onSleepHr(res.id.slice(6), res);
  else if (String(res.id).startsWith("hr:")) onHeartDay(res.id.slice(3), res);
  else onRunDetail(res);
};

window.onProbe = onProbeResult;

window.onShared = addSharedGpx;

document.addEventListener("DOMContentLoaded", start);
