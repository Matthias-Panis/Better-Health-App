// The Performance page (from Activities): how fit you are and whether you are getting fitter.
// Race predictions, efficiency, fitness and form, and easy versus hard; the numbers in perf-data.js.
"use strict";

const FORM_WORDS = {
  fresh: ["Fresh", "Rested: a good moment for a hard session or a race."],
  balanced: ["Balanced", "Training and rest are in balance."],
  building: ["Building", "Tired from recent training, the kind that builds fitness. Keep the easy days easy."],
  tired: ["Very tired", "Much more load than you are used to. A few easy days or rest would help."],
  unknown: ["Not enough data yet", "This needs a few weeks of workouts with heart rate."],
};

function renderPerf(el) {
  const bar = pageBar("Performance", "From your runs and workouts");
  if (perfRuns().length < 3) {
    el.innerHTML = bar + `<div class="card"><div class="empty">Record a few runs with heart rate (10 minutes and 1.5 km or more) to see your performance.</div></div>`;
    return;
  }
  const f = perfFitness();
  el.innerHTML = bar + (f ? raceCard(f) : "") + effCard(perfEfficiency()) + loadCard(perfLoad()) + mixCard(perfMix()) + perfHowCard();
  bindPerfZoom(el);
}

/** "1:10 faster" (good) or "0:20 slower", against three months ago. */
function perfChange(now, before) {
  if (before == null || !Number.isFinite(before)) return "";
  const d = Math.round(now - before);
  if (Math.abs(d) < 1) return `<span class="mute">same as 3 months ago</span>`;
  return `<span class="${d < 0 ? "good" : "worse"}">${fmtDuration(Math.abs(d))} ${d < 0 ? "faster" : "slower"}</span>`;
}

function raceCard(f) {
  const rows = racePredictions(f).map((r) => `<div class="race"><b>${r.label}</b><span class="rt num">${fmtDuration(r.sec)}</span>
    <span class="rp num">${fmtPace(r.sec / (r.m / 1000))} /km</span><small>${perfChange(r.sec, r.before)}</small></div>`).join("");
  const r = f.run, min = (r.end - r.start) / 1000;
  return `<div class="card"><div class="head"><h2>Race predictions</h2></div>
    <div class="small mute" style="margin-bottom:4px">From your fastest run of the last 12 weeks: <button class="linkbtn" data-open="pRun" data-id="${esc(r.id)}">${fmtKm(r.distance)} km in ${fmtDuration(min)}, ${esc(fmtDay(localDate(r.start)))}</button>.
    Most runs are not all-out, so a race or a hard run will likely raise these. The longer races also need the training for the distance.</div>${rows}</div>`;
}

function effCard(e) {
  if (!e) return "";
  const change = e.before ? perfChange(e.pace, e.before) : "";
  return `<div class="card"><div class="head"><h2>Efficiency</h2><span class="small mute">last 12 months</span></div>
    <div class="bigline"><span class="num big">${fmtPace(e.pace)}</span><span class="u">/km at ${e.hr} bpm</span></div>
    <div class="small mute" style="margin:2px 0 4px">${change ? `${change} than 3 months ago. ` : ""}The pace your heart carries you at: faster at the same heart rate means fitter.</div>
    ${perfZoomChart("eff", [{ pts: e.line, cls: "teal" }], { pace: true, fmt: fmtPace, label: "Pace at the same heart rate over time" }, [""])}</div>`;
}

function loadCard(days) {
  if (!days || !days.length) return "";
  const last = days[days.length - 1], state = formState(last.fitness, last.form), [word, text] = FORM_WORDS[state];
  const cell = (k, v) => `<div><div class="k">${k}</div><div class="n num">${v}</div></div>`;
  const pts = (key) => days.map((d) => ({ t: dayStartMs(d.date), v: d[key] }));
  return `<div class="card"><div class="head"><h2>Fitness and form</h2><span class="small mute">last 4 months</span></div>
    <div class="formword ${state}">${word}</div><div class="small mute">${text}</div>
    <div class="trio">${cell("Fitness", Math.round(last.fitness))}${cell("Fatigue", Math.round(last.fatigue))}${cell("Form", `${last.form > 0.5 ? "+" : ""}${Math.round(last.form)}`)}</div>
    ${perfZoomChart("load", [{ pts: pts("fitness"), cls: "teal" }, { pts: pts("fatigue"), cls: "fatigue" }], { label: "Fitness and fatigue over time", fmt: (v) => String(Math.round(v)) }, ["Fitness", "Fatigue"])}
    <div class="plegend"><span><i class="psw"></i>Fitness, the last 6 weeks</span><span><i class="psw fatigue"></i>Fatigue, the last week</span></div>
    ${loadExplain()}</div>`;
}

