// The Debug page (Settings › Debug, troubleshoot.js) is for finding bugs, not for everyday use: it stays out of
// Settings until the version at the bottom is tapped 7 times in a row, like Android's developer options.
"use strict";

const DEBUG_TAPS = 7, DEBUG_TAP_GAP_MS = 1500;

/** Counts quick taps on the About card in Settings; the 7th shows the Debug page. */
function bindDebugUnlock(el) {
  const card = $("#aboutCard", el);
  if (!card || Store.settings.debug) return;
  let taps = 0, last = 0;
  card.addEventListener("click", () => {
    const now = Date.now();
    taps = now - last < DEBUG_TAP_GAP_MS ? taps + 1 : 1;
    last = now;
    const left = DEBUG_TAPS - taps;
    if (left > 0 && left <= 3) toast(`${left} more ${left === 1 ? "tap" : "taps"} to show Debug`);
    if (left > 0) return;
    Store.settings.debug = true;
    saveSettings();
    toast("Debug is now in Settings");
    renderSettings(el);
  });
}

/** Takes the Debug page out of Settings again, and stops its frame rate counter. */
function hideDebug() {
  Store.settings.debug = false;
  Store.settings.showFps = false;
  saveSettings();
  stopFps();
  goBack();
}
