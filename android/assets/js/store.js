// The app's data: a local copy of what was read from Health Connect, plus your settings and the
// routes you added. Saved on the phone; merged with every sync.
"use strict";

const DEFAULT_SETTINGS = {
  stepGoal: 10000, kcal: 2400, protein: 160, carbs: 260, fat: 75,
  sleepTargetMin: 450, maxHr: 190, theme: "color",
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
  try { Store.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(Bridge.loadText("settings") || "{}") }; } catch (e) { /* defaults */ }
}

function saveData() { Bridge.saveText("data", JSON.stringify(Store.data)); }
function saveSettings() { Bridge.saveText("settings", JSON.stringify(Store.settings)); }

// ------------------------------------------------------------------ merging a sync

/** Everything in the sync replaces what we had from its `since` on; older data is kept. */
function mergeSync(res) {
  const d = Store.data;
  const sinceDate = localDate(res.since);
  if (res.steps) mergeDaily(d.steps, res.steps, sinceDate, (x) => x.value);
  if (res.nutrition) mergeDaily(d.nutrition, res.nutrition, sinceDate, (x) => x);
  if (res.sleep) mergeSessions(d.sleep, res.sleep, res.since);
  if (res.exercise) mergeSessions(d.exercise, res.exercise, res.since);
  if (res.vo2) d.vo2 = d.vo2.filter((v) => v.t < res.since).concat(res.vo2).sort((a, b) => a.t - b.t);
  if (res.hourly) d.hourly = res.hourly;
  if (res.heart) { mergeDaily(d.heart, res.heart, localDate(res.heartSince ?? res.since), (x) => x); d.heartSynced = true; }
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

/** Ask for everything since the last sync (two days of overlap), or 400 days the first time; heart rate the same, on its own. */
function syncNow(full) {
  if (Store.syncing || !isConnected(Store.perms)) return;
  const last = Store.data.lastSync, all = Date.now() - 400 * DAY_MS;
  const since = !full && last ? last - 2 * DAY_MS : all;
  const heartSince = !full && last && Store.data.heartSynced ? last - 2 * DAY_MS : all;
  Store.syncing = true;
  renderSyncState();
  Bridge.sync(since, heartSince);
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
function sessions() {
  return Object.values(Store.data.exercise).sort((a, b) => b.start - a.start);
}

function latestVo2() { const v = Store.data.vo2; return v.length ? v[v.length - 1] : null; }

/** VO2 max that changed in the last 14 days: {value, delta}, or null. */
function vo2Change() {
  const { points: v, estimated } = vo2Points(); // Samsung's own value when Health Connect has it, else the estimate from runs
  if (v.length < 2) return null;
  const last = v[v.length - 1];
  if (Date.now() - last.t > 14 * DAY_MS) return null;
  const prev = [...v].reverse().find((x) => Math.round(x.value) !== Math.round(last.value));
  if (!prev) return null;
  return { value: last.value, delta: Math.round(last.value) - Math.round(prev.value), estimated };
}
