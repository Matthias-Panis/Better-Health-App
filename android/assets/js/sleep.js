// Sleep: your nights in a row you scroll sideways through (bar height is the score); the night in
// the middle opens below with its score, why it is that number, and the stages.
"use strict";

const SleepView = { date: null, lowHr: {} };

function renderSleep(el) {
  const all = nights();
  const dates = [...all.keys()].sort();
  if (!dates.length) {
    el.innerHTML = tabBar("Sleep") + `<div class="card"><div class="empty">No sleep recorded yet. Wear your watch to bed and it shows up here the next morning.</div></div>`;
    return;
  }
  if (!SleepView.date || !all.has(SleepView.date)) SleepView.date = dates[dates.length - 1];
  el.innerHTML = tabBar("Sleep") + nightsScroller(all, dates) + `<div id="sleepBody">${nightBody(all, dates)}</div>`;
  bindSleepControls(el, dates);
}

/** Everything about the selected night. */
function nightBody(all, dates) {
  const sc = scoreFor(SleepView.date, all);
  const body = sleepSummary(sc) + stagesCard(sc) + whyCard(sc) + weekCard(all, dates);
  requestLowHr(sc.session);
  return body;
}

/** Every night (up to 400), oldest first, as scrollable bars of the score. */
function nightsScroller(all, dates) {
  const items = dates.slice(-400).map((d) => {
    const o = dateObj(d), sc = scoreFor(d, all).score;
    return { key: d, label: DAY_NAMES[o.getDay()], sub: o.getDate() === 1 ? MONTHS[o.getMonth()] : String(o.getDate()),
      value: sc, top: String(sc), hit: sc >= 80, now: d === todayStr(), aria: `Night to ${fmtDayLong(d)}, score ${sc}` };
  });
  return scrollBars("nightBars", items, { height: 90, selected: SleepView.date });
}

function sleepSummary(sc) {
  return `<div style="display:flex;align-items:center;gap:20px;margin:10px 18px 0">${scoreRing(sc.score, scoreWord(sc.score))}
    <div style="display:flex;flex-direction:column;gap:8px">
      <div><div class="small mute">Asleep</div><div class="num" style="font-size:21px;font-weight:700;line-height:1.2">${fmtHm(sc.stats.asleepMin)}</div></div>
      <div><div class="small mute">In bed</div><div class="num" style="font-size:15px;font-weight:700">${fmtClock(sc.session.start)} – ${fmtClock(sc.session.end)}</div></div>
    </div></div>`;
}

function stagesCard(sc) {
  const st = sc.stats;
  if (!st.hasStages) return `<div class="card"><h2>Stages</h2><div class="empty">No stages for this night (they need the watch).</div></div>`;
  const leg = (label, color, min) => `<div><div><em style="background:${color}"></em>${label}</div><b class="num" style="font-size:14px">${fmtHmShort(min)}</b></div>`;
  return `<div class="card"><h2 style="margin-bottom:12px">Stages</h2>${hypnogram(sc.session)}
    <div class="legend4">${leg("Deep", "var(--deep)", st.deepMin)}${leg("Light", "var(--light)", st.lightMin)}${leg("REM", "var(--rem)", st.remMin)}${leg("Awake", "var(--awake)", st.awakeMin)}</div></div>`;
}

function whyCard(sc) {
  const worst = weakestPart(sc);
  const rows = sc.parts.map((p) => whyRow(p, worst && worst.key === p.key)).join("");
  return `<div class="card" style="padding-bottom:6px"><div class="head" style="margin-bottom:4px"><h2>Why ${sc.score}?</h2><span class="small mute">Points per part</span></div>${rows}</div>`;
}

function whyRow(p, worst) {
  const low = p.points / p.max < 0.6;
  return `<div class="why ${low ? "low" : ""}"><div class="head"><b style="font-weight:600">${esc(p.label)}</b><b class="num pts">${Math.round(p.points)}<span class="mute" style="font-weight:500"> / ${p.max}</span></b></div>
    <div class="mb" style="background:var(--soft)"><i style="width:${clampPct(p.points / p.max)};background:var(--tealtx)"></i></div>
    <p>${esc(whyText(p))}${worst ? " This cost the most points." : ""}</p></div>`;
}

