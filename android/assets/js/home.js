// Home: everything at a glance. Steps first, then sleep, the latest activity and heart rate; nutrition last.
"use strict";

function renderHome(el) {
  const today = todayStr();
  el.innerHTML = homeHeader(today) + `<div class="stack">
    ${connectCard()}
    ${stepsTile(today)}
    <div class="grid2">${sleepTile(today)}${activityTile()}</div>
    ${heartTile(today)}
    ${vo2Banner()}
    ${weekRow(today)}
    ${nutritionTile(today)}
  </div>`;
  $("#syncBtn", el).addEventListener("click", () => syncNow(false));
  const c = $("#connectBtn", el);
  if (c) c.addEventListener("click", connectHealth);
  renderSyncState();
}

function homeHeader(today) {
  return `<header class="home"><div><h1>Better Health</h1></div>
    <div class="hbtns"><button id="syncBtn" class="round soft" aria-label="Sync with Health Connect">${icon("sync")}</button>
</div></header>
    <div class="status" id="syncStatus"></div>`;
}

/** Spinner on the sync button and the "Synced ..." line. */
function renderSyncState() {
  const btn = $("#syncBtn"), st = $("#syncStatus");
  if (btn) btn.classList.toggle("spin", Store.syncing);
  if (!st) return;
  if (Store.perms === "sample") st.textContent = "Sample data: open the app on your phone for your own";
  else if (Store.syncing) st.textContent = "Syncing with Health Connect…";
  else if (Store.data.lastSync) st.textContent = `Synced with Health Connect ${fmtAgo(Store.data.lastSync)}`;
  else st.textContent = "";
}

function connectCard() {
  if (isConnected(Store.perms)) return "";
  if (Store.perms === "unsupported") {
    return `<div class="card" style="margin:0"><h2>Android 14 or newer needed</h2><p class="small mute">Health Connect is built into Android from version 14.</p></div>`;
  }
  return `<div class="card" style="margin:0"><h2>Connect Health Connect</h2>
    <p class="small mute" style="margin:6px 0 0">Better Health reads your steps, sleep, workouts and nutrition from Health Connect, where Samsung Health and MacroFactor put them. It only reads, and nothing leaves your phone.</p>
    <button class="pri" id="connectBtn">Connect</button></div>`;
}

function connectHealth() { Bridge.connect(); }

function stepsTile(today) {
  const g = Store.settings.stepGoal;
  const v = stepsOn(today);
  const week = periodStats(stepValues(), dateRange(addDays(weekStart(today), 6), 7), g, today);
  const left = g - v;
  return `<button class="tile wide" data-open="pSteps">
    <div class="tk"><i>${icon("steps")}</i>Steps today</div>
    <div class="head" style="align-items:flex-end;margin-top:8px">
      <div><div class="big num teal">${fmtInt(v)}<span class="u">/ ${fmtInt(g)}</span></div>
      <div class="small mute" style="margin-top:4px">${left > 0 ? `${fmtInt(left)} to go` : "Goal reached"}</div></div>
      ${miniWeek(week.days, g, today)}
    </div>
    <div class="prog"><i style="width:${clampPct(v / g)}"></i></div></button>`;
}

function nutritionTile(today) {
  const n = nutritionOn(today);
  const s = Store.settings;
  const macro = (label, val, goal, color) => `<div><div class="small mute">${label}</div>
    <div class="num" style="font-size:15px;font-weight:700">${fmtInt(val)}<span class="mute" style="font-weight:500"> / ${fmtInt(goal)} g</span></div>
    <div class="mb"><i style="width:${clampPct(val / goal)};background:${color}"></i></div></div>`;
  const body = n ? `<div class="num mid" style="margin-top:8px;font-size:28px">${fmtInt(n.kcal)}<span class="u">/ ${fmtInt(s.kcal)} kcal</span></div>
    <div class="grid3" style="gap:12px;margin-top:12px">${macro("Protein", n.protein || 0, s.protein, "var(--tealtx)")}${macro("Carbs", n.carbs || 0, s.carbs, "var(--warn)")}${macro("Fat", n.fat || 0, s.fat, "var(--claret)")}</div>`
    : `<div class="empty" style="margin-top:6px">Nothing logged yet today.</div>`;
  return `<button class="tile wide" data-open="pNutrition"><div class="head" style="align-items:center">
    <div class="tk"><i>${icon("food")}</i>Nutrition today</div>${n ? `<span class="chip">${esc(sourceName(n.origins))}${n.updated ? ` · ${fmtClock(n.updated)}` : ""}</span>` : ""}</div>${body}</button>`;
}

/** "MacroFactor" for its package, otherwise the package name. */
function sourceName(origins) {
  const names = { "com.sbs.diet": "MacroFactor", "com.sec.android.app.shealth": "Samsung Health" };
  const o = (origins || [])[0];
  return names[o] || o || "";
}

