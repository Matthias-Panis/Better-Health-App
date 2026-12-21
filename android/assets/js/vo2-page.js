// VO2 max: its own page, opened from the card on Activities and the banner on Home. The value and
// how it moved, the year as a chart, the runs the estimate is made of (tap one to open it), and how
// it is worked out. Without a value yet it says what is missing, rather than showing nothing.
"use strict";

/** The runs of the last six weeks the estimate uses, newest first: {s, v}. */
function vo2RunsUsed() {
  const from = Date.now() - 42 * DAY_MS;
  return sessions().filter((s) => s.start >= from).map((s) => ({ s, v: vo2OfRun(s) })).filter((x) => x.v);
}

/** Why runs do not count yet, in a sentence; "" when there are no runs at all. */
function vo2Missing() {
  const runs = sessions().filter((s) => s.type === 33 || s.type === 34);
  if (!runs.length) return "";
  const noHr = runs.filter((s) => !s.avgHr).length, noDist = runs.filter((s) => !s.distance).length;
  const short = runs.filter((s) => s.distance && (s.end - s.start) < 20 * 60000 || (s.distance && s.distance < 3000)).length;
  const used = runs.filter((s) => vo2OfRun(s)).length;
  const parts = [noHr && `${noHr} without heart rate`, noDist && `${noDist} without distance`, short && `${short} shorter than 20 min or 3 km`].filter(Boolean);
  const busy = Backfill.busy ? " Reading heart rate and distance for your runs now…" : "";
  return `${used} of your ${runs.length} runs can be used${parts.length ? `: ${parts.join(", ")}` : ""}.${busy}`;
}

/** The card on Activities: the value and its year, or what is missing. Tap it for the page. */
function vo2Card() {
  const { points: v, estimated } = vo2Points();
  if (!v.length) {
    const why = vo2Missing();
    return why ? `<button class="card vo2card" data-open="pVo2"><div class="head"><h2>VO2 max</h2>${icon("next")}</div>
      <div class="small mute">No estimate yet. ${esc(why)}</div></button>` : "";
  }
  const last = v[v.length - 1], year = v.filter((x) => x.t >= Date.now() - 365 * DAY_MS);
  const how = estimated ? `Estimated from your runs · last run ${fmtRelDay(localDate(last.t))}` : `Measured ${fmtRelDay(localDate(last.t))}`;
  return `<button class="card vo2card" data-open="pVo2"><div class="head"><h2>VO2 max${estimated ? ` <span class="esttag">estimate</span>` : ""}</h2>
    <span class="num" style="font-size:21px;font-weight:700;color:var(--tealtx)">${last.value.toFixed(1)}${icon("next")}</span></div>
    <div class="small mute" style="margin-bottom:6px">${how} · last 12 months</div>${vo2Chart(year)}</button>`;
}

function renderVo2(el) {
  const { points: v, estimated } = vo2Points();
  const bar = pageBar("VO2 max", estimated ? "Estimated from your runs" : "From your watch");
  if (!v.length) {
    el.innerHTML = bar + `<div class="card"><div class="empty">No estimate yet. ${esc(vo2Missing() || "Record a run of 20 minutes and 3 km or more with your watch.")}</div></div>` + vo2HowCard();
    return;
  }
  el.innerHTML = bar + vo2Hero(v, estimated) + vo2ChartCard(v) + vo2RunsCard(estimated) + (estimated ? vo2HowCard() : "");
  bindVo2Chart(el, v);
}

/** The value now, and how it moved over 4 weeks and 3 months. */
function vo2Hero(v, estimated) {
  const last = v[v.length - 1];
  const before = (days) => { const t = last.t - days * DAY_MS, p = [...v].reverse().find((x) => x.t <= t); return p ? last.value - p.value : null; };
  const change = (d) => (d === null ? "–" : `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)}`);
  return `<div class="card runhero">
    <div><div class="k">Now${estimated ? ` <span class="esttag">estimate</span>` : ""}</div><div class="n num teal">${last.value.toFixed(1)}</div></div>
    <div><div class="k">4 weeks</div><div class="n num">${change(before(28))}</div></div>
    <div><div class="k">3 months</div><div class="n num">${change(before(91))}</div></div></div>`;
}

/** The runs behind the estimate, each with its own value; tap one to open it. */
/** The runs of the last 6 weeks with their own estimate: what the estimate is made of, or beside the watch's value. */
function vo2RunsCard(estimated) {
  const used = vo2RunsUsed();
  if (!used.length) return "";
  const row = ({ s, v }) => {
    const min = (s.end - s.start) / 60000;
    return `<button class="act" data-open="pRun" data-id="${esc(s.id)}"><span class="ai">${icon("run")}</span>
      <span><b>${esc(fmtDay(localDate(s.start)))}</b><small class="num">${fmtKm(s.distance)} km · ${fmtPace(min * 60 / (s.distance / 1000))} /km · ${Math.round(s.avgHr)} bpm</small></span>
      <span class="r"><b class="num">${v.toFixed(1)}</b><small>this run</small></span></button>`;
  };
  const head = estimated ? "Runs it is made of" : "Your runs";
  const note = estimated ? `The highest and lowest fifth are left out, the rest averaged. ${esc(vo2Missing())}`
    : "Samsung updates its VO2 max only now and then. Each run's own estimate, worked out by this app from pace and heart rate, shows how that run went.";
  return `<div class="card"><div class="head"><h2>${head}</h2><span class="small mute">last 6 weeks</span></div>
    <div class="small mute" style="margin-bottom:4px">${note}</div>
    ${used.map(row).join("")}</div>`;
}

function vo2HowCard() {
  const rest = restingAround(todayStr());
  return `<div class="card"><div class="head"><h2>How it is worked out</h2></div>
    <div class="small mute" style="line-height:1.5">Per run of 20 minutes and 3 km or more: the oxygen that speed takes (Daniels and Gilbert's running equation),
    divided by how hard your heart worked: between your resting heart rate (now <b class="num">${rest}</b> bpm) and your max of
    <b class="num">${Store.settings.maxHr}</b> bpm. A max set higher than your real one makes the estimate too high: set it in Settings.
    Samsung keeps its own VO2 max out of Health Connect and works it out differently, so the two can differ.</div>
    <button class="sec" data-open="pSettings" style="margin-top:10px">Max heart rate in Settings</button></div>`;
}

registerPage("pVo2", renderVo2);
