// Animations follow the phone's animation speed: every duration in style.css is multiplied by --anim,
// and with animations off (scale 0, or "reduce motion") none play at all.
"use strict";

function applyAnimScale() {
  const s = Bridge.animationScale(), off = s === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.style.setProperty("--anim", String(s));
  document.documentElement.classList.toggle("noanim", off);
}

/** The phone's animation speed for animations done in JavaScript: 0 when animations are off. */
function animScale() {
  if (document.documentElement.classList.contains("noanim")) return 0;
  const s = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--anim"));
  return Number.isFinite(s) ? s : 1;
}
