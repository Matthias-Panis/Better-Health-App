// Frame rate on screen, for finding what stutters (Settings › Debug). A small tag in the corner shows the
// screen's refresh rate (on the phone), the frames per second and the slowest frame of the last half second; every frame that
// missed a refresh is kept with the refresh rate, the page and the last thing you touched, so the Debug page can list them.
"use strict";

const Fps = { on: false, raf: 0, last: 0, frames: 0, worst: 0, since: 0, el: null, slow: [], action: "", hz: 0 };
const FPS_SLOW_MS = 50; // a clear stutter: the tag turns red

/** A frame is listed when it took over one and a half refreshes of the screen (12.5 ms at 120 Hz, 25 at 60): it missed one. */
function fpsMissed(ms) { return ms > 1.5 * (1000 / (Fps.hz || 60)); }

function startFps() {
  if (Fps.on) return;
  Fps.on = true;
  Bridge.inspectable(true); // the PC can record a timeline now (scripts/trace-phone.mjs)
  Fps.el = document.createElement("div");
  Fps.el.className = "fpstag";
  document.body.appendChild(Fps.el);
  Fps.last = Fps.since = performance.now();
  Fps.raf = requestAnimationFrame(fpsFrame);
}

function stopFps() {
  Fps.on = false;
  Bridge.inspectable(false);
  cancelAnimationFrame(Fps.raf);
  if (Fps.el) Fps.el.remove();
  Fps.el = null;
}

/** One frame: counts it, keeps it when it was slow, and updates the tag twice a second. */
function fpsFrame(now) {
  if (!Fps.on) return;
  const ms = now - Fps.last;
  Fps.last = now;
  Fps.frames++;
  Fps.worst = Math.max(Fps.worst, ms);
  if (fpsMissed(ms) && !document.hidden) fpsNoteSlow(ms);
  if (now - Fps.since >= 500) {
    const fps = Math.round((Fps.frames * 1000) / (now - Fps.since));
    if (!Fps.hzAt || now - Fps.hzAt > 2000) { Fps.hz = Bridge.refreshRate(); Fps.hzAt = now; } // asking Android takes a few ms: now and then
    const hz = Fps.hz;
    Fps.el.textContent = `${hz ? `${hz} Hz · ` : ""}${fps} fps · ${Math.round(Fps.worst)} ms`;
    Fps.el.classList.toggle("bad", Fps.worst >= FPS_SLOW_MS || fps < (hz || 60) * 0.75); // a real stutter, or well under what the screen does now
    Fps.frames = 0; Fps.worst = 0; Fps.since = now;
  }
  Fps.raf = requestAnimationFrame(fpsFrame);
}

/** A slow frame: when, how long, at what refresh rate, on which page, after what. The last 100 are kept (in memory only). */
function fpsNoteSlow(ms) {
  Fps.slow.unshift({ t: Date.now(), ms: Math.round(ms), hz: Fps.hz, page: current(), action: Fps.action });
  if (Fps.slow.length > 100) Fps.slow.length = 100;
}

/** What was touched last, in a few words: "tap Month", "swipe on Steps". */
function fpsAction(e) {
  if (!Fps.on) return;
  const b = e.target.closest && e.target.closest("button, [data-key], [data-open], label");
  const what = b ? (b.dataset.range || b.dataset.line || b.dataset.open || b.dataset.key || b.textContent.trim().slice(0, 24)) : "";
  Fps.action = e.type === "touchmove" ? `swipe/scroll${what ? " from " + what : ""}` : `tap ${what || e.target.tagName.toLowerCase()}`;
}

document.addEventListener("click", fpsAction, true);
document.addEventListener("touchmove", (e) => { if (Fps.on && !/^swipe/.test(Fps.action)) fpsAction(e); }, { capture: true, passive: true });
document.addEventListener("touchstart", () => { if (Fps.on) Fps.action = ""; }, { capture: true, passive: true });
window.addEventListener("load", () => { if (Store.settings.debug && Store.settings.showFps) startFps(); });

/** The Debug page's card: the switch, and the slow frames so far. */
function fpsCard() {
  const rows = Fps.slow.slice(0, 40).map((x) => `<tr><td class="num">${new Date(x.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
    <td class="num"><b${x.ms >= FPS_SLOW_MS ? ' style="color:var(--bad)"' : ""}>${x.ms}</b> ms</td><td class="num">${x.hz ? `${x.hz} Hz` : "–"}</td><td>${esc(x.page || "")}</td><td>${esc(x.action || "")}</td></tr>`).join("");
  return `<div class="card" id="fpsCard"><h2>Frame rate</h2>
    ${switchRow("showFps", "Show frame rate", "The screen's refresh rate, frames per second and the slowest frame, in the top corner; while on, the PC can also record a timeline over adb. Frames that missed a refresh (over 1.5 refreshes: 12.5 ms at 120 Hz) are listed here, with the refresh rate then; 50 ms or more in red.", Store.settings.showFps === true)}
    ${Fps.slow.length ? `<div class="row" style="margin:10px 0 6px"><span class="small mute">${Fps.slow.length === 1 ? "One slow frame" : `${Fps.slow.length} slow frames, newest first${Fps.slow.length > 40 ? " (the last 40 shown)" : ""}`}</span><button class="sec" id="fpsClear" style="margin-left:auto">Clear</button></div>
      <table class="t fpst">${rows}</table>` : `<div class="small mute" style="margin-top:8px">${Fps.on ? "No slow frames yet." : ""}</div>`}</div>`;
}

function bindFpsCard(el) {
  $("#showFps", el).addEventListener("change", (e) => {
    Store.settings.showFps = e.target.checked;
    saveSettings();
    if (e.target.checked) startFps(); else stopFps();
  });
  const c = $("#fpsClear", el);
  if (c) c.addEventListener("click", () => { Fps.slow = []; $("#fpsCard", el).outerHTML = fpsCard(); bindFpsCard(el); });
}
