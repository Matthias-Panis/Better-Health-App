// The phone's own accent color (Material You, Android 12+) for menus, the tab bar, Home and
// Settings. Two themes (Settings › Colors): "color" adds a color per area on top (in style.css),
// "android" keeps the phone's accent everywhere.
// Light and dark mode come from the system through prefers-color-scheme in style.css.
"use strict";

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

/** The device's accent shades, or null in a browser and below Android 12. */
function readThemeColors() {
  try { return window.Android && Android.themeColors ? JSON.parse(Android.themeColors()) : null; } catch (e) { return null; }
}

/** "#0d7680" + 0.1 → "rgba(13,118,128,0.1)" */
function hexAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Which shade goes where: dark shades behind white text, light shades on a black background. */
function themeVars(c, dark) {
  const p = pickedColor(c, Store.settings.accent, dark), accent = p ? p.accent : dark ? c.a200 : c.a600;
  return {
    "--teal": accent,
    "--tealtx": accent,
    "--onteal": p ? p.on : dark ? c.a800 : "#fff",
    "--soft": hexAlpha(accent, dark ? 0.14 : 0.1),
    "--soft2": hexAlpha(accent, dark ? 0.28 : 0.25),
    "--deep": p ? p.row[dark ? 700 : p.shade === 800 ? 900 : 800] : dark ? c.a700 : c.a800,
    "--rem": accent,
    "--light": p ? p.row[100] : c.a100,
  };
}

/** The shades you can pick, per row of the phone's palette: only ones that read well on the page. */
const PICK_ROWS = ["Main", "Second", "Third"], PICK_DARK = [200, 300, 400, 500], PICK_LIGHT = [500, 600, 700, 800];
const DEFAULT_PICK = 2; // the color of the phone's own buttons

/** Color n (1 to 12) from the phone's palette: the accent, what is drawn on it, and its whole row. */
function pickedColor(c, n, dark) {
  if (!(n >= 1 && n <= 12)) n = DEFAULT_PICK;
  const row = c.pal && c.pal[Math.ceil(n / 4)];
  if (!row) return null;
  const shade = (dark ? PICK_DARK : PICK_LIGHT)[(n - 1) % 4];
  return { accent: row[shade], on: !dark || shade >= 500 ? "#fff" : row[shade === 200 ? 800 : 900], shade, row };
}

/** The colors to pick from, in three rows. */
function swatches(c, picked, dark) {
  if (!c || !c.pal) return "";
  return PICK_ROWS.map((name, r) => `<div class="swn">${name}</div><div class="sws">` + [1, 2, 3, 4].map((i) => {
    const n = r * 4 + i, p = pickedColor(c, n, dark), on = (picked || DEFAULT_PICK) === n;
    return `<button type="button" data-accent-pick="${n}" aria-label="${name} color, shade ${i}" aria-pressed="${on}" style="background:${p.accent};color:${p.on}">${on ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>' : ""}</button>`;
  }).join("") + "</div>").join("");
}

function applyThemeColors() {
  const root = document.documentElement, android = Store.settings.theme === "android";
  root.dataset.theme = android ? "android" : "color";
  for (const k of THEME_KEYS) root.style.removeProperty(k);
  const c = readThemeColors();
  if (!c) return;
  const vars = themeVars(c, darkQuery.matches);
  for (const k in vars) root.style.setProperty(k, vars[k]);
}

/** The variables themeVars sets, cleared before each switch. */
const THEME_KEYS = ["--teal", "--tealtx", "--onteal", "--soft", "--soft2", "--deep", "--rem", "--light"];

/** Follow a switch between light and dark while the app is open. */
function watchTheme() {
  darkQuery.addEventListener("change", () => { applyThemeColors(); renderAll(); });
}
