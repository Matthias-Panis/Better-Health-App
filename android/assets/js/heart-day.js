// One day of heart rate: resting, lowest, highest and average, and per clock hour a bar from that
// hour's lowest to its highest reading (dot: the hour's average). The readings are read from Health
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
  return hourRangeBars(hours, heartFloor(), 200);
}

/** 24 columns, one per hour: a pill from lowest to highest with a dot at the average, on the lo..hi scale. */
function hourRangeBars(hours, lo, hi) {
  const H = 120, y = (v) => Math.round(((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * H);
  const byHour = new Map(hours.map((x) => [x.hour, x]));
  const cols = Array.from({ length: 24 }, (_, h) => {
    const x = byHour.get(h);
    const bar = x ? `<i style="bottom:${y(x.min)}px;height:${Math.max(4, y(x.max) - y(x.min))}px"><b style="bottom:${y(x.avg) - y(x.min) - 3}px"></b></i>` : "";
    return `<div class="hcol" ${x ? `aria-label="${h}:00 ${x.min}–${x.max} bpm"` : ""}>${bar}</div>`;
  }).join("");
  const ticks = niceTicks(lo, hi, true).map((v) => `<div class="tick" style="bottom:${y(v)}px"><span class="num">${v}</span></div>`).join("");
  const labels = [0, 6, 12, 18].map((h) => `<span style="left:${(h / 24) * 100}%">${String(h).padStart(2, "0")}:00</span>`).join("");
  return `<div class="hranges" style="height:${H}px">${ticks}<div class="hcols">${cols}</div></div><div class="hlabels">${labels}</div>`;
}

/** Reads the day's readings, except a past day already read. */
function requestHeartDay(date, today) {
  if (HeartDay.hours[date] === null) return;
  if (HeartDay.hours[date] !== undefined && date !== today) return;
  HeartDay.hours[date] = null;
  const start = dateObj(date).getTime(), end = Math.min(start + DAY_MS, Date.now());
  Bridge.session("hr:" + date, start, end, { start, end, distance: 0 });
}

/** Called from main.js when the readings of an "hr:<date>" request arrive. */
function onHeartDay(date, res) {
  const hr = (res.hr || []).map(([t, bpm]) => ({ t, bpm }));
  HeartDay.hours[date] = hourlyRanges(hr, dateObj(date).getTime());
  const el = $("#heartHours");
  if (current() === "pHeart" && HeartView.day === date && el) el.innerHTML = heartHours(date);
}
