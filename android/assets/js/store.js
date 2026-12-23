// The app's data: a local copy of what was read from Health Connect, plus your settings and the
// routes you added. Saved on the phone; merged with every sync.
"use strict";

const DEFAULT_SETTINGS = {
  stepGoal: 10000, kcal: 2400, protein: 160, carbs: 260, fat: 75,
  sleepTargetMin: 450, maxHr: 190, theme: "color",
  accent: 0, // the color picked from the phone's palette, 1 to 12 (theme.js); 0 = none picked
  birthYear: null, // for the max heart rate estimate (max-heart.js)
  onlyTracked: false, // hide workouts detected automatically or logged with only a time
  maxHrOwn: false, // the max heart rate typed in yourself, not estimated from your age
  showFps: false, // frame rate in the corner (Debug, fps.js)
  stepSource: "auto", // where steps come from: auto, all, or an app's package (steps-from.js)
  debug: false, // the Debug page in Settings: hidden until the version is tapped 7 times (debug-unlock.js)
  weather: null, // weather for workouts: null = not asked yet, true = allowed, false = no
};

const Store = {
  data: emptyData(),
  settings: { ...DEFAULT_SETTINGS },
  perms: null,
  syncing: false,
  probe: null,
  details: {},        // session id -> samples, kept in memory only
};

function emptyData() {
  return { steps: {}, hourly: [], nutrition: {}, sleep: {}, exercise: {}, vo2: [], heart: {}, heartSynced: false, stepsHistory: false, routes: {}, lastSync: 0, errors: [], lastShare: null };
}

function loadStore() {
  try { Store.data = { ...emptyData(), ...JSON.parse(Bridge.loadText("data") || "{}") }; } catch (e) { Store.data = emptyData(); }
  let saved = {};
  try { saved = JSON.parse(Bridge.loadText("settings") || "{}"); } catch (e) { /* defaults */ }
  Store.settings = { ...DEFAULT_SETTINGS, ...saved };
  if (!("maxHrOwn" in saved) && saved.maxHr && saved.maxHr !== 190) Store.settings.maxHrOwn = true; // set before the age estimate came
  applyAgeMaxHr();
}

function saveData() { bumpPageRev(); Bridge.saveText("data", JSON.stringify(Store.data)); }
function saveSettings() { bumpPageRev(); Bridge.saveText("settings", JSON.stringify(Store.settings)); }

// ------------------------------------------------------------------ merging a sync

/** Everything in the sync replaces what we had from its `since` on; older data is kept. */
function mergeSync(res) {
  const d = Store.data;
  const sinceDate = localDate(res.since);
  if (res.steps) {
    const from = res.stepsSince ?? res.since;
    mergeDaily(d.steps, res.steps, localDate(from), (x) => x.value);
    if ((d.stepsV !== STEPS_V || d.stepsFrom !== res.stepSource) && from <= Date.now() - 399 * DAY_MS) { d.stepsV = STEPS_V; d.stepsFrom = res.stepSource; d.stepsHistory = false; } // the years before too (main.js)
  }
  if (res.nutrition) mergeDaily(d.nutrition, res.nutrition, sinceDate, (x) => x);
  if (res.sleep) mergeSessions(d.sleep, res.sleep, res.since);
  if (res.exercise) {
    mergeSessions(d.exercise, res.exercise, res.since);
    if (res.since <= Date.now() - 399 * DAY_MS) d.exerciseV = EXERCISE_V;
  }
  if (res.vo2) d.vo2 = d.vo2.filter((v) => v.t < res.since).concat(res.vo2).sort((a, b) => a.t - b.t);
  if (res.hourly) d.hourly = res.hourly;
  if (res.heart) {
    mergeDaily(d.heart, res.heart, localDate(res.heartSince ?? res.since), (x) => x);
    d.heartSynced = true;
    if ((res.heartSince ?? res.since) <= Date.now() - 399 * DAY_MS) d.heartV = HEART_V; // all of it read again
  }
  d.errors = res.errors || [];
  d.lastSync = Date.now();
  saveData();
}

