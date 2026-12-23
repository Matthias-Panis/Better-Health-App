// Share images for Home (today), Steps and Heart rate, drawn with share-canvas.js. Steps and Heart
// rate follow the chosen range: Week and Month are the last 7 or 30 days, Year (and Lifetime) the
// last 12 months, always up to today.
"use strict";

/** 950, 12.3k, 255k, 3.10M: short enough for a stat. */
const scNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e5 ? Math.round(n / 1000) + "k" : fmtK(n));

const avgOf = (vals) => { const v = vals.filter((x) => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };

/** The last 12 months up to this one: [{label: "J", dates: [...]}], the current month up to today. */
function scMonths(today) {
  const t = dateObj(today), out = [];
  for (let i = 11; i >= 0; i--) {
    const first = new Date(t.getFullYear(), t.getMonth() - i, 1, 12), last = new Date(t.getFullYear(), t.getMonth() - i + 1, 0, 12);
    const end = i === 0 ? today : localDate(last.getTime());
    out.push({ label: MONTHS[first.getMonth()][0], dates: dateRange(end, Number(end.slice(8))) });
  }
  return out;
}

/** Labels under daily bars: weekday letters for a week, every fifth day's date for a month. */
function dayLabel(date, i, n) {
  const d = dateObj(date);
  if (n <= 7) return DAY_NAMES[d.getDay()].slice(0, 2);
  return (n - 1 - i) % 5 === 0 ? String(d.getDate()) : "";
}

// ------------------------------------------------------------------ Home

function shareHome(page) {
  const today = todayStr(), s = scNew(page), goal = Store.settings.stepGoal, v = stepsOn(today);
  const y = scHeader(s, "Today", null, s.c.steps);
  scHero(s, y, fmtInt(v), `/ ${fmtInt(goal)} steps`, s.c.steps);
  scRound(s, SC.pad, y + 236, SC.W - 2 * SC.pad, 18, 9, s.c.track);
  if (v > 0) scRound(s, SC.pad, y + 236, Math.max(18, (SC.W - 2 * SC.pad) * Math.min(1, v / goal)), 18, 9, s.c.steps);
  const tiles = [homeSleepTile(s, today), homeHeartTile(s, today), homeWorkoutTile(s, today), homeWeekTile(s, today)];
  const top = y + 310, gap = 24, w = (SC.W - 2 * SC.pad - gap) / 2, h = (SC.H - 120 - top - gap) / 2;
  tiles.forEach((t, i) => scTile(s, SC.pad + (i % 2) * (w + gap), top + Math.floor(i / 2) * (h + gap), w, h, t));
  scFooter(s);
  return s.cv;
}

/** A tile: {color, label, value, unit, sub}. */
function scTile(s, x, y, w, h, t) {
  scRound(s, x, y, w, h, 36, s.c.card);
  scRound(s, x + 32, y + 40, 16, 16, 8, t.color);
  scText(s, t.label, x + 60, y + 58, 30, { weight: 600, color: s.c.mute, max: w - 92 });
  const vw = scText(s, t.value, x + 32, y + h / 2 + 52, 96, { weight: 700, color: t.color, max: w - 64 - (t.unit ? 120 : 0) });
  if (t.unit) scText(s, t.unit, x + 32 + vw + 10, y + h / 2 + 52, 30, { weight: 500, color: s.c.mute, max: w - vw - 74 });
  if (t.sub) scText(s, t.sub, x + 32, y + h - 40, 30, { color: s.c.mute, max: w - 64 });
}

function homeSleepTile(s, today) {
  const sc = scoreFor(today);
  return { color: s.c.sleep, label: "Sleep", value: sc ? String(sc.score) : "–", unit: sc ? "score" : "", sub: sc ? `${fmtHmShort(sc.stats.asleepMin)} asleep` : "No sleep recorded" };
}

function homeHeartTile(s, today) {
  const days = heartDays(), date = days[days.length - 1], d = date ? Store.data.heart[date] : null, r = latestResting(today);
  return { color: s.c.heart, label: "Resting heart rate", value: r ? String(r.bpm) : "–", unit: r ? "bpm" : "",
    sub: !d ? "No heart rate yet" : r && r.date !== date ? capFirst(fmtRelDay(r.date)) : date === today ? (d.avg ? `Average ${Math.round(d.avg)} bpm` : "Today") : fmtDay(date) };
}

/** The latest workout, from today or yesterday. */
function homeWorkoutTile(s, today) {
  const w = sessions()[0], date = w && localDate(w.start);
  if (!w || date < addDays(today, -1)) return { color: s.c.act, label: "Workout", value: "–", sub: "None today" };
  const dist = w.distance && isDistanceSport(w.type);
  return { color: s.c.act, label: exerciseName(w.type), value: dist ? fmtKm(w.distance) : fmtDuration((w.end - w.start) / 1000), unit: dist ? "km" : "",
    sub: capFirst(fmtRelDay(date)) + (dist ? ` · ${fmtDuration((w.end - w.start) / 1000)}` : "") };
}

function homeWeekTile(s, today) {
  const dates = dateRange(today, Math.max(1, (dateObj(today).getDay() + 6) % 7 + 1)); // Monday up to today
  const avg = avgOf(dates.map(stepsOn));
  return { color: s.c.steps, label: "Steps this week", value: avg ? fmtK(avg) : "–", unit: avg ? "a day" : "", sub: `${fmtInt(dates.reduce((a, d) => a + stepsOn(d), 0))} in total` };
}

// ------------------------------------------------------------------ Steps

function shareSteps(page) {
  const today = todayStr(), s = scNew(page), goal = Store.settings.stepGoal, view = StepsView.view;
  const byDay = view === "week" || view === "month";
  const groups = byDay ? dateRange(today, view === "week" ? 7 : 30).map((d, i, a) => ({ label: dayLabel(d, i, a.length), dates: [d] })) : scMonths(today);
  const dates = groups.flatMap((x) => x.dates), vals = dates.map(stepsOn), avg = avgOf(vals);
  const sub = byDay ? `Last ${dates.length} days · ${daySpan(dates[0], today)}` : `Last 12 months · ${monthSpan(dates[0], today)}`;
  let y = scHeader(s, "Steps", sub);
  y = scHero(s, y, fmtInt(avg), "steps a day");
  y = scStats(s, y, [{ k: "Total", v: scNum(vals.reduce((a, b) => a + b, 0)) }, { k: "Best day", v: scNum(Math.max(0, ...vals)) },
    { k: "Goal reached", v: String(vals.filter((v) => v >= goal).length), u: "days" }]);
  const items = groups.map((x) => ({ label: x.label, v: avgOf(x.dates.map(stepsOn)) }));
  scBars(s, scPanel(s, y + 20), items, { goal, goalText: `Goal ${fmtK(goal)}` });
  scFooter(s);
  return s.cv;
}

// ------------------------------------------------------------------ Heart rate

function shareHeart(page) {
  const today = todayStr(), s = scNew(page), view = HeartView.view, byDay = view !== "year";
  const groups = byDay ? dateRange(today, view === "week" ? 7 : 30).map((d, i, a) => ({ label: dayLabel(d, i, a.length), dates: [d] })) : scMonths(today);
  const dates = groups.flatMap((x) => x.dates), days = dates.map(heartOn);
  const sub = byDay ? `Last ${dates.length} days · ${daySpan(dates[0], today)}` : `Last 12 months · ${monthSpan(dates[0], today)}`;
  let y = scHeader(s, "Heart rate", sub);
  const rests = days.map(restingOf).filter((v) => v > 0), mins = days.map((d) => d.min).filter((v) => v > 0);
  y = scHero(s, y, rests.length ? String(Math.round(avgOf(rests))) : "–", "bpm resting");
  y = scStats(s, y, [{ k: "Daily average", v: String(Math.round(avgOf(days.map((d) => d.avg || 0))) || "–"), u: "bpm" },
    { k: "Lowest resting", v: rests.length ? String(Math.min(...rests)) : "–", u: "bpm" },
    { k: "Range", v: mins.length ? `${Math.min(...mins)}–${Math.max(...days.map((d) => d.max || 0))}` : "–", u: "bpm" }]);
  const items = groups.map((x) => {
    const ds = x.dates.map(heartOn); // a month: its average day, lowest to highest
    return { label: x.label, lo: avgOf(ds.map((d) => d.min || 0)), hi: avgOf(ds.map((d) => d.max || 0)), dot: avgOf(ds.map(restingOf)) };
  });
  scRanges(s, scPanel(s, y + 20), items, s.c.accent);
  scFooter(s);
  return s.cv;
}

/** Lowest to highest per day or month as a soft bar, with a dot at the resting heart rate. */
function scRanges(s, box, items, color) {
  const has = items.filter((x) => x.hi > 0), g = s.g, n = items.length;
  if (!has.length) { scText(s, "No heart rate in this time", box.x + box.w / 2, box.y + box.h / 2, 34, { color: s.c.mute, align: "center" }); return; }
  const lo = Math.min(...has.map((x) => x.lo || x.dot)) - 5, hi = Math.max(...has.map((x) => x.hi)) + 5, chartH = box.h - 56;
  const yOf = (v) => box.y + chartH - ((v - lo) / (hi - lo)) * chartH, gap = n > 14 ? 8 : 18, slot = (box.w - gap * (n - 1)) / n;
  const bw = Math.min(slot, 22); // slim bars: a week of wide ones reads as blobs
  scText(s, `${Math.round(hi)} bpm`, box.x + box.w, box.y - 8, 24, { color: s.c.mute, align: "right" });
  items.forEach((it, i) => {
    const cx = box.x + i * (slot + gap) + slot / 2, x = cx - bw / 2;
    if (it.hi > 0 && it.lo > 0) { g.globalAlpha = 0.3; scRound(s, x, yOf(it.hi), bw, Math.max(bw, yOf(it.lo) - yOf(it.hi)), bw / 2, color); g.globalAlpha = 1; }
    if (it.dot > 0) { g.beginPath(); g.arc(cx, yOf(it.dot), Math.min(16, slot / 2), 0, 2 * Math.PI); g.fillStyle = color; g.fill(); }
    if (it.label) scText(s, it.label, cx, box.y + box.h - 6, n > 14 ? 24 : 28, { color: s.c.mute, align: "center" });
  });
}
