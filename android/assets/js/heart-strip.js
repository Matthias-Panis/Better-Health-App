// Scrolling the heart rate row: it snaps to whole days (or months), the scale fits the slots in view,
// and the header (dates, average) follows what is on screen; the tiles under it once scrolling stops.
"use strict";

/** The row's parts; filled by bindHeartStrip once it is on the page and its width is known. */
function heartStripBox() {
  return `<div class="hscroll"><div class="hstrack"><div class="hsnaps"></div><div class="hplot"></div></div></div><div class="hscalebox"></div>`;
}

/** Sets up the row: the width of a slot, where it starts (the anchor day at the right edge), and its scrolling. */
function bindHeartStrip(el, items, today) {
  const box = $("#heartChart", el), sc = $(".hscroll", box), per = HEART_PER[HeartView.view];
  const slot = Math.max(8, (box.clientWidth || window.innerWidth - 24) - HEART_R) / per;
  const st = box._strip = { items, per, slot, a: -1, b: -1, scale: null, pieces: new Map() };
  const track = $(".hstrack", box);
  track.style.width = `${slot * items.length}px`;
  track.style.setProperty("--slot", `${slot}px`);
  $(".hsnaps", box).innerHTML = "<i></i>".repeat(items.length);
  sc.scrollLeft = Math.max(0, (heartSlotIndex(items, HeartView.anchor) + 1 - per) * slot);
  heartStripMoved(el, today);
  heartStripSettled(el, today, true);
  sc.addEventListener("scroll", () => {
    cancelAnimationFrame(st.raf);
    st.raf = requestAnimationFrame(() => heartStripMoved(el, today));
    clearTimeout(st.idle);
    st.idle = setTimeout(() => heartStripSettled(el, today), 160);
  }, { passive: true });
}

/** The slot holding a date (the last one when it is past the end). */
function heartSlotIndex(items, date) {
  const i = items.findIndex((it) => it.dates[it.dates.length - 1] >= date);
  return i < 0 ? items.length - 1 : i;
}

/** The slots in view: {a, b} indexes and the dates in them up to today. */
function heartInView(el, today) {
  const box = $("#heartChart", el), st = box._strip, sc = $(".hscroll", box);
  const a = Math.max(0, Math.min(st.items.length - st.per, Math.round(sc.scrollLeft / st.slot))), b = Math.min(st.items.length - 1, a + st.per - 1);
  return { a, b, dates: st.items.slice(a, b + 1).flatMap((it) => it.dates).filter((d) => d <= today) };
}

/** While scrolling: the pieces of the row coming into view, a new scale when they need one, and the header. */
function heartStripMoved(el, today) {
  const box = $("#heartChart", el), st = box._strip, v = heartInView(el, today);
  if (v.a === st.a && v.b === st.b) return;
  st.a = v.a; st.b = v.b;
  const sc = heartScale(st.items.slice(v.a, v.b + 1), HeartView.line);
  if (!st.scale) drawHeartStrip(box, sc); // the first drawing (or a new line) at once
  else {
    syncHeartPieces(box); // same scale: only a piece coming into view is drawn
    const rescale = sc.lo !== st.scale.lo || sc.hi !== st.scale.hi || sc.step !== st.scale.step;
    clearTimeout(st.scaleT);
    if (rescale) st.scaleT = setTimeout(() => drawHeartStrip(box, sc), HEART_SCALE_WAIT); // a moment later: not at every day scrolled past
  }
  if (v.dates.length) setHeartHeader($("#heartHeadIn", el), v.dates, today, v.b >= st.items.length - 1);
}

/** How long the scale waits after the days in view change before it fits them, in ms. */
const HEART_SCALE_WAIT = 350;

/**
 * The row is drawn in pieces of one screen (7 days, 30 days, 12 months) each, only those in view and one on
 * either side: scrolling then draws one small piece now and then, not the whole row (that made it stutter).
 * On a new scale every piece is drawn again and fades over; after the first drawing nothing grows in.
 */
function drawHeartStrip(box, sc) {
  const st = box._strip, plot = $(".hplot", box), again = !!st.scale;
  if (!st.scale || sc.lo !== st.scale.lo || sc.hi !== st.scale.hi || sc.step !== st.scale.step) $(".hscalebox", box).innerHTML = heartScaleSvg(sc);
  st.scale = sc;
  if (again) box.classList.remove("grow"); // only the first drawing grows in
  plot.textContent = "";
  st.pieces = new Map();
  syncHeartPieces(box);
  if (again) { for (const el of [plot, $(".hscalebox", box)]) { el.classList.remove("rescale"); void el.offsetWidth; el.classList.add("rescale"); } }
}

/** Draws the pieces in view and beside it that are missing, and drops those far away. */
function syncHeartPieces(box) {
  const st = box._strip, per = st.per, last = Math.floor((st.items.length - 1) / per);
  const lo = Math.max(0, Math.floor(Math.max(0, st.a) / per) - 1), hi = Math.min(last, Math.floor(Math.max(0, st.b) / per) + 1);
  for (const [k, svg] of st.pieces) if (k < lo - 1 || k > hi + 1) { svg.remove(); st.pieces.delete(k); }
  for (let k = lo; k <= hi; k++) if (!st.pieces.has(k)) st.pieces.set(k, heartPiece(box, k));
}

/**
 * One piece: slots k·per up to the next piece, drawn with one slot more on either side and cut to its own
 * width, so the line runs on into the next piece without a gap.
 */
function heartPiece(box, k) {
  const st = box._strip, n = st.items.length, a = k * st.per, b = Math.min(n, a + st.per);
  const e0 = Math.max(0, a - 1), e1 = Math.min(n, b + 1);
  const html = heartStripSvg(st.items.slice(e0, e1), HeartView.line, HeartView.view === "year" ? null : HeartView.day, st.slot, st.scale, { x: (a - e0) * st.slot, w: (b - a) * st.slot });
  const plot = $(".hplot", box);
  plot.insertAdjacentHTML("beforeend", html);
  const svg = plot.lastElementChild;
  svg.style.left = `${a * st.slot}px`;
  return svg;
}

/** The header for the days in view: drawn once, then only its words and numbers change while scrolling. */
function setHeartHeader(head, dates, today, atEnd) {
  const from = dates[0], to = dates[dates.length - 1];
  const html = heartHeader(from, to, dates, today, atEnd);
  if (!head.firstElementChild) { head.innerHTML = html; return; }
  const tmp = document.createElement("div");
  tmp.innerHTML = html;
  const parts = [".daterange", ".avgtag", ".sumbig", ".hnav + .avgtag ~ .mute"];
  for (const sel of parts) {
    const now = head.querySelector(sel), next = tmp.querySelector(sel);
    if (now && next && now.innerHTML !== next.innerHTML) now.innerHTML = next.innerHTML;
  }
  const later = head.querySelector('[data-step="1"]');
  if (later) later.disabled = atEnd;
}

/** Once scrolling stops: the tiles for what is in view, and remember where it is (kept when redrawn). */
function heartStripSettled(el, today, first) {
  const v = heartInView(el, today);
  if (!v.dates.length) return;
  if (!first) HeartView.anchor = v.dates[v.dates.length - 1];
  $("#heartSum", el).innerHTML = heartSummary(v.dates, HeartView.view === "year" ? "months" : "days");
}

/** ‹ › scroll a screen back or forward. */
function scrollHeartStrip(el, dir) {
  const box = $("#heartChart", el), st = box._strip;
  $(".hscroll", box).scrollBy({ left: dir * st.per * st.slot, behavior: animScale() ? "smooth" : "auto" });
}
