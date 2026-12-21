// On a run's page: how it compares with your runs of about the same distance in the half year
// before it (perf-data.js), in pace, heart rate and efficiency.
"use strict";

function runCompareCard(s) {
  if (!isRunType(s) || !s.distance || !s.avgHr || s.end - s.start < 10 * 60000) return "";
  const like = similarRuns(s);
  if (like.length < 3) return "";
  const sec = (x) => (x.end - x.start) / 1000, pace = (x) => sec(x) / (x.distance / 1000);
  const eff = (x) => efficiency(x.distance, sec(x), x.avgHr);
  const usualPace = median(like.map(pace)), usualHr = median(like.map((x) => x.avgHr)), usualEff = median(like.map(eff));
  const dPace = pace(s) - usualPace, dHr = s.avgHr - usualHr, dEff = (eff(s) / usualEff - 1) * 100;
  const row = (k, v, note, good) => `<div class="kv"><span class="mute">${k}</span><span><b class="num">${v}</b> <small class="${good == null ? "mute" : good ? "good" : "worse"}">${note}</small></span></div>`;
  const paceNote = Math.abs(dPace) < 2 ? "your usual" : `${fmtPace(Math.abs(dPace))} ${dPace < 0 ? "faster" : "slower"} than usual`;
  const hrNote = Math.abs(dHr) < 2 ? "your usual" : `${Math.round(Math.abs(dHr))} bpm ${dHr < 0 ? "lower" : "higher"}`;
  const effNote = Math.abs(dEff) < 1.5 ? "your usual" : `${Math.round(Math.abs(dEff))}% ${dEff > 0 ? "better" : "lower"}`;
  const verdict = dEff >= 1.5 ? "More efficient than your usual run like this: a good sign." : dEff <= -3 ? "Less efficient than usual: heat, hills, tiredness or a hard effort can all do that." : "About your usual for a run like this.";
  return `<div class="card"><div class="head"><h2>Compared with your runs</h2><span class="small mute">${like.length} like it</span></div>
    <div class="small mute" style="margin-bottom:4px">Runs of ${fmtKm(s.distance * 0.75)}–${fmtKm(s.distance * 1.25)} km in the half year before. ${verdict}</div>
    ${row("Pace", `${fmtPace(pace(s))} /km`, paceNote, Math.abs(dPace) < 2 ? null : dPace < 0)}
    ${row("Heart rate", `${Math.round(s.avgHr)} bpm`, hrNote, Math.abs(dHr) < 2 ? null : dHr < 0)}
    ${row("Efficiency", `${eff(s).toFixed(2)} m a beat`, effNote, Math.abs(dEff) < 1.5 ? null : dEff > 0)}
    <button class="sec" data-open="pPerf" style="margin-top:10px">Your performance</button></div>`;
}
