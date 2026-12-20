// Charts as plain HTML/SVG strings: bar columns, the mini week, hours of a day, the score ring,
// the sleep stage timeline and a simple line chart.
"use strict";

/**
 * Columns with a value on top and a label under each.
 * items: [{label, value, top?, hit?, now?}]; opts: {height, goal, goalLabel, gap}
 */
function barChart(items, opts) {
  const h = opts.height || 180;
  const max = Math.max(1, opts.goal || 0, ...items.map((x) => x.value)) * 1.08;
  const barH = (v) => Math.max(v > 0 ? 3 : 0, Math.round((v / max) * h));
  const cols = items.map((x) => `<div class="col ${x.sel ? "sel" : ""}" ${x.key ? `data-key="${esc(x.key)}" role="button" aria-label="${esc(x.aria || x.label)}"` : ""}>
      <div class="v num ${x.now ? "now" : ""}">${x.top ?? ""}</div>
      <div class="b ${x.hit ? "hit" : ""} ${x.now ? "now" : ""}" style="height:${barH(x.value)}px"></div>
      <div class="l ${x.now ? "now" : ""}">${esc(x.label)}</div></div>`).join("");
  // label row (~17 px) + gap under the bars: the goal line sits that far above the bottom
  const goal = opts.goal ? `<div class="goal" style="bottom:${21 + barH(opts.goal)}px"></div>` : "";
  const legend = opts.goal ? `<div class="glegend"><i></i>${esc(opts.goalLabel || "")}</div>` : "";
  return `<div class="chart" style="height:${h + 44}px">${goal}<div class="cols" style="--gap:${opts.gap ?? 10}px">${cols}</div></div>${legend}`;
}

/** The seven small bars on the home steps tile. */
function miniWeek(days, goal, today) {
  const max = Math.max(goal, ...days.map((d) => d.value)) || 1;
  return `<div class="mini" aria-label="Steps this week">${days.map((d) => {
    const now = d.date === today;
    const letter = DAY_NAMES[dateObj(d.date).getDay()][0];
    return `<div><i class="${d.value >= goal ? "hit" : ""} ${now ? "now" : ""}" style="height:${Math.max(3, Math.round((d.value / max) * 48))}px"></i><span class="${now ? "now" : ""}">${letter}</span></div>`;
  }).join("")}</div>`;
}

/** 24 bars for steps per hour of one day. */
function hourBars(hourly) {
  const byHour = new Array(24).fill(0);
  for (const h of hourly) byHour[new Date(h.t).getHours()] += h.value;
  const max = Math.max(1, ...byHour);
  const top = byHour.indexOf(Math.max(...byHour));
  return `<div class="hours" aria-label="Steps per hour">${byHour.map((v, i) =>
    `<i class="${i === top && v > 0 ? "top" : ""}" style="height:${Math.max(2, Math.round((v / max) * 64))}px"></i>`).join("")}</div>
    <div class="axis"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>`;
}

/** The busiest hour of the day as "12–13 h", or null. */
function busiestHour(hourly) {
  const byHour = new Array(24).fill(0);
  for (const h of hourly) byHour[new Date(h.t).getHours()] += h.value;
  const max = Math.max(...byHour);
  if (max <= 0) return null;
  const i = byHour.indexOf(max);
  return `${i}–${i + 1} h`;
}

/** Score ring, 0-100. */
function scoreRing(score, label) {
  const c = 2 * Math.PI * 52;
  return `<div class="ring"><svg width="124" height="124" viewBox="0 0 124 124" role="img" aria-label="Sleep score ${score} of 100">
    <circle cx="62" cy="62" r="52" fill="none" stroke="var(--soft)" stroke-width="12"/>
    <circle cx="62" cy="62" r="52" fill="none" stroke="var(--tealtx)" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${(c * score) / 100} ${c}" transform="rotate(-90 62 62)"/></svg>
    <div><span class="num" style="font-size:36px;font-weight:700;line-height:1;letter-spacing:-1px;color:var(--tealtx)">${score}</span>
    <span class="small mute" style="font-weight:600">${esc(label)}</span></div></div>`;
}

function scoreWord(score) {
  return score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 55 ? "Fair" : "Poor";
}

const STAGE_ROWS = [["awake", "Awake", "var(--awake)"], ["rem", "REM", "var(--rem)"], ["light", "Light", "var(--light)"], ["deep", "Deep", "var(--deep)"]];

