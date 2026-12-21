// One day of heart rate: resting, lowest, highest and average, and per clock hour a pill from that
// hour's lowest to its highest reading. The readings are read from Health
// Connect when the day is opened (once per day; today each time, as it is still going).
"use strict";

const HeartDay = { hours: {} }; // date -> [{hour, min, max, avg}], or null while reading

function heartDayCard(date, today) {
  const d = heartOn(date), rest = restingOf(d);
  requestHeartDay(date, today);
  const kv = (label, v) => `<div class="kv"><span class="mute">${label}</span><b class="num">${v ? `${v} bpm` : "–"}</b></div>`;
  return `<div class="card"><div class="head"><h2>${esc(date === today ? "Today" : fmtDayLong(date))}</h2><span class="small mute">per hour</span></div>
    <div id="heartHours" style="margin-top:8px">${heartHours(date)}</div>
    ${kv("Resting", rest)}${kv("Lowest", d.min)}${kv("Highest", d.max)}${kv("Average", d.avg)}</div>`;
}

function heartHours(date) {
  const hours = HeartDay.hours[date];
  if (hours === undefined || hours === null) return `<div class="empty">Reading heart rate…</div>`;
  if (!hours.length) return `<div class="empty">No readings this day.</div>`;
  const top = Math.max(...hours.map((x) => x.max));
  return hourRangeBars(hours, 0, Math.max(60, Math.ceil((top * 1.1) / 10) * 10));
}

/** 24 columns, one per hour: a pill from lowest to highest, on the lo..hi scale. */
function hourRangeBars(hours, lo, hi) {
  const H = 150, y = (v) => Math.round(((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * H);
  const byHour = new Map(hours.map((x) => [x.hour, x]));
  const cols = Array.from({ length: 24 }, (_, h) => {
    const x = byHour.get(h);
    const h0 = y(x ? x.min : 0), ph = x ? Math.max(8, y(x.max) - h0) : 0;
    const bar = x ? `<i style="bottom:${Math.min(h0, H - ph)}px;height:${ph}px"></i>` : "";
    return `<div class="hcol" ${x ? `aria-label="${h}:00 ${x.min}–${x.max} bpm"` : ""}>${bar}</div>`;
  }).join("");
  const ticks = [0, ...niceTicks(lo, hi)].map((v) => `<div class="tick${v === 0 ? " zero" : ""}" style="bottom:${y(v)}px"><span class="num">${v}</span></div>`).join("");
  const labels = [0, 6, 12, 18].map((h) => `<span style="left:${(h / 24) * 100}%">${String(h).padStart(2, "0")}:00</span>`).join("");
  return `<div class="hranges" style="height:${H}px">${ticks}<div class="hcols">${cols}</div></div><div class="hlabels">${labels}</div>`;
}

/** Reads the day's readings, except a past day already read. */
function requestHeartDay(date, today) {
  if (HeartDay.hours[date] === null) return;
  if (HeartDay.hours[date] !== undefined && date !== today) return;
  HeartDay.hours[date] = null;
  const start = midnight(date), end = Math.min(midnight(addDays(date, 1)), Date.now());
  Bridge.session("hr:" + date, start, end, { start, end, distance: 0 });
}

/** Called from main.js when the readings of an "hr:<date>" request arrive. */
function onHeartDay(date, res) {
  const hr = (res.hr || []).map(([t, bpm]) => ({ t, bpm }));
  HeartDay.hours[date] = hourlyRanges(hr, midnight(date));
  const el = $("#heartHours");
  if (current() === "pHeart" && HeartView.day === date && el) el.innerHTML = heartHours(date);
}

/** Local midnight at the start of a date, in ms (dateObj gives noon). */
function midnight(date) { const d = dateObj(date); d.setHours(0, 0, 0, 0); return d.getTime(); }
