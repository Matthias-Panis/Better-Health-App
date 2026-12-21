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
  const st = box._strip = { items, per, slot, a: -1, b: -1, scale: null };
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

/** While scrolling: a new scale when the slots in view need one, and the header for them. */
function heartStripMoved(el, today) {
  const box = $("#heartChart", el), st = box._strip, v = heartInView(el, today);
  if (v.a === st.a && v.b === st.b) return;
  st.a = v.a; st.b = v.b;
  const sc = heartScale(st.items.slice(v.a, v.b + 1), HeartView.line);
  if (!st.scale || sc.lo !== st.scale.lo || sc.hi !== st.scale.hi || sc.step !== st.scale.step) {
    if (st.scale) box.classList.remove("grow"); // only the first drawing grows in
    st.scale = sc;
    $(".hplot", box).innerHTML = heartStripSvg(st.items, HeartView.line, HeartView.view === "year" ? null : HeartView.day, st.slot, sc);
    $(".hscalebox", box).innerHTML = heartScaleSvg(sc);
  }
  if (v.dates.length) $("#heartHeadIn", el).innerHTML = heartHeader(v.dates[0], v.dates[v.dates.length - 1], v.dates, today, v.b >= st.items.length - 1);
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