/** What fitness, fatigue and form mean, in plain words, with an example from your own heart rate. */
function loadExplain() {
  const max = Store.settings.maxHr, rest = restingAround(todayStr()) || 60;
  const easy = Math.round(trimp(30, Math.round(max * 0.72), rest, max)), hard = Math.round(trimp(30, Math.round(max * 0.88), rest, max));
  return `<details class="loadhelp"><summary>What do these numbers mean?</summary><div class="small mute">
    Every workout with heart rate gets points for how long and how hard it was. For you, 30 minutes easy is about ${easy} points, 30 minutes hard about ${hard}.
    <b>Fitness</b> is your average a day over about 6 weeks: what your body is used to. <b>Fatigue</b> is the same over the last week.
    <b>Form</b> is fitness minus fatigue: above zero you are fresh, below zero you have trained more lately than you are used to.
    That is normal while building up; rest a few days before a race so it turns positive.</div></details>`;
}

function mixCard(weeks) {
  const sum = (k) => weeks.reduce((a, w) => a + w[k], 0), total = sum("easy") + sum("mod") + sum("hard");
  if (!total) return "";
  const max = Store.settings.maxHr;
  return `<div class="card"><div class="head"><h2>Easy and hard</h2><span class="small mute">minutes a week, all workouts</span></div>
    <div class="small mute" style="margin-bottom:8px">${mixAdvice(weeks)}</div>${perfMixBars(weeks)}${mixSports(weeks, total)}
    <div class="plegend"><span><i class="psw box easy"></i>Easy, under ${Math.round(max * PERF_EASY)} bpm</span><span><i class="psw box mod"></i>Moderate</span><span><i class="psw box hard"></i>Hard, ${Math.round(max * PERF_HARD)}+</span></div></div>`;
}

/** The 80/20 advice, on running only: gym and walks say nothing about how easy your runs are. */
function mixAdvice(weeks) {
  const run = weeks.reduce((a, w) => a + w.run, 0);
  if (!run) return "Every workout with heart rate, by its average against your max.";
  const easy = Math.round((weeks.reduce((a, w) => a + w.runEasy, 0) / run) * 100);
  return easy >= 70 ? `Good: ${easy}% of your running is easy.` : `${easy}% of your running is easy. Most runners get fitter with about 80% easy: slower than feels natural, so the hard days can be hard.`;
}

/** Each sport's share of the minutes over these weeks, biggest first: "Running 62% · Strength 30% · Walking 8%". */
function mixSports(weeks, total) {
  const by = {};
  for (const w of weeks) for (const k of Object.keys(w.sports)) by[k] = (by[k] || 0) + w.sports[k];
  const parts = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} ${Math.round((v / total) * 100)}%`);
  return parts.length > 1 ? `<div class="small mute num" style="margin-top:8px">${parts.join(" · ")}</div>` : "";
}

function perfHowCard() {
  return `<div class="card"><div class="head"><h2>How it is worked out</h2></div><div class="small mute" style="line-height:1.5">
    Race times use Daniels and Gilbert's running formulas, from your fastest run of the last 12 weeks (3 km and 12 minutes or more). Efficiency is your speed divided by your heart rate per run,
    shown as a pace at one heart rate (a 4-week middle value, so one hot or hilly run hardly moves it). Fitness and fatigue add up every workout
    with heart rate, weighted by how hard it was (Banister's training load), over about 6 weeks and 1 week; form is the difference.
    Easy and hard go by each workout's average heart rate against your max of ${Store.settings.maxHr} bpm, so set that in Settings.</div></div>`;
}

/** The card on Activities that opens the page: a race time and your form. */
function perfLink() {
  if (perfRuns().length < 3) return "";
  const f = perfFitness(), load = perfLoad(), last = load && load[load.length - 1];
  const parts = [f ? `10K in ${fmtDuration(raceSeconds(f.now, 10000))}` : "", last ? `form: ${FORM_WORDS[formState(last.fitness, last.form)][0].toLowerCase()}` : ""].filter(Boolean);
  return `<button class="card reclink" data-open="pPerf"><span class="ico">${icon("gauge")}</span>
    <span><b>Performance</b><small>${esc(parts.join(" · ") || "Your fitness and progress")}</small></span>${icon("next")}</button>`;
}

registerPage("pPerf", renderPerf);
