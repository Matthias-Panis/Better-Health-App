// Activities: this week so far, the VO2 max trend, and every workout by month.
"use strict";

const ActView = { kind: "all" };

/** Kinds of workout to filter on, by their icon: label and plural name. */
const ACT_KINDS = { run: "Running", walk: "Walking", bike: "Cycling", swim: "Swimming", dumbbell: "Gym", pulse: "Other" };

function renderActivities(el) {
  const list = sessions();
  const kinds = Object.keys(ACT_KINDS).filter((k) => list.some((s) => exerciseIcon(s.type, s.origin) === k));
  if (!kinds.includes(ActView.kind)) ActView.kind = "all";
  const shown = ActView.kind === "all" ? list : list.filter((s) => exerciseIcon(s.type, s.origin) === ActView.kind);
  const rec = runRecords(), done = sportsDone();
  ActView.holders = allRecordHolders();
  const long = rec.list.find((r) => r.label === "Longest run");
  const teaser = long ? `Longest run ${long.value} km · and your bests in ${done.length} ${done.length === 1 ? "sport" : "sports"}` : "Your bests";
  el.innerHTML = tabBar("Activities") + activitySummary(list) + vo2Card() + perfLink() +
    (done.length ? recordsLink(teaser) : "") +
    actFilter(list, kinds) + activityList(shown);
  bindActFilter(el);
}

/** A row of chips, one per kind of workout you have, with how many. Shown only with two kinds or more. */
function actFilter(list, kinds) {
  const tracked = trackedChip();
  if (kinds.length < 2 && !tracked) return "";
  const chip = (k, label, n, ic) => `<button data-kind="${k}" class="${ActView.kind === k ? "on" : ""}">${ic ? icon(ic) : ""}${label}<span class="num">${n}</span></button>`;
  return `<div class="actfilter" role="group" aria-label="Filter workouts">${tracked}${chip("all", "All", list.length)}${kinds.map((k) =>
    chip(k, ACT_KINDS[k], list.filter((s) => exerciseIcon(s.type, s.origin) === k).length, k)).join("")}</div>`;
}

function bindActFilter(el) {
  if (el.dataset.actFilter) return;
  el.dataset.actFilter = "1";
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind], [data-tracked]");
    if (!b) return;
    if (b.dataset.kind) ActView.kind = b.dataset.kind;
    else toggleTracked();
    const y = window.scrollY;
    renderActivities(el);
    window.scrollTo(0, y);
  });
}

/** This week so far, as tiles, each compared with all of last week. */
function activitySummary(list) {
  const today = todayStr(), mon = weekStart(today);
  const from = dayStartMs(mon), fromPrev = dayStartMs(addDays(mon, -7));
  const isRun = (s) => s.type === 33 || s.type === 34;
  const km = (xs) => xs.filter(isRun).reduce((a, s) => a + (s.distance || 0), 0) / 1000;
  const time = (xs) => xs.reduce((a, s) => a + (s.end - s.start) / 60000, 0);
  const week = list.filter((s) => s.start >= from), prev = list.filter((s) => s.start >= fromPrev && s.start < from);
  const sub = (v) => `last week ${v}`;
  return `<div class="card"><div class="head"><h2>This week</h2><span class="small mute">${mon === today ? "Monday, started today" : `Mon ${esc(daySpan(mon, today))}`}</span></div>
    ${statGrid([statTile("Running", km(week).toFixed(1), "km", sub(`${km(prev).toFixed(1)} km`)),
      statTile("Workouts", week.length, "", sub(prev.length))])}
    ${statGrid([statTile("Active time", time(week) ? fmtHmShort(time(week)) : "0 m", "", sub(time(prev) ? fmtHmShort(time(prev)) : "0 m"))])}</div>`;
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
  const tint = sportGroupOf(s).tint;
  return `<button class="act${tint ? ` tint tint-${tint}` : ""}" data-open="pRun" data-id="${esc(s.id)}"><span class="ai">${icon(exerciseIcon(s.type, s.origin))}</span>
    <span><b>${esc(s.title || exerciseName(s.type))}</b>${recordBadge((ActView.holders || {})[s.id])}<small>${fmtDay(localDate(s.start))} · ${fmtClock(s.start)}${dist ? " · " + fmtDuration(dur) : ""}${route}</small></span>
    <span class="r">${right}</span></button>`;
}

registerPage("pActivities", renderActivities);
