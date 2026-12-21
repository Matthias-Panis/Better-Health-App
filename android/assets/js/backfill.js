// Health Connect often cannot add up a workout's totals when syncing (the aggregate fails), so a run
// arrives without its distance or average heart rate. Opening the run fills them from its samples
// (fillTotals). This does the same in the background after a sync, one workout at a time, for the
// distance workouts still missing them, so records and the VO2 max estimate see every run.
"use strict";

const Backfill = { busy: null, timer: 0, filled: 0, done: 0 };

/** The workouts to fill: distance sports without distance or heart rate, never tried, newest first. */
function backfillQueue() {
  return sessions().filter((s) => isDistanceSport(s.type) && (!s.distance || !s.avgHr) && !s.filledTried && s.end < Date.now());
}

/** Starts filling (after a sync); does nothing while one is still underway. */
function startBackfill() {
  if (Backfill.busy || Store.perms === "sample") return;
  Backfill.filled = 0;
  nextBackfill();
}

function nextBackfill() {
  const s = backfillQueue()[0];
  if (!s) { finishBackfill(); return; }
  Backfill.busy = s.id;
  clearTimeout(Backfill.timer);
  Backfill.timer = setTimeout(() => doneBackfill(s.id, false), 20000); // no answer: skip it, try the rest
  Bridge.session(s.id, s.start, s.end, s);
}

/** Called from onRunDetail for every session detail; carries on when it was the one being filled. */
function doneBackfill(id, filled) {
  if (Backfill.busy !== id) return;
  clearTimeout(Backfill.timer);
  const s = Store.data.exercise[id];
  if (s) s.filledTried = true; // once is enough: the samples will not change
  if (filled) Backfill.filled++;
  if (current() !== "pRun") delete Store.details[id]; // samples are big; keep only what is on screen
  Backfill.busy = null;
  if (++Backfill.done % 10 === 0) saveData(); // not after every one: the data file is big
  nextBackfill();
}

function finishBackfill() {
  if (Backfill.done) saveData();
  Backfill.done = 0;
  if (Backfill.filled) { console.log(`backfill: filled ${Backfill.filled} workouts`); renderAll(); }
  Backfill.filled = 0;
}