function mergeDaily(target, list, sinceDate, pick) {
  for (const k of Object.keys(target)) if (k >= sinceDate) delete target[k];
  for (const x of list) target[x.date] = pick(x);
}

function mergeSessions(target, list, since) {
  const old = {};
  for (const k of Object.keys(target)) if (target[k].start >= since) { old[k] = target[k]; delete target[k]; }
  for (const s of list) target[s.id] = keepFilled(s, old[s.id]);
}

/** A workout read again keeps what was filled in from its samples (fillTotals) when Health Connect still has no total. */
function keepFilled(s, before) {
  if (!before) return s;
  for (const k of ["distance", "avgHr", "maxHr", "kcal", "filledTried"]) if (!s[k] && before[k]) s[k] = before[k];
  return s;
}

/** 2: workouts carry how they were recorded (method) and whether they have a route. Read again once, in full. */
const EXERCISE_V = 2;

/** 3: day heart rate and resting without the time asleep, resting asleep apart. Older data is read again once, in full. */
const HEART_V = 3;

/** 3: one source's own count per day when it has one (StepDays.java). Older days are read again once, in full. */
const STEPS_V = 3;

/** Every step day was read the current way and from the chosen source, or steps may not be read at all. */
function stepsCurrent() { return (Store.data.stepsV === STEPS_V && Store.data.stepsFrom === Store.settings.stepSource) || (Store.perms && Store.perms.steps === false); }

/** Ask for everything since the last sync (two days of overlap), or 400 days the first time; heart rate and steps the same, each on its own. */
function syncNow(full) {
  if (Store.syncing || !isConnected(Store.perms)) return;
  const last = Store.data.lastSync, all = Date.now() - 400 * DAY_MS;
  const since = !full && last && Store.data.exerciseV === EXERCISE_V ? last - 2 * DAY_MS : all;
  const heartSince = !full && last && Store.data.heartSynced && Store.data.heartV === HEART_V ? last - 2 * DAY_MS : all;
  const stepsSince = !full && last && stepsCurrent() ? last - 2 * DAY_MS : all;
  Store.syncing = true;
  renderSyncState();
  Bridge.sync(since, heartSince, stepsSince);
}

// ------------------------------------------------------------------ reading the data

function stepsOn(date) { return Store.data.steps[date] || 0; }

function stepValues() { return Object.keys(Store.data.steps).map((date) => ({ date, value: Store.data.steps[date] })); }

/** Steps per hour on one day ([{t, value}]), kept for the last 35 days. */
function hourlyOn(date) {
  return (Store.data.hourly || []).filter((h) => localDate(h.t) === date);
}

function nutritionOn(date) { return Store.data.nutrition[date] || null; }

/** Health Connect stage numbers -> the names the core uses. */
const STAGE_NAMES = { 0: "unknown", 1: "awake", 2: "sleeping", 3: "out", 4: "light", 5: "deep", 6: "rem", 7: "awake" };

function toCoreSession(s) {
  return { id: s.id, start: s.start, end: s.end, stages: (s.stages || []).map((g) => ({ start: g.start, end: g.end, stage: STAGE_NAMES[g.type] || "unknown" })) };
}

/** Main sleep per wake-up date, as core sessions. */
function nights() {
  return nightsByWakeDate(Object.values(Store.data.sleep).map(toCoreSession));
}

/** Score for the night that ended on `date`, using the earlier nights for regularity. */
function scoreFor(date, all) {
  const map = all || nights();
  const s = map.get(date);
  if (!s) return null;
  return { session: s, ...sleepScore(s, { targetMin: Store.settings.sleepTargetMin, history: [...map.values()] }) };
}

/** Workouts, newest first. */
/** Your workouts, newest first; with "only tracked workouts" on, without the ones you did not record. */
function sessions() {
  const all = Object.values(Store.data.exercise);
  return (Store.settings.onlyTracked ? all.filter(isTracked) : all).sort((a, b) => b.start - a.start);
}

function latestVo2() { const v = Store.data.vo2; return v.length ? v[v.length - 1] : null; }

