// One day of heart rate: per clock hour a narrow bar from that hour's lowest to its highest reading
// and a line through its average, drawn like the period chart (heart-chart.js), the hours asleep in
// the sleep color; tap an hour for its numbers. Then resting, lowest, highest and average. The
// readings are read from Health Connect when the day is opened (once per day; today each time).
"use strict";

const HeartDay = { hours: {}, reading: {}, readAt: {} }; // date -> [{hour, min, max, avg}]; reading: asked, not answered yet; readAt: when asked

function heartDayCard(date, today) {
  requestHeartDay(date, today);
  return `<div class="card"><div class="head"><h2>${esc(date === today ? "Today" : fmtDayLong(date))}</h2><span class="small mute">per hour</span></div>
    <div id="heartHours" style="margin-top:8px">${heartHours(date)}</div>${heartDayNumbers(heartOn(date))}</div>`;
}

/** The day's numbers in two short rows of three: awake, and the night before. */
function heartDayNumbers(d) {
  const cell = (label, v) => `<div><div class="k">${label}</div><div class="n num">${v || "–"}${v ? `<span class="u">bpm</span>` : ""}</div></div>`;
  const row = (title, cls, cells) => `<div class="hrow ${cls}"><div class="hrow-t">${title}</div><div class="trio">${cells.join("")}</div></div>`;
  return row("Awake", "", [cell("Resting", restingOf(d)), cell("Range", d.min ? `${d.min}–${d.max}` : 0), cell("Average", d.avg)]) +
    row("Asleep, the night before", "night", [cell("Resting", d.sleepLow), cell("Lowest", d.sleepMin), cell("Average", d.sleepAvg)]);
}

function heartHours(date) {
  const hours = HeartDay.hours[date];
  if (!hours) return `<div class="hwait"></div>`; // the chart's height, so nothing jumps when the readings arrive
  if (!hours.length) return `<div class="empty">No readings this day.</div>`;
  return heartHoursSvg(hours, asleepHours(date)) + `<div class="hread small" id="hourRead">Tap an hour for its numbers</div>` +
    `<div class="glegend" style="margin:6px 0 0"><span class="rangesw mutesw"></span>Lowest to highest<span class="hlsw"></span>Average<span class="rangesw sleepsw"></span>Asleep</div>`;
}

/** The clock hours of `date` you were asleep for half or more, from the sleep sessions. */
function asleepHours(date) {
  const day = midnight(date), out = new Set();
  const sessions = Object.values(Store.data.sleep).filter((s) => s.end > day && s.start < day + DAY_MS);
  for (let h = 0; h < 24; h++) {
    const a = day + h * 3600000, b = a + 3600000;
    const inSleep = sessions.reduce((t, s) => t + Math.max(0, Math.min(b, s.end) - Math.max(a, s.start)), 0);
    if (inSleep >= 1800000) out.add(h);
  }
  return out;
}

/** 24 hours as SVG: a narrow bar per hour from lowest to highest, a line through the averages, on a scale around the day's values. */
function heartHoursSvg(hours, asleep) {
  const W = Math.max(260, window.innerWidth - 60), H = 190, L = 14, R = 32, T = 8, B = 22; // the scale on the right
  const items = hours.map((x) => ({ ...x, lo: x.min, hi: x.max }));
  const sc = heartScale(items, "avg"), slot = (W - L - R) / 24, bw = Math.max(3, Math.min(8, slot * 0.5));
  const x = (h) => L + slot * (h + 0.5), y = (v) => T + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - T - B);
  let grid = "";
  for (let v = sc.lo; v <= sc.hi; v += sc.step) grid += `<line class="hg" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ht" x="${W - R + 6}" y="${y(v) + 4}" text-anchor="start">${v}</text>`;
  const night = (h) => (asleep.has(h) ? " asleep" : "");
  const bars = items.map((it) => `<rect class="hb${night(it.hour)}" data-h="${it.hour}" x="${x(it.hour) - bw / 2}" y="${y(it.hi)}" width="${bw}" height="${Math.max(bw, y(it.lo) - y(it.hi))}" rx="${bw / 2}"/>`).join("");
  let d = "", prev = -2;
  for (const it of items) { d += `${it.hour === prev + 1 ? "L" : "M"}${x(it.hour).toFixed(1)} ${y(it.avg).toFixed(1)}`; prev = it.hour; }
  const dots = items.map((it) => `<circle class="hld${night(it.hour)}" cx="${x(it.hour).toFixed(1)}" cy="${y(it.avg).toFixed(1)}" r="3"/>`).join("");
  const labels = [0, 6, 12, 18, 24].map((h) => `<text class="ht" x="${L + slot * h}" y="${H - 5}" text-anchor="${h === 0 ? "start" : h === 24 ? "end" : "middle"}">${String(h).padStart(2, "0")}:00</text>`).join("");
  const taps = Array.from({ length: 24 }, (_, h) => `<rect class="htap" data-hour="${h}" x="${L + slot * h}" y="0" width="${slot}" height="${H}"/>`).join("");
  return `<svg class="hchart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Heart rate per hour">${grid}${bars}<path class="hl" d="${d}"/>${dots}${labels}${taps}</svg>`;
}

/** The numbers of one tapped hour, under the chart. */
function showHourRead(box, date, hour) {
  const it = (HeartDay.hours[date] || []).find((x) => x.hour === hour), el = box.querySelector("#hourRead");
  for (const r of box.querySelectorAll(".hb")) r.classList.toggle("on", Number(r.dataset.h) === hour);
  if (!el) return;
  const when = `${String(hour).padStart(2, "0")}:00–${String(hour + 1).padStart(2, "0")}:00`;
  el.innerHTML = it ? `<b>${when}</b>${asleepHours(date).has(hour) ? " · asleep" : ""} · <b class="num">${it.min}–${it.max}</b> bpm, average <b class="num">${it.avg}</b>` : `<b>${when}</b> · no readings`;
}

/**
 * Reads the day's readings, except a past day already read; today again when its last read is over a
 * minute old (not on every redraw, like switching Average and Resting), keeping the last ones on screen meanwhile.
 */
function requestHeartDay(date, today) {
  if (HeartDay.reading[date]) return;
  if (HeartDay.hours[date] && (date !== today || Date.now() - HeartDay.readAt[date] < 60000)) return;
  HeartDay.reading[date] = true;
  HeartDay.readAt[date] = Date.now();
  const start = midnight(date), end = Math.min(midnight(addDays(date, 1)), Date.now());
  Bridge.session("hr:" + date, start, end, { start, end, distance: 0 });
}

/** Called from main.js when the readings of an "hr:<date>" request arrive. */
function onHeartDay(date, res) {
  delete HeartDay.reading[date];
  const hr = (res.hr || []).map(([t, bpm]) => ({ t, bpm }));
  HeartDay.hours[date] = hourlyRanges(hr, midnight(date));
  const el = $("#heartHours");
  if (current() === "pHeart" && HeartView.day === date && el) el.innerHTML = heartHours(date);
}

/** Local midnight at the start of a date, in ms (dateObj gives noon). */
function midnight(date) { const d = dateObj(date); d.setHours(0, 0, 0, 0); return d.getTime(); }
