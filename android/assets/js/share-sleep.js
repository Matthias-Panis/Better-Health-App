// Share image for Sleep: the night picked on the Sleep page (last night by default) with its score,
// time asleep and stages through the night; without stages, the scores of the last 7 nights.
"use strict";

function shareSleep(page) {
  const all = nights(), dates = [...all.keys()].sort();
  if (!dates.length) return null;
  const date = dates.includes(SleepView.date) ? SleepView.date : dates[dates.length - 1], sc = scoreFor(date, all), st = sc.stats;
  const s = scNew(page);
  let y = scHeader(s, "Sleep", `${fmtClock(sc.session.start)} – ${fmtClock(sc.session.end)} · night to ${fmtDay(date)}`, s.c.accent, date);
  y = scHero(s, y, String(sc.score), scoreWord(sc.score));
  y = scStats(s, y, st.hasStages
    ? [{ k: "Asleep", v: fmtHmShort(st.asleepMin) }, { k: "Deep", v: fmtHmShort(st.deepMin) }, { k: "REM", v: fmtHmShort(st.remMin) }]
    : [{ k: "Asleep", v: fmtHmShort(st.asleepMin) }, { k: "In bed", v: fmtHmShort((sc.session.end - sc.session.start) / MIN_MS) }]);
  const box = scPanel(s, y + 20);
  if (st.hasStages) scStages(s, box, sc.session, st, sleepStageColors(page));
  else scBars(s, box, dates.slice(-7).map((d) => ({ v: scoreFor(d, all).score, label: DAY_NAMES[dateObj(d).getDay()].slice(0, 2) })), { goal: 80, goalText: "Score 80" });
  scFooter(s);
  return s.cv;
}

/** The stage colors of the Sleep page (Settings › Colors). */
function sleepStageColors(page) {
  const cs = getComputedStyle(page), v = (n, d) => cs.getPropertyValue(n).trim() || d;
  return { awake: v("--awake", "#e3a23b"), rem: v("--rem", "#2f9aa3"), light: v("--light", "#8fcfd3"), deep: v("--deep", "#0a4f56") };
}

/** Four lanes across the night (awake, REM, light, deep), times under them and minutes per stage. */
function scStages(s, box, night, st, col) {
  const rows = [["awake", "Awake", st.awakeMin], ["rem", "REM", st.remMin], ["light", "Light", st.lightMin], ["deep", "Deep", st.deepMin]];
  const labelW = 120, x0 = box.x + labelW, w = box.w - labelW, gap = 22, laneH = Math.min(90, (box.h - 130 - 3 * gap) / 4), span = night.end - night.start || 1;
  rows.forEach(([key, label], i) => {
    const y = box.y + i * (laneH + gap);
    scText(s, label, box.x, y + laneH / 2 + 10, 28, { color: s.c.mute });
    scRound(s, x0, y, w, laneH, 14, s.c.track);
    for (const g of night.stages) {
      if (!(g.stage === key || (key === "awake" && g.stage === "out"))) continue;
      const a = Math.max(0, (g.start - night.start) / span), b = Math.min(1, (g.end - night.start) / span);
      if (b > a) scRound(s, x0 + a * w, y, Math.max(4, (b - a) * w), laneH, 8, col[key]);
    }
  });
  const ty = box.y + 4 * laneH + 3 * gap + 36;
  [0, 1 / 3, 2 / 3, 1].forEach((f, i) => scText(s, fmtClock(night.start + f * span), x0 + f * w, ty, 26,
    { color: s.c.mute, align: i === 0 ? "left" : i === 3 ? "right" : "center" }));
  const cw = box.w / 4, ly = box.y + box.h - 10;
  rows.forEach(([key, label, min], i) => {
    const x = box.x + i * cw;
    scRound(s, x, ly - 22, 22, 22, 6, col[key]);
    const lw = scText(s, label, x + 32, ly, 28, { color: s.c.mute });
    scText(s, fmtHmShort(min), x + 40 + lw, ly, 28, { weight: 700, max: cw - lw - 48 });
  });
}