/** One plain sentence on what a part is based on. */
function whyText(p) {
  const d = p.detail;
  if (p.key === "duration") return `${fmtHm(d.asleepMin)} asleep, your target is ${fmtHm(d.targetMin)}.`;
  if (p.key === "deep") {
    const sh = Math.round(d.share * 100);
    return `${fmtHm(d.deepMin)} of deep sleep, ${sh}% of your sleep${sh >= 18 ? ", enough for physical recovery" : " (18% or more scores full marks)"}.`;
  }
  if (p.key === "rem") {
    const sh = Math.round(d.share * 100);
    return `${fmtHm(d.remMin)} of REM sleep, ${sh}% of your sleep${sh >= 22 ? ", enough for mental recovery" : " (22% or more scores full marks)"}.`;
  }
  if (p.key === "cycles") return `${d.cycles} sleep ${d.cycles === 1 ? "cycle" : "cycles"}, counted by your REM periods${d.cycles >= 4 ? ", a full night" : " (4 or more scores full marks)"}.`;
  if (p.key === "restfulness") return `Awake ${d.awakenings === 1 ? "once" : d.awakenings + " times"}, ${fmtHm(d.awakeMin)} in total after falling asleep${d.awakeMin <= 30 ? ", normal for a night" : " (up to 30 m is normal)"}.`;
  const off = (m) => `${fmtHm(Math.abs(m))} ${m > 0 ? "later" : "earlier"}`;
  const bed = Math.abs(d.bedOffMin) < 30 ? "Bedtime around your usual time" : `Bedtime ${off(d.bedOffMin)} than usual`;
  const wake = Math.abs(d.wakeOffMin) < 30 ? "woke up around your usual time" : `woke up ${off(d.wakeOffMin)}`;
  return `${bed}, ${wake} (compared with your last ${d.nights} nights).`;
}

/** The average of the 7 nights up to this one, and the lowest heart rate of this night. */
function weekCard(all, dates) {
  const i = dates.indexOf(SleepView.date);
  const shown = dates.slice(Math.max(0, i - 6), i + 1);
  const avg = Math.round(shown.reduce((a, d) => a + scoreFor(d, all).score, 0) / shown.length);
  const low = SleepView.lowHr[SleepView.date];
  return `<div class="card" style="padding-top:6px;padding-bottom:6px">
    <div class="kv"><span class="mute">Average of ${shown.length} nights up to this one</span><b class="num">${avg}</b></div>
    <div class="kv" id="lowHr"><span class="mute">Lowest heart rate</span><b class="num">${low ? `${low.bpm} bpm <span class="mute" style="font-weight:500">at ${fmtClock(low.t)}</span>` : "–"}</b></div></div>`;
}

/** The lowest heart rate of the night comes from the heart rate samples, read once per night. */
function requestLowHr(s) {
  if (SleepView.lowHr[SleepView.date] !== undefined) return;
  SleepView.lowHr[SleepView.date] = null;
  Bridge.session("sleep:" + SleepView.date, s.start, s.end, { start: s.start, end: s.end, distance: 0 });
}

/** Called from main.js when the samples of a "sleep:<date>" request arrive. */
function onSleepHr(date, res) {
  const hr = (res.hr || []).map(([t, bpm]) => ({ t, bpm }));
  if (!hr.length) return;
  const low = hr.reduce((a, b) => (b.bpm < a.bpm ? b : a));
  SleepView.lowHr[date] = low;
  if (current() === "pSleep" && SleepView.date === date) {
    const el = $("#lowHr b");
    if (el) el.innerHTML = `${low.bpm} bpm <span class="mute" style="font-weight:500">at ${fmtClock(low.t)}</span>`;
  }
}

function bindSleepControls(el, dates) {
  const bars = $("#nightBars", el);
  const select = (d) => {
    SleepView.date = d;
    for (const c of bars.querySelectorAll(".col.sel")) c.classList.remove("sel");
    const col = bars.querySelector(`.col[data-key="${d}"]`);
    if (col) col.classList.add("sel");
    $("#sleepBody", el).innerHTML = nightBody(nights(), dates);
  };
  bindScrollBars(bars, SleepView.date, select);
  onSwipe($("#sleepBody", el), (dir) => {
    const i = dates.indexOf(SleepView.date) + dir;
    if (i >= 0 && i < dates.length) { select(dates[i]); scrollBarsTo(bars, dates[i], true); }
  });
}

registerPage("pSleep", renderSleep);
