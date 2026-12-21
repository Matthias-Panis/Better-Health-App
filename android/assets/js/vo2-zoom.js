// The VO2 max chart on its page: 3 months, 6 months, a year or everything, pinch with two fingers to
// zoom in or out (and move them to slide along), and tap or drag with one finger to read a value.
"use strict";

/** [key, label, days (0: all)] */
const VO2_SPANS = [["m3", "3 months", 91], ["m6", "6 months", 182], ["year", "Year", 365], ["all", "All", 0]];
const Vo2View = { span: "year", win: null }; // win: {from, to} after a pinch
const VO2_MIN_DAYS = 14;

/** The time shown: the pinched window, else the chosen span up to today. */
function vo2Window(v) {
  if (Vo2View.win) return Vo2View.win;
  const days = VO2_SPANS.find((s) => s[0] === Vo2View.span)[2];
  return { from: days ? Date.now() - days * DAY_MS : v[0].t, to: Date.now() };
}

/** Narrower windows get a tighter scale, so zooming in shows small changes. */
function vo2MinRange({ from, to }) {
  const days = (to - from) / DAY_MS;
  return days <= 100 ? 2 : days <= 200 ? 3 : days <= 400 ? 6 : 8;
}

function vo2Plot(v) { const w = vo2Window(v); return vo2Chart(v, { ...w, minRange: vo2MinRange(w) }); }

/** The chart card with its period chips. */
function vo2ChartCard(v) {
  const chips = VO2_SPANS.map(([k, label]) => `<button data-vspan="${k}" class="${!Vo2View.win && k === Vo2View.span ? "on" : ""}">${label}</button>`).join("");
  return `<div class="card" id="vo2ChartCard"><div class="chips vchips">${chips}</div>
    <div id="vo2Plot" class="vplot">${vo2Plot(v)}</div><div class="hread small" id="vo2Read">${v.length >= 2 ? "Pinch to zoom · tap the line to read it" : ""}</div></div>`;
}

function bindVo2Chart(el, v) {
  const card = $("#vo2ChartCard", el);
  if (!card || v.length < 2) return;
  for (const b of card.querySelectorAll("[data-vspan]")) {
    b.addEventListener("click", () => {
      Vo2View.span = b.dataset.vspan; Vo2View.win = null;
      for (const c of card.querySelectorAll("[data-vspan]")) c.classList.toggle("on", c === b);
      $("#vo2Plot", card).classList.add("fresh"); // the new period fades in; a pinch follows the fingers instead
      $("#vo2Plot", card).innerHTML = vo2Plot(v);
      $("#vo2Read", card).textContent = "Pinch to zoom · tap the line to read it";
    });
  }
  bindVo2Touch(card, v);
}

/** One finger reads the nearest point; two fingers pinch and slide the window. */
function bindVo2Touch(card, v) {
  const plot = $("#vo2Plot", card), down = new Map();
  let pinch = null, frame = 0;
  const svgX = (e) => e.clientX - plot.getBoundingClientRect().left;
  plot.addEventListener("pointerdown", (e) => {
    down.set(e.pointerId, e);
    try { plot.setPointerCapture(e.pointerId); } catch (err) { /* not a live pointer */ }
    if (down.size === 2) { plot.classList.remove("fresh"); pinch = vo2PinchStart([...down.values()], plot, v); }
    else if (down.size === 1) vo2Read(card, svgX(e));
  });
  plot.addEventListener("pointermove", (e) => {
    if (!down.has(e.pointerId)) return;
    down.set(e.pointerId, e);
    if (pinch && down.size === 2) {
      Vo2View.win = vo2PinchWindow(pinch, [...down.values()], v);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { plot.innerHTML = vo2Plot(v); });
    } else if (!pinch && down.size === 1) vo2Read(card, svgX(e));
  });
  const up = (e) => {
    down.delete(e.pointerId);
    if (down.size < 2 && pinch) {
      pinch = null;
      for (const c of card.querySelectorAll("[data-vspan]")) c.classList.remove("on");
      $("#vo2Read", card).textContent = vo2WindowText(Vo2View.win);
    }
  };
  plot.addEventListener("pointerup", up);
  plot.addEventListener("pointercancel", up);
}

/** Where the pinch started: the window then, the fingers' spread and middle, and the time under it. */
function vo2PinchStart([a, b], plot, v) {
  const box = plot.getBoundingClientRect(), w = vo2Window(v), plotW = box.width - 40; // the plot without the scale
  const midClient = (a.clientX + b.clientX) / 2, mid = midClient - box.left - 4;
  return { w, plotW, midClient, mid, dist: Math.max(20, Math.abs(a.clientX - b.clientX)), at: w.from + (mid / plotW) * (w.to - w.from) };
}

/** The window for the fingers now: narrower or wider by their spread, the pinched time kept under their middle. */
function vo2PinchWindow(p, [a, b], v) {
  const dist = Math.max(20, Math.abs(a.clientX - b.clientX)), first = v[0].t, last = Date.now();
  const span = Math.min(last - first, Math.max(VO2_MIN_DAYS * DAY_MS, (p.w.to - p.w.from) * (p.dist / dist)));
  const mid = p.mid + ((a.clientX + b.clientX) / 2 - p.midClient);
  const from = Math.max(first, Math.min(last - span, p.at - (mid / p.plotW) * span));
  return { from, to: from + span };
}

/** "3 Oct – 21 Dec" for a pinched window. */
function vo2WindowText(w) {
  if (!w) return "";
  const f = (t) => { const d = new Date(t); return `${d.getDate()} ${MONTHS_LONG[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}`; };
  return `${f(w.from)} – ${f(w.to)} · tap a chip to go back`;
}

/** Marks the point nearest to x and writes its date and value under the chart. */
function vo2Read(card, px) {
  const svg = $(".vo2chart", card);
  if (!svg) return;
  let best = null;
  for (const p of svg.querySelectorAll(".vp")) if (!best || Math.abs(p.cx.baseVal.value - px) < Math.abs(best.cx.baseVal.value - px)) best = p;
  if (!best) return;
  const cx = best.cx.baseVal.value, cy = best.cy.baseVal.value, line = $(".scrub", svg), dot = $(".scrubdot", svg);
  line.setAttribute("x1", cx); line.setAttribute("x2", cx); dot.setAttribute("cx", cx); dot.setAttribute("cy", cy);
  line.removeAttribute("visibility"); dot.removeAttribute("visibility");
  $("#vo2Read", card).innerHTML = `${esc(fmtDayLong(localDate(Number(best.dataset.t))))} · <b class="num">${Number(best.dataset.v).toFixed(1)}</b>`;
}