function sleepTile(today) {
  const sc = scoreFor(today);
  if (!sc) {
    return `<button class="tile" data-open="pSleep"><div class="tk"><i>${icon("moon")}</i>Sleep</div><div class="empty" style="margin-top:8px">No sleep recorded last night.</div></button>`;
  }
  return `<button class="tile" data-open="pSleep"><div class="tk"><i>${icon("moon")}</i>Sleep</div>
    <div class="mid num teal" style="margin:8px 0 2px">${sc.score}<span class="u s">score</span></div>
    <div class="small mute num">${fmtHmShort(sc.stats.asleepMin)} · ${fmtClock(sc.session.start)}–${fmtClock(sc.session.end)}</div>
    ${stageBar(sc.stats)}</button>`;
}

function activityTile() {
  const s = sessions()[0];
  if (!s) return `<button class="tile" data-open="pActivities"><div class="tk"><i>${icon("pulse")}</i>Activity</div><div class="empty" style="margin-top:8px">No workouts yet.</div></button>`;
  const dist = s.distance && isDistanceSport(s.type);
  const dur = (s.end - s.start) / 1000;
  const main = dist ? `${fmtKm(s.distance)}<span class="u s">km</span>` : `${fmtDuration(dur)}`;
  const sub = dist ? `${fmtPace(dur / (s.distance / 1000))} /km · ${fmtDuration(dur)}` : `${s.kcal ? fmtInt(s.kcal) + " kcal" : ""}`;
  return `<button class="tile" data-open="pRun" data-id="${esc(s.id)}"><div class="tk"><i>${icon(exerciseIcon(s.type))}</i>${esc(exerciseName(s.type))} · ${fmtRelDay(localDate(s.start))}</div>
    <div class="mid num" style="margin:8px 0 2px">${main}</div>
    <div class="small mute num">${sub}</div>
    ${s.avgHr ? `<div class="small num" style="display:flex;align-items:center;gap:5px;margin-top:6px;color:var(--bad)">${icon("heart", "")}${Math.round(s.avgHr)} bpm avg</div>` : ""}</button>`;
}

function vo2Banner() {
  const c = vo2Change();
  if (!c || c.delta === 0) return "";
  const up = c.delta > 0;
  return `<button class="banner" data-open="pActivities"><span class="ico">${icon("trend")}</span>
    <span><b>VO2 max ${up ? "up" : "down"} to ${Math.round(c.value)}</b><br><span class="mute">${up ? "Your fitness is improving." : "A small dip; it moves slowly."} Tap to see the trend.</span></span></button>`;
}

function weekRow(today) {
  const from = dateObj(weekStart(today)).getTime() - 12 * 3600000;
  const runs = sessions().filter((s) => s.start >= from && isDistanceSport(s.type) && s.type !== 53);
  const km = runs.reduce((a, s) => a + (s.distance || 0), 0);
  const dates = dateRange(addDays(weekStart(today), 6), 7).filter((d) => d <= today);
  const all = nights();
  const sleepMins = dates.map((d) => all.get(d)).filter(Boolean).map((s) => sleepStats(s).asleepMin);
  const kcals = dates.filter((d) => d < today).map(nutritionOn).filter(Boolean).map((n) => n.kcal);
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const cell = (label, val) => `<div class="st"><small>${label}</small><b class="num">${val}</b></div>`;
  return `<div class="sh">This week</div><div class="grid3">
    ${cell("Run distance", `${(km / 1000).toFixed(1)} km`)}
    ${cell("Avg sleep", avg(sleepMins) == null ? "–" : fmtHmShort(avg(sleepMins)))}
    ${cell("Avg intake", avg(kcals) == null ? "–" : fmtInt(avg(kcals)))}</div>`;
}

registerPage("pHome", renderHome);

/** Resting heart rate of the latest day with readings, and that day's range. */
function heartTile(today) {
  const days = heartDays();
  if (!days.length) return heartTileEmpty();
  const date = days[days.length - 1], d = Store.data.heart[date], rest = restingOf(d);
  const when = date === today ? "Today" : fmtDay(date);
  return `<button class="tile wide" data-open="pHeart"><div class="tk"><i>${icon("heart")}</i>Heart rate</div>
    <div style="display:flex;align-items:baseline;gap:6px;margin-top:6px"><span class="big num teal">${rest || "–"}</span><span class="mute">bpm resting</span></div>
    <div class="small mute">${esc(when)}${d.min ? ` · <span class="num">${d.min}–${d.max}</span> bpm` : ""}</div></button>`;
}

/** No heart rate yet: say whether it is still coming or could not be read. */
function heartTileEmpty() {
  const err = (Store.data.errors || []).find((e) => e.startsWith("heart"));
  const denied = err && err.includes("SecurityException");
  const msg = denied ? "Heart rate access is off. Turn it on in Settings › Allow access." : err ? `Could not read heart rate: ${err.slice(7)}` : Store.syncing ? "Reading your heart rate…" : "No heart rate synced yet. Tap sync above.";
  return `<div class="tile wide"><div class="tk"><i>${icon("heart")}</i>Heart rate</div><div class="small mute" style="margin-top:6px">${esc(msg)}</div></div>`;
}
