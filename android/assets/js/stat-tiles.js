// Summary cards as tiles instead of rows of text: a big number with a small label and a line
// under it, and a strip that shows which days reached the goal.
"use strict";

/**
 * The color of each kind of tile in the Colorful theme (style.css: .tint-*), by its label, so the
 * same number has the same color on every screen. The Android theme keeps them plain.
 */
const TILE_TINTS = {
  "Total": "steps", "Steps": "steps", "Eaten": "food", "Distance": "blue", "Most": "green", "Fewest": "orange", "Goal reached": "steps",
  "Best day": "green", "Best week": "steps", "Best month": "blue", "Best year": "purple",
  "Resting": "heart", "Average": "purple", "Lowest": "blue", "Highest": "red", "Heart rate": "heart",
  "Score": "sleep", "Asleep": "blue", "Sleep debt": "orange", "Deep sleep": "deep", "Bedtime": "purple", "Wake-up": "yellow",
  "Calories": "food", "Climb": "green", "Fastest 1 km": "purple",
  "Running": "heart", "Cycling": "blue", "Swimming": "teal", "Hiking": "green", "Workouts": "steps", "Active time": "blue", "Longest run": "heart", "Longest time": "blue", "Fastest 5 km+": "purple", "Fastest 10 km+": "orange", "Fastest half+": "red", "Most in a week": "green", "Most in a month": "steps", "All runs": "heart", "Weeks in a row": "yellow", "Goal streak": "yellow", "Cadence": "green", "Temperature": "orange", "Wind": "blue", "Humidity": "purple", "Rain": "blue", "VO2 max": "teal", "Duration": "blue", "REM sleep": "rem", "Sleep cycles": "purple", "Restfulness": "green", "Regularity": "yellow",
};

/**
 * Tiles whose label has an obvious symbol show it in place of the colored dot (in the tile's color in
 * Colorful, grey in Android). Abstract ones (Average, Best week, Sleep debt…) keep the dot.
 */
const TILE_ICONS = {
  "Heart rate": "heart", "Resting": "heart", "Steps": "steps", "Calories": "flame", "Cadence": "steps", "Total": "steps",
  "Distance": "map", "Longest run": "map", "All runs": "map", "Running": "run", "Cycling": "bike", "Swimming": "swim", "Hiking": "walk", "Workouts": "pulse",
  "Climb": "mountain", "Temperature": "thermo", "Humidity": "drop", "Wind": "wind", "Rain": "rain",
  "Longest time": "clock", "Active time": "clock", "Asleep": "clock", "VO2 max": "gauge",
  "Fastest 1 km": "zap", "Fastest 5 km+": "zap", "Fastest 10 km+": "zap", "Fastest half+": "zap", "Fastest": "zap",
  "Bedtime": "moon", "Wake-up": "sun",
};

/** " tint tint-x" for a label with a color, else "". */
function tintOf(label) { return TILE_TINTS[label] ? ` tint tint-${TILE_TINTS[label]}` : ""; }

/** One tile: a small label, the big number with its unit, and an optional line under it. */
function statTile(label, value, unit, sub, cls, look) {
  const ic = (look && look.ic) || TILE_ICONS[label], tint = look && look.tint ? ` tint tint-${look.tint}` : tintOf(label);
  const open = look && look.open, tag = open ? "button" : "div"; // look.open: a page to open when tapped
  return `<${tag} class="stat ${cls || ""}${tint}${ic ? " hasic" : ""}${open ? " tap" : ""}"${open ? ` data-open="${open}"` : ""}><div class="k">${ic ? icon(ic) : ""}${esc(label)}</div>
    <div class="n num">${value}${unit ? `<span class="u">${esc(unit)}</span>` : ""}</div>${sub ? `<div class="s">${sub}</div>` : ""}</${tag}>`;
}

/** Tiles two to a row. */
function statGrid(tiles) { return `<div class="stats2">${tiles.join("")}</div>`; }

/**
 * Which days reached the goal: up to two weeks a mark per day (a week also gets its day names,
 * days still to come stay faint), longer periods a bar.
 */
function goalStrip(days, goal, today) {
  const past = days.filter((d) => d.date <= today), hit = past.filter((d) => d.value >= goal).length;
  const head = `<div class="gstrip-h"><span class="k">Goal reached</span><b class="num">${hit}<span class="mute"> of ${past.length} days</span></b></div>`;
  if (days.length > 14) {
    const pct = past.length ? Math.round((hit / past.length) * 100) : 0;
    return `<div class="gstrip">${head}<div class="gbar"><i style="width:${pct}%"></i></div></div>`;
  }
  const names = days.length <= 7;
  const marks = days.map((d) => {
    const cls = d.date > today ? "future" : d.value >= goal ? "hit" : "";
    return `<span><i class="${cls}"></i>${names ? DAY_NAMES[dateObj(d.date).getDay()].slice(0, 1) : ""}</span>`;
  }).join("");
  return `<div class="gstrip">${head}<div class="gdots">${marks}</div></div>`;
}
