// Home: today at a glance (steps, sleep and heart rate, the latest workout, nutrition, weight), then the week (week-summary.js).
"use strict";

const Home = { weightHtml: "" };

function renderHome(el) {
  const today = todayStr();
  el.innerHTML = homeHeader(today) + `<div class="stack">
    ${connectCard()}
    ${insightsCard()}
    ${stepsTile(today)}
    <div class="grid2">${sleepTile(today)}${heartTile(today)}</div>
    ${activityTile()}
    ${weightTile()}
    ${nutritionTile(today)}
    ${vo2Banner()}
    ${weekRow(today)}
  </div>`;
  $("#syncBtn", el).addEventListener("click", () => syncNow(false));
  const w = $("#weightTile", el);
  if (w) w.addEventListener("click", () => { if (!Bridge.openWeightTrend()) toast("Weight Trend is not installed"); });
  bindInsights(el);
  const c = $("#connectBtn", el);
  if (c) c.addEventListener("click", connectHealth);
  renderSyncState();
}

function homeHeader(today) {
  return `<header class="home"><div><h1>Better Health</h1>${buildBadge()}</div>
    <div class="hbtns"><button id="syncBtn" class="round soft" aria-label="Sync with Health Connect">${icon("sync")}</button>
${shareBtn()}</div></header>
    <div class="status" id="syncStatus"></div>`;
}

/**
 * On a build installed from the computer (or the browser preview): which build it is, so you can
 * see the new one really is on the phone. A normal install shows nothing.
 */
function buildBadge() {
  const text = buildText();
  return text ? `<div class="buildtag num">${esc(text)}</div>` : "";
}

/** "Test build · 21 Dec 10:42 · 37a83b8 + changes", "Preview" in a browser, or "" on a normal install. */
function buildText() {
  const b = typeof BUILD === "undefined" ? null : BUILD;
  if (b && !b.adb) return "";
  return b ? `Test build · ${fmtDay(localDate(b.time))} ${fmtClock(b.time)} · ${b.commit || "no git"}${b.changed ? " + changes" : ""}` : "Preview";
}

