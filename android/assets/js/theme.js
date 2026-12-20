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
  const accent = dark ? c.a200 : c.a600;
  return {
    "--teal": accent,
    "--tealtx": accent,
    "--onteal": dark ? c.a800 : "#fff",
    "--soft": hexAlpha(accent, dark ? 0.14 : 0.1),
    "--soft2": hexAlpha(accent, dark ? 0.28 : 0.25),
    "--deep": dark ? c.a700 : c.a800,
    "--rem": dark ? c.a200 : c.a600,
    "--light": c.a100,
  };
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
