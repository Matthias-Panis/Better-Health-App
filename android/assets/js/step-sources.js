// Debug: the steps each app wrote per day, next to the total the app shows. Health Connect combines the
// sources into that total itself, so this is where a difference with Samsung Health can be seen.
"use strict";

/** The card with the last 8 days, newest first; nothing until the probe has answered. */
function stepSourcesCard(probe) {
  const days = probe && probe.StepsRecord && probe.StepsRecord.days;
  if (!days || !Object.keys(days).length) return "";
  const rows = Object.keys(days).sort().reverse().map((d) => stepSourcesDay(d, days[d])).join("");
  return `<div class="card"><h2>Steps per source</h2><table class="t">${rows}</table></div>`;
}

/** One day: the total shown in the app, then a line per source with its steps and the hours it covers. */
function stepSourcesDay(date, apps) {
  const lines = Object.keys(apps).sort((a, b) => apps[b].steps - apps[a].steps).map((o) => {
    const a = apps[o];
    return `<tr><td class="small mute">${esc(sourceName([o]))} · ${fmtInt(a.n)} ${a.n === 1 ? "record" : "records"}, ${fmtClock(a.from)}–${fmtClock(a.to)}</td><td class="small">${fmtInt(a.steps)}</td></tr>`;
  }).join("");
  return `<tr><td><b>${esc(fmtDay(date))}</b> · shown in the app</td><td><b>${fmtInt(stepsOn(date))}</b></td></tr>${lines}`;
}
