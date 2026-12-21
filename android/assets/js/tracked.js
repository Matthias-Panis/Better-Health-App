// Which workouts you recorded yourself. Health Connect says how a workout was recorded: on purpose, detected
// automatically, or entered by hand. MacroFactor Workouts logs gym sessions with only a name and a time.

/** Health Connect's recording methods (Metadata.RECORDING_METHOD_*). */
const RECORDED = { unknown: 0, active: 1, auto: 2, manual: 3 };

/** Apps that record workouts with a watch or phone; a workout from one of them counts without a distance (a gym session). */
const WORKOUT_RECORDERS = ["com.sec.android.app.shealth", "com.samsung.android.wear.shealth", "com.strava",
  "com.google.android.apps.fitness", "com.garmin.android.apps.connectmobile", "com.polar.polarflow", "com.suunto.android"];

/**
 * A workout you recorded: not detected automatically or entered by hand, and with more than a time: a distance,
 * a route, or from an app that records workouts. Older data without a method counts as recorded.
 */
function isTracked(s) {
  if (s.method === RECORDED.auto || s.method === RECORDED.manual) return false;
  return s.distance > 0 || s.route === true || WORKOUT_RECORDERS.includes(s.origin);
}

/** How many workouts the setting hides: {hidden, all}. */
function trackedCount() {
  const all = Object.values(Store.data.exercise);
  return { hidden: all.filter((s) => !isTracked(s)).length, all: all.length };
}

/** The switch on the Workouts settings page. */
function trackedSwitch() {
  const c = trackedCount();
  const note = c.hidden ? `Hides ${c.hidden} of your ${c.all} workouts.` : "Hides none of your workouts now.";
  return switchRow("onlyTracked", "Only workouts you recorded",
    `Leaves out workouts detected automatically, entered by hand, or with only a time and no distance or route (like MacroFactor Workouts' gym sessions). ${note}`,
    Store.settings.onlyTracked === true);
}

/** A chip at the start of the Activities filter row: on, the workouts you did not record are left out. "" when there are none. */
function trackedChip() {
  const c = trackedCount(), on = Store.settings.onlyTracked === true;
  if (!c.hidden) return "";
  return `<button data-tracked class="tog${on ? " on" : ""}" aria-pressed="${on}"
    title="Leave out workouts detected automatically or with only a time">${icon(on ? "check" : "sparkle")}Only recorded${on ? `<span class="num">${c.hidden} hidden</span>` : ""}</button><span class="fsep"></span>`;
}

/** Flips "only workouts you recorded" and saves it. */
function toggleTracked() {
  Store.settings.onlyTracked = !Store.settings.onlyTracked;
  saveSettings();
}
