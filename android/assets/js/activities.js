// Activities: VO2 max trend, this week's running, and every workout by month.
"use strict";

function renderActivities(el) {
  const list = sessions();
  el.innerHTML = tabBar("Activities") + activitySummary(list) + vo2Card() + activityList(list);
}

function activitySummary(list) {
  const today = todayStr();
  const from = dateObj(weekStart(today)).getTime() - 12 * 3600000;
  const fromPrev = from - 7 * DAY_MS;
  const isRun = (s) => s.type === 33 || s.type === 34;
  const km = (xs) => xs.reduce((a, s) => a + (s.distance || 0), 0) / 1000;
  const week = list.filter((s) => s.start >= from);
  const prev = list.filter((s) => s.start >= fromPrev && s.start < from);
  const cell = (label, val) => `<div class="st"><small>${label}</small><b class="num">${val}</b></div>`;
  return `<div class="grid3" style="margin:6px 12px 0">
    ${cell("Run km", km(week.filter(isRun)).toFixed(1))}
    ${cell("Last week km", km(prev.filter(isRun)).toFixed(1))}
    ${cell("Workouts", week.length)}</div>`;
}

function vo2Card() {
  const v = Store.data.vo2;
  if (!v.length) return "";
  const last = v[v.length - 1];
  const year = v.filter((x) => x.t >= Date.now() - 365 * DAY_MS);
  return `<div class="card"><div class="head"><h2>VO2 max</h2><span class="num" style="font-size:21px;font-weight:700;color:var(--tealtx)">${last.value.toFixed(1)}</span></div>
    <div class="small mute" style="margin-bottom:6px">Measured ${fmtRelDay(localDate(last.t))} · last 12 months</div>${lineChart(year, (x) => x.toFixed(0))}</div>`;
}

function activityList(list) {
  if (!list.length) return `<div class="card"><div class="empty">No workouts yet. Record one with your watch and it shows up here.</div></div>`;
  const groups = [];
  for (const s of list.slice(0, 300)) {
    const d = new Date(s.start);
    const key = `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
    if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, items: [] });
    groups[groups.length - 1].items.push(s);
  }
  return groups.map((g) => `<div class="month">${esc(g.key)}</div><div class="card" style="margin-top:6px;padding:4px 16px">${g.items.map(activityRow).join("")}</div>`).join("");
}

function activityRow(s) {
  const dur = (s.end - s.start) / 1000;
  const dist = s.distance && isDistanceSport(s.type);
  const right = dist ? `<b class="num">${fmtKm(s.distance)} km</b><small class="num">${fmtPace(dur / (s.distance / 1000))} /km</small>`
    : `<b class="num">${fmtDuration(dur)}</b><small class="num">${s.kcal ? fmtInt(s.kcal) + " kcal" : ""}</small>`;
  const route = Store.data.routes[s.id] ? ` · ${icon("map", "")}` : "";
  return `<button class="act" data-open="pRun" data-id="${esc(s.id)}"><span class="ai">${icon(exerciseIcon(s.type))}</span>
    <span><b>${esc(s.title || exerciseName(s.type))}</b><small>${fmtDay(localDate(s.start))} · ${fmtClock(s.start)}${dist ? " · " + fmtDuration(dur) : ""}${route}</small></span>
    <span class="r">${right}</span></button>`;
}

registerPage("pActivities", renderActivities);
