// The heart rate chart: all your days in one row you scroll through (heart-strip.js), each day a narrow
// bar from its lowest to its highest heart rate while awake, and a line with a dot per day through its
// average (or, switched, its resting heart rate awake and asleep). Week, Month and Year set how many
// fit on the screen: 7 days, 30 days, or 12 months (then each slot is a month).
"use strict";

const HEART_PER = { week: 7, month: 30, year: 12 };

/** Every slot from your first day with heart rate to today: days, or months for Year. Oldest first. */
function heartStripSlots(view, today) {
  const first = firstHeartDay(today), per = HEART_PER[view];
  if (view === "year") {
    const slots = [], f = dateObj(first), end = dateObj(today);
    for (let m = new Date(f.getFullYear(), f.getMonth(), 1, 12); m <= end; m = new Date(m.getFullYear(), m.getMonth() + 1, 1, 12)) {
      const n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), d0 = localDate(m.getTime());
      slots.push({ key: d0.slice(0, 7), dates: dateRange(addDays(d0, n - 1), n), label: MONTHS[m.getMonth()].slice(0, 1) });
    }
    return slots;
  }
  const n = Math.max(per, Math.round((dateObj(today) - dateObj(first)) / DAY_MS) + 1);
  return dateRange(today, n).map((d) => ({ key: d, dates: [d], label: view === "week" || dateObj(d).getDay() === 1 ? String(dateObj(d).getDate()) : "" }));
}

/** The numbers of each slot: awake lowest and highest, average, resting awake and asleep (0: none). */
function heartSlotValues(slots, today) {
  return slots.map((s) => {
    const days = s.dates.filter((d) => d <= today).map(heartOn);
    return { ...s, lo: heartMetric(days, "min"), hi: heartMetric(days, "max"), avg: Math.round(heartMetric(days, "avg")),
      rest: Math.round(heartMetric(days, "rest")), night: Math.round(heartMetric(days, "sleepRest")) };
  });
}

/** Round grid values around what is shown, 3 to 5 lines. */
function heartScale(items, line) {
  const vals = items.flatMap((x) => [x.lo, x.hi, ...(line === "rest" ? [x.rest, x.night] : [x.avg])]).filter((v) => v > 0);
  if (!vals.length) return { lo: 40, hi: 120, step: 20 };
  const min = Math.min(...vals), max = Math.max(...vals), step = max - min > 60 ? 20 : 10;
  return { lo: Math.floor((min - 3) / step) * step, hi: Math.ceil((max + 3) / step) * step, step };
}

const HEART_H = 210, HEART_T = 8, HEART_B = 24, HEART_R = 32; // the scale on the right, like the other charts

function heartY(sc) { return (v) => HEART_T + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (HEART_H - HEART_T - HEART_B); }

/** The whole row as SVG, `slot` px a slot, on scale sc; `selected` marks a slot, and each slot is tappable (data-key). */
function heartStripSvg(items, line, selected, slot, sc) {
  const W = slot * items.length, H = HEART_H, x = (i) => slot * (i + 0.5), y = heartY(sc);
  const bw = Math.max(3, Math.min(10, slot * 0.45));
  let grid = "";
  for (let v = sc.lo; v <= sc.hi; v += sc.step) grid += `<line class="hg" x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}"/>`;
  const on = (it) => (it.key === selected ? " on" : "");
  const bars = items.map((it, i) => !it.hi ? "" : `<rect class="hb${on(it)}" data-k="${it.key}" x="${x(i) - bw / 2}" y="${y(it.hi)}" width="${bw}" height="${Math.max(bw, y(it.lo) - y(it.hi))}" rx="${bw / 2}"/>`).join("");
  const labels = items.map((it, i) => (it.label ? `<text class="ht${on(it)}" data-k="${it.key}" x="${x(i)}" y="${H - 6}" text-anchor="middle">${it.label}</text>` : "")).join("");
  const lines = line === "rest" ? heartLine(items, "rest", x, y, "hl") + heartLine(items, "night", x, y, "hl night") : heartLine(items, "avg", x, y, "hl");
  const taps = items.map((it, i) => `<rect class="htap" data-key="${it.key}" x="${x(i) - slot / 2}" y="0" width="${slot}" height="${H}"><title>${esc(heartSlotLabel(it))}</title></rect>`).join("");
  return `<svg class="hchart" width="${W}" height="${H}" role="img" aria-label="Heart rate per ${slot && items[0] && items[0].dates.length > 1 ? "month" : "day"}">${grid}${bars}${lines}${labels}${taps}</svg>`;
}

/** The scale's numbers, in their own strip on the right that stays put while the row scrolls. */
function heartScaleSvg(sc) {
  const y = heartY(sc);
  let t = "";
  for (let v = sc.lo; v <= sc.hi; v += sc.step) t += `<text class="ht" x="6" y="${y(v) + 4}">${v}</text>`;
  return `<svg class="hchart" width="${HEART_R}" height="${HEART_H}">${t}</svg>`;
}

/** A line through one value per slot, with a dot on each; gaps where a slot has none. */
function heartLine(items, key, x, y, cls) {
  let d = "", dots = "", prev = false;
  items.forEach((it, i) => {
    const v = it[key];
    if (!v) { prev = false; return; }
    d += `${prev ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    dots += `<circle class="${cls}d" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${items.length > 20 ? 3 : 4}"/>`;
    prev = true;
  });
  return `<path class="${cls}" d="${d}"/>${dots}`;
}

function heartSlotLabel(it) {
  const when = it.dates.length === 1 ? fmtDay(it.key) : monthSpan(it.dates[0], it.dates[it.dates.length - 1]);
  return it.hi ? `${when}: awake ${it.lo}–${it.hi}, average ${it.avg}, resting ${it.rest || "–"} awake, ${it.night || "–"} asleep` : `${when}: not measured`;
}
