// Sleep, Weeks: a bar per week (the average score of its nights) that you scroll through, and the
// selected week as tiles: average score and time asleep, sleep debt against your target, how
// regular bedtimes and wake-ups were, and its nights in a row (tap one to open it in Days).
"use strict";

/** Days and Weeks for Sleep (no Months: a month's average hardly moves). */
function sleepChips(on) {
  return pillChips(on, [["days", "Night"], ["weeks", "Week"]]);
}

function renderSleepWeeks(el, all, dates) {
  const today = todayStr(), items = sleepWeekItems(all, dates[0], today);
  if (!SleepView.week || !items.some((x) => x.key === SleepView.week)) SleepView.week = items[items.length - 1].key;
  el.innerHTML = tabBar("Sleep") + sleepChips("weeks") + `<div class="chartcap">Average score per week</div>` +
    scrollBars("weekBars", items, { height: 90, selected: SleepView.week, width: 42, gap: 8 }) +
    `<div id="weekBody">${weekBody(all, SleepView.week, today)}</div>`;
  bindSleepWeeks(el, all, items, today);
}

/** One bar per week from the first night on: the average score of the nights in it. */
function sleepWeekItems(all, first, today) {
  return weekBuckets(first, today).map((x) => {
    const scores = x.dates.filter((d) => all.has(d)).map((d) => scoreFor(d, all).score);
    const v = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    return { ...x, value: v, aria: `${x.name}: average score ${v || "–"}` };
  });
}

/** The selected week: its numbers as tiles and its nights. */
function weekBody(all, monday, today) {
  const days = dateRange(addDays(monday, 6), 7), w = weekSleep(all, days);
  const end = days[6] > today ? today : days[6];
  if (!w.nights.length) return `<div class="card"><div class="empty">No nights recorded this week.</div></div>`;
  const target = Store.settings.sleepTargetMin;
  const range = (r) => `${minClock(r.min)}–${minClock(r.max)}`;
  return `<div class="card"><div class="head"><h2>Week · ${esc(daySpan(monday, end))}</h2><span class="small mute">${w.nights.length} of ${days.filter((d) => d <= today).length} nights</span></div>
    ${statGrid([statTile("Score", w.score, "avg", w.nights.length > 1 ? `${Math.min(...w.nights.map((n) => n.score))}–${Math.max(...w.nights.map((n) => n.score))}` : ""), statTile("Asleep", fmtHmShort(w.asleep), "a night", `target ${fmtHmShort(target)}`)])}
    ${statGrid([statTile("Sleep debt", w.debt ? fmtHmShort(w.debt) : "None", "", w.debt ? "below target" : "every night on target", w.debt ? "down" : "up"),
      statTile("Deep sleep", fmtHmShort(w.deep), "a night", `REM ${fmtHmShort(w.rem)} a night`)])}
    ${statGrid([statTile("Bedtime", minClock(w.bed.avg), "avg", w.nights.length > 1 ? range(w.bed) : ""), statTile("Wake-up", minClock(w.wake.avg), "avg", w.nights.length > 1 ? range(w.wake) : "")])}
    ${weekNights(all, days, today, w)}</div>`;
}

/** Averages, debt and the earliest and latest bedtime and wake-up of the nights on these dates. */
function weekSleep(all, days) {
  const target = Store.settings.sleepTargetMin;
  const nights = days.filter((d) => all.has(d)).map((d) => ({ date: d, ...scoreFor(d, all) }));
  const avg = (f) => nights.reduce((a, n) => a + f(n), 0) / (nights.length || 1);
  const spread = (f) => ({ min: Math.min(...nights.map(f)), max: Math.max(...nights.map(f)), avg: Math.round(avg(f)) });
  return {
    nights,
    score: Math.round(avg((n) => n.score)),
    asleep: avg((n) => n.stats.asleepMin),
    deep: avg((n) => n.stats.deepMin),
    rem: avg((n) => n.stats.remMin),
    debt: nights.reduce((a, n) => a + Math.max(0, target - n.stats.asleepMin), 0),
    bed: spread((n) => eveningMin(n.session.start)),
    wake: spread((n) => eveningMin(n.session.end)),
  };
}

/** Minutes after 18:00, so bedtimes either side of midnight compare and subtract correctly. */
function eveningMin(t) {
  const d = new Date(t);
  return (d.getHours() * 60 + d.getMinutes() - 18 * 60 + 1440) % 1440;
}

/** Back from minutes after 18:00 to a clock time. */
function minClock(m) {
  const x = (m + 18 * 60) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
}

/** The week's nights, Monday to Sunday: the score, a bar, best and worst marked; tap to open the night. */
function weekNights(all, days, today, w) {
  const scores = w.nights.map((n) => n.score), best = Math.max(...scores), worst = Math.min(...scores);
  const cols = days.map((d) => {
    const n = w.nights.find((x) => x.date === d), name = DAY_NAMES[dateObj(d).getDay()].slice(0, 1);
    if (!n) return `<span class="wn ${d > today ? "future" : "none"}"><b class="num">–</b><i></i>${name}</span>`;
    const tag = scores.length > 1 && n.score === best ? "best" : scores.length > 1 && n.score === worst ? "worst" : "";
    return `<button class="wn ${tag}" data-night="${d}" aria-label="${esc(fmtDayLong(d))}: score ${n.score}"><b class="num">${n.score}</b><i><em style="height:${n.score}%"></em></i>${name}</button>`;
  }).join("");
  return `<div class="gstrip"><div class="gstrip-h"><span class="k">Nights</span><span class="small mute">tap to open</span></div><div class="wnights">${cols}</div></div>`;
}

function bindSleepWeeks(el, all, items, today) {
  const bars = $("#weekBars", el);
  const select = (key) => {
    SleepView.week = key;
    selectBar(bars, key);
    $("#weekBody", el).innerHTML = weekBody(all, key, today);
  };
  bindScrollBars(bars, SleepView.week, select);
  onBarsRest(bars, (i) => { if (items[i].key !== SleepView.week) select(items[i].key); });
  bindSleepRange(el);
  $("#weekBody", el).addEventListener("click", (e) => {
    const n = e.target.closest("[data-night]");
    if (!n) return;
    SleepView.range = "days";
    SleepView.date = n.dataset.night;
    renderSleep(el);
    window.scrollTo(0, 0);
  });
}

/** The Days / Weeks chips, and swiping sideways between them. */
function bindSleepRange(el) {
  const go = (r, dir) => {
    SleepView.range = r;
    renderSleep(el);
    if (!dir) window.scrollTo(0, 0); // a swipe brings its own slide (swipeRanges)
  };
  for (const b of el.querySelectorAll("[data-range]")) b.addEventListener("click", () => { const from = pillAt(el); go(b.dataset.range, 0); slidePill(el, from); });
  swipeRanges(el, ["days", "weeks"], () => SleepView.range, go,
    (r, box) => { box._key = sleepPeekKey(); renderOff(SleepView, () => { SleepView.range = r; }, renderSleep, box); },
    (r, box) => { // the page drawn ahead is kept when nothing changed since
      if (box._key !== sleepPeekKey()) return false;
      SleepView.range = r;
      return true;
    });
}

/** What a Sleep page drawn ahead depends on, besides the range. */
function sleepPeekKey() { return JSON.stringify([SleepView.date, SleepView.week, SleepView.newest, todayStr(), PageKeep.rev]); }
