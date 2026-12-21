// Sleep, Days: your nights in a row you scroll sideways through (bar height is the score); the
// selected night opens below with its score, why it is that number, and the stages. Weeks: sleep-weeks.js.
"use strict";

const SleepView = { range: "days", date: null, newest: null, week: null };

function renderSleep(el, opts) {
  if (el.classList.contains("swbody")) el = el.parentElement; // a page kept from a swipe: draw the whole page
  const all = nights();
  const dates = [...all.keys()].sort();
  if (!dates.length) {
    el.innerHTML = tabBar("Sleep") + `<div class="card"><div class="empty">No sleep recorded yet. Wear your watch to bed and it shows up here the next morning.</div></div>`;
    return;
  }
  if (opts && opts.entered) SleepView.range = "days";
  if (SleepView.range === "weeks") return renderSleepWeeks(el, all, dates);
  pickNight(dates, opts && opts.entered);
  el.innerHTML = tabBar("Sleep") + sleepChips("days") + nightsScroller(all, dates) + `<div id="sleepBody">${nightBody(all, dates)}</div>`;
  bindSleepControls(el, dates);
}

/** Open on last night when you come into Sleep, and move along when a newer night syncs in
 *  while last night was showing; otherwise keep the night you picked. */
function pickNight(dates, entered) {
  const newest = dates[dates.length - 1];
  const wasNewest = SleepView.date === SleepView.newest;
  if (entered || wasNewest || !dates.includes(SleepView.date)) SleepView.date = newest;
  SleepView.newest = newest;
}

/** Everything about the selected night. */
function nightBody(all, dates) {
  const sc = scoreFor(SleepView.date, all);
  const body = sleepSummary(sc) + stagesCard(sc) + whyCard(sc, weekAverage(all, dates)) + nightHrCard(SleepView.date);
  requestNightHr(SleepView.date, sc.session);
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

/** The average score of the 7 nights up to the selected one. */
function weekAverage(all, dates) {
  const i = dates.indexOf(SleepView.date);
  const shown = dates.slice(Math.max(0, i - 6), i + 1);
  return Math.round(shown.reduce((a, d) => a + scoreFor(d, all).score, 0) / shown.length);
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
  bindWhy(el);
  onBarsRest(bars, (i) => { if (dates[i] !== SleepView.date) select(dates[i]); });
  bindSleepRange(el);
}

registerPage("pSleep", renderSleep);
