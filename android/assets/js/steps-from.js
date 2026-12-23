// Settings › Health Connect › Steps from: which app's steps count, for when several write them (a watch's app and
// the phone's own step counter). A day the chosen app has nothing for gets Health Connect's total of all apps.
// Changing it reads all steps again (stepsCurrent in store.js; the reading is in StepDays.java).
"use strict";

/** The card; empty while there is nothing to choose: one source, and nothing else picked before. */
function stepsFromCard() {
  const apps = Store.data.stepSources || {}, now = Store.settings.stepSource;
  const keys = Object.keys(apps).sort((a, b) => apps[b].yesterday - apps[a].yesterday);
  if (now === "auto" && keys.length < 2) return "";
  if (now !== "auto" && now !== "all" && !apps[now]) keys.push(now); // picked before, but it wrote nothing lately
  const rows = [stepsFromRow("auto", "Automatic", "Samsung Health when it has steps, otherwise all combined"),
    ...keys.map((k) => stepsFromRow(k, stepAppName(k), apps[k] ? `${fmtInt(apps[k].yesterday)} steps yesterday` : "Nothing in the last 30 days")),
    stepsFromRow("all", "All combined", "Health Connect's own total, by its order of apps")];
  return `<div class="card"><h2>Steps from</h2><div class="small mute" style="margin-bottom:6px;line-height:1.5">More than one app counts your steps. Pick the one whose number is right; days it has nothing for use all combined.</div>
    <div role="radiogroup" aria-label="Steps from">${rows.join("")}</div></div>`;
}

function stepsFromRow(value, name, sub) {
  return `<label class="srcrow"><span>${esc(name)}<small>${esc(sub)}</small></span><input type="radio" name="stepsFrom" value="${esc(value)}"${Store.settings.stepSource === value ? " checked" : ""}></label>`;
}

/** The app's name: the one the app knows, else the installed app's own, else its package. */
function stepAppName(pkg) {
  const known = sourceName([pkg]), a = (Store.data.stepSources || {})[pkg];
  return known !== pkg ? known : (a && a.name) || pkg;
}

function bindStepsFrom(el) {
  $("#stepsFrom", el).addEventListener("change", (e) => {
    Store.settings.stepSource = e.target.value;
    saveSettings();
    syncNow(false); // reads all steps again; when a sync is underway, right after it
    toast("Reading your steps again…");
  });
}

/** The apps that wrote steps: kept, so the card is there at once the next time. */
window.onStepSources = function (apps) {
  if (JSON.stringify(apps) === JSON.stringify(Store.data.stepSources)) return;
  Store.data.stepSources = apps;
  saveData();
  const box = $("#stepsFrom");
  if (box) box.innerHTML = stepsFromCard();
};