/** Four lanes (awake, REM, light, deep) across the night, with times under them. */
function hypnogram(s) {
  const span = s.end - s.start || 1;
  const pos = (g) => `left:${(((g.start - s.start) / span) * 100).toFixed(2)}%;width:${(((g.end - g.start) / span) * 100).toFixed(2)}%`;
  const lanes = STAGE_ROWS.map(([key, label, color]) => {
    const segs = s.stages.filter((g) => (key === "awake" ? g.stage === "awake" || g.stage === "out" : g.stage === key));
    return `<span class="lbl">${label}</span><div class="lane">${segs.map((g) => `<i style="${pos(g)};background:${color}"></i>`).join("")}</div>`;
  }).join("");
  const mid1 = s.start + span / 3, mid2 = s.start + (2 * span) / 3;
  return `<div class="hyp" aria-label="Sleep stages through the night">${lanes}<span></span>
    <div class="axis" style="margin:0"><span>${fmtClock(s.start)}</span><span>${fmtClock(mid1)}</span><span>${fmtClock(mid2)}</span><span>${fmtClock(s.end)}</span></div></div>`;
}

/** Thin stacked bar of the stages (for the home tile). */
function stageBar(st) {
  if (!st.hasStages) return "";
  const total = st.deepMin + st.lightMin + st.remMin + st.awakeMin || 1;
  const w = (m) => ((m / total) * 100).toFixed(1) + "%";
  return `<div class="stagebar" aria-label="Sleep stages"><i style="width:${w(st.deepMin)};background:var(--deep)"></i><i style="width:${w(st.lightMin)};background:var(--light)"></i><i style="width:${w(st.remMin)};background:var(--rem)"></i><i style="width:${w(st.awakeMin)};background:var(--awake)"></i></div>`;
}

/** Line chart of points [{t, value}] with min/max labels; `fmt` formats the y labels. */
function lineChart(points, fmt) {
  if (points.length < 2) return `<div class="empty">Not enough data yet for a chart.</div>`;
  const W = 340, H = 130, padL = 30, padB = 18, padT = 8;
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  let lo = Math.min(...points.map((p) => p.value)), hi = Math.max(...points.map((p) => p.value));
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const x = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - 4);
  const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return `<svg class="line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Trend chart">
    <text x="0" y="${y(hi) + 4}">${fmt(hi)}</text><text x="0" y="${y(lo) + 4}">${fmt(lo)}</text>
    <text x="${padL}" y="${H - 2}">${fmtDay(localDate(t0))}</text><text x="${W - 4}" y="${H - 2}" text-anchor="end">${fmtDay(localDate(t1))}</text>
    <path d="${d}" fill="none" stroke="var(--tealtx)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${x(last.t)}" cy="${y(last.value)}" r="4" fill="var(--tealtx)"/></svg>`;
}

// ------------------------------------------------------------------ scrollable bars

/**
 * A row of bars you scroll sideways through, like a timeline; tap a bar to select it. items: [{key, label, value, top, hit, now}], oldest first. Bind it with
 * bindScrollBars once it is on the page.
 */
function scrollBars(id, items, opts) {
  const h = opts.height || 150;
  const max = Math.max(1, opts.goal || 0, ...items.map((x) => x.value)) * 1.1;
  const barH = (v) => Math.max(v > 0 ? 3 : 0, Math.round((v / max) * h));
  const cols = items.map((x) => `<div class="col ${x.key === opts.selected ? "sel" : ""}" data-key="${esc(x.key)}" role="button" aria-label="${esc(x.aria || x.label)}">
      <div class="v num ${x.now ? "now" : ""}">${x.top ?? ""}</div>
      <div class="b ${x.hit ? "hit" : ""} ${x.now ? "now" : ""}" style="height:${barH(x.value)}px"></div>
      <div class="l ${x.now ? "now" : ""}">${esc(x.label)}</div>${x.sub ? `<div class="l2">${esc(x.sub)}</div>` : ""}</div>`).join("");
  const goal = opts.goal ? `<div class="goal" style="bottom:${(items.some((x) => x.sub) ? 38 : 21) + barH(opts.goal)}px"></div>` : "";
  return `<div class="sbars" id="${id}" style="height:${h + (items.some((x) => x.sub) ? 62 : 46)}px"><div class="track">${goal}${cols}</div></div>`;
}

/** Tapping a bar selects it and calls onSelect(key); scrolling only scrolls. Opens with the selected bar in view. */
function bindScrollBars(box, selected, onSelect) {
  onBarTap(box, (key) => {
    for (const c of box.querySelectorAll(".col.sel")) c.classList.remove("sel");
    const col = box.querySelector(`.col[data-key="${CSS.escape(key)}"]`);
    if (col) col.classList.add("sel");
    onSelect(key);
  });
  scrollBarsTo(box, selected, false);
}

/** Brings the bar with this key into view, near the right edge (the newest days are on the right). */
function scrollBarsTo(box, key, smooth) {
  const col = box.querySelector(`.col[data-key="${CSS.escape(key)}"]`);
  if (!col) return;
  const left = col.offsetLeft + col.offsetWidth - box.clientWidth + 24;
  if (col.offsetLeft >= box.scrollLeft && col.offsetLeft + col.offsetWidth <= box.scrollLeft + box.clientWidth) return;
  box.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
}
