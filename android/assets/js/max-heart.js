// Max heart rate: estimated from your birth year (Tanaka: 208 − 0.7 × age), unless you typed your
// own, measured value. The age is worked out each start, so the estimate follows your birthdays.
"use strict";

function ageNow() { const y = Store.settings.birthYear; return y ? new Date().getFullYear() - y : null; }

/** 208 − 0.7 × age, or null without a birth year. */
function ageMaxHr() { const a = ageNow(); return a == null ? null : Math.round(208 - 0.7 * a); }

/** Sets the max heart rate to the estimate, unless it is your own. */
function applyAgeMaxHr() {
  const est = ageMaxHr();
  if (est && !Store.settings.maxHrOwn && Store.settings.maxHr !== est) { Store.settings.maxHr = est; saveSettings(); }
}

const BIRTH_FIELD = { key: "birthYear", label: "Birth year", unit: "", min: 1920, max: new Date().getFullYear() - 10,
  show: (v) => (v ? String(v) : ""), note: () => (ageNow() == null ? "For your max heart rate" : `${ageNow()} this year`),
  after: () => applyAgeMaxHr() };

const HR_FIELD = { key: "maxHr", label: "Max heart rate", unit: "bpm", min: 120, max: 230,
  note: () => (Store.settings.maxHrOwn ? "Your own value" : ageMaxHr() ? "Estimated from your age" : "A guess: add your birth year, or type your own"),
  after: () => { Store.settings.maxHrOwn = Store.settings.maxHr !== ageMaxHr(); } };

/** The Heart rate card on Settings › Workouts. */
function maxHeartCard() {
  const est = ageMaxHr(), back = Store.settings.maxHrOwn && est;
  return `<div class="card"><h2>Heart rate</h2>${valueRow(BIRTH_FIELD)}${valueRow(HR_FIELD)}
    <div class="gnote small mute">For heart rate zones and the VO2 max estimate. Measured your max in a hard effort? Type it in: it replaces the estimate.
      ${back ? `<button class="linkbtn" id="useAgeHr">Use the estimate from your age (${est} bpm)</button>` : ""}</div></div>`;
}

function bindMaxHeart(el, redraw) {
  bindValueRows(el, [BIRTH_FIELD, HR_FIELD], redraw);
  const b = $("#useAgeHr", el);
  if (b) b.addEventListener("click", () => { Store.settings.maxHrOwn = false; applyAgeMaxHr(); saveSettings(); redraw(); });
}