/** The same label in small print under the tab bar, on every page, so a screenshot shows which build it is. */
function showBuildFooter() {
  const text = buildText();
  if (!text || document.getElementById("buildfoot")) return;
  const el = document.createElement("div");
  el.id = "buildfoot"; el.className = "num"; el.textContent = text;
  document.body.appendChild(el);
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
    <div class="grid3" style="gap:12px;margin-top:12px">${macro("Protein", n.protein || 0, s.protein, "var(--m-prot)")}${macro("Carbs", n.carbs || 0, s.carbs, "var(--m-carb)")}${macro("Fat", n.fat || 0, s.fat, "var(--m-fat)")}</div>`
    : `<div class="empty" style="margin-top:6px">Nothing logged yet today.</div>`;
  return `<button class="tile wide" data-open="pNutrition"><div class="head" style="align-items:center">
    <div class="tk"><i>${icon("food")}</i>Nutrition today</div>${n ? `<span class="chip">${esc(sourceName(n.origins))}${n.updated ? ` · ${fmtClock(n.updated)}` : ""}</span>` : ""}</div>${body}</button>`;
}

/** "MacroFactor" for its package, otherwise the package name. */
function sourceName(origins) {
  const names = { "com.sbs.diet": "MacroFactor", "com.sbs.train": "MacroFactor Workouts", "com.sec.android.app.shealth": "Samsung Health",
    "com.strava": "Strava", "com.google.android.apps.fitness": "Fitbit" };
  const o = (origins || [])[0];
  if (o && o.startsWith("com.android.healthconnect.phone")) return "This phone"; // the phone's own step counter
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
  if (!s) return `<button class="tile wide" data-open="pActivities"><div class="tk"><i>${icon("pulse")}</i>Activity</div><div class="empty" style="margin-top:8px">No workouts yet.</div></button>`;
  const dist = s.distance && isDistanceSport(s.type);
  const dur = (s.end - s.start) / 1000;
  const cell = (label, val, unit) => `<div><div class="k">${label}</div><div class="n num">${val}${unit ? `<span class="u">${unit}</span>` : ""}</div></div>`;
  const cells = dist ? [cell("Distance", fmtKm(s.distance), "km"), cell("Pace", fmtPace(dur / (s.distance / 1000)), "/km"), cell("Time", fmtDuration(dur))]
    : [cell("Time", fmtDuration(dur)), s.kcal ? cell("Calories", fmtInt(s.kcal), "kcal") : "", s.avgHr ? cell("Heart rate", Math.round(s.avgHr), "bpm") : ""];
  const extra = [dist && s.avgHr ? `${Math.round(s.avgHr)} bpm avg` : "", dist && s.kcal ? `${fmtInt(s.kcal)} kcal` : ""].filter(Boolean).join(" · ");
  return `<button class="tile wide" data-open="pRun" data-id="${esc(s.id)}"><div class="tk"><i>${icon(exerciseIcon(s.type, s.origin))}</i>${esc(exerciseName(s.type))}<span class="when">${esc(capFirst(fmtRelDay(localDate(s.start))))}</span></div>
    <div class="trio">${cells.join("")}</div>
    ${extra ? `<div class="small mute num" style="margin-top:6px">${extra}</div>` : ""}</button>`;
}

const capFirst = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** VO2 max, always when there is a value: how it moved over 4 weeks; without one, why not. Opens its page. */
function vo2Banner() {
  const { points: v, estimated } = vo2Points();
  if (!v.length) {
    const why = vo2Missing();
    return why ? `<button class="banner" data-open="pVo2"><span class="ico">${icon("trend")}</span>
      <span><b>VO2 max: no estimate yet</b><br><span class="mute">${esc(why)}</span></span></button>` : "";
  }
  const last = v[v.length - 1], before = [...v].reverse().find((x) => x.t <= last.t - 28 * DAY_MS);
  const d = before ? last.value - before.value : 0;
  const move = !before ? "Tap to see the trend." : Math.abs(d) < 0.25 ? "Steady over the last 4 weeks." : `${d > 0 ? "Up" : "Down"} ${Math.abs(d).toFixed(1)} over the last 4 weeks.`;
  return `<button class="banner" data-open="pVo2"><span class="ico">${icon("trend")}</span>
    <span><b>VO2 max ${last.value.toFixed(1)}</b>${estimated ? ` <span class="esttag">estimate</span>` : ""}<br><span class="mute">${move} ${estimated ? `Last run ${esc(fmtRelDay(localDate(last.t)))}.` : ""}</span></span></button>`;
}

registerPage("pHome", renderHome);

/** The latest resting heart rate (with its day when that is not the day shown), and the range of the latest day with readings. */
function heartTile(today) {
  const days = heartDays();
  if (!days.length) return heartTileEmpty();
  const date = days[days.length - 1], d = Store.data.heart[date], r = latestResting(today);
  const own = r && r.date === date ? r.bpm : 0;
  const when = date === today ? "Today" : fmtDay(date);
  return `<button class="tile" data-open="pHeart"><div class="tk"><i>${icon("heart")}</i>Heart rate</div>
    <div class="mid num teal" style="margin:8px 0 2px">${r ? r.bpm : "–"}<span class="u s">resting${r && !own ? `, ${r.date === addDays(today, -1) ? "yesterday" : esc(fmtDay(r.date).split(" ")[0])}` : ""}</span></div>
    <div class="small mute num">${d.avg ? `avg ${Math.round(d.avg)} · ` : ""}${d.min ? `${d.min}–${d.max}` : ""} bpm${date === today ? "" : ` · ${esc(when)}`}</div>
    ${heartBar(d, own)}</button>`;
}

/** The day's range as a bar on a 40–180 bpm scale, with a dot at the resting heart rate (like Sleep's stage bar). */
function heartBar(d, rest) {
  if (!d.min || !d.max) return "";
  const pos = (v) => (Math.max(0, Math.min(1, (v - 40) / 140)) * 100).toFixed(1) + "%";
  return `<div class="heartbar" aria-label="Lowest to highest heart rate"><i style="left:${pos(d.min)};right:calc(100% - ${pos(d.max)})"></i>${rest ? `<b style="left:${pos(rest)}"></b>` : ""}</div>`;
}

/**
 * Trend weight from the Weight Trend app, exactly as it shows it (with its own settings). Tap to open
 * it. Nothing when Weight Trend is not installed or has no trend yet.
 */
function weightTile() {
  Home.weightHtml = weightTileHtml();
  return Home.weightHtml;
}

/**
 * Weight Trend may still be saving its trend when you come back here (it reads Health Connect first),
 * so Home looks again a few seconds after a resume and redraws when the tile changed.
 */
function refreshWeightTile() {
  if (current() !== "pHome" || weightTileHtml() === Home.weightHtml) return;
  renderPage("pHome");
}

function weightTileHtml() {
  const t = Bridge.weightTrend();
  if (!t || !Number.isFinite(t.kg)) return "";
  const pace = Number.isFinite(t.pace) ? `<span class="num">${t.pace > 0 ? "+" : t.pace < 0 ? "−" : ""}${Math.abs(t.pace).toFixed(2)}</span> kg a week` : "pace after a few weigh-ins";
  const when = localDate(t.time) === todayStr() ? "Today" : fmtDay(localDate(t.time));
  return `<button class="tile wide weighttile" id="weightTile"><div class="tk"><i>${icon("scale")}</i>Trend weight<span class="opens">${icon("next")}</span></div>
    <div style="display:flex;align-items:baseline;gap:6px;margin-top:6px"><span class="big num teal">${t.kg.toFixed(1)}</span><span class="mute">kg</span></div>
    <div class="small mute">${pace} · ${esc(when)} · opens Weight Trend</div></button>`;
}

/** No heart rate yet: say whether it is still coming or could not be read. */
function heartTileEmpty() {
  const err = (Store.data.errors || []).find((e) => e.startsWith("heart"));
  const denied = err && err.includes("SecurityException");
  const msg = denied ? "Heart rate access is off. Turn it on in Settings › Allow access." : err ? `Could not read heart rate: ${err.slice(7)}` : Store.syncing ? "Reading your heart rate…" : "No heart rate synced yet. Tap sync above.";
  return `<div class="tile wide"><div class="tk"><i>${icon("heart")}</i>Heart rate</div><div class="small mute" style="margin-top:6px">${esc(msg)}</div></div>`;
}
