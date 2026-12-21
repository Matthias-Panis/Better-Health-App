// Scrollable bar rows (Steps, Heart rate, Sleep): a timeline of slim bars you scroll sideways.
// The scale follows the bars in view (rescaleBars), with grid lines, a goal line and an average
// line; scrolling snaps to whole bars, and the bars are sized so a whole number fits the width.
"use strict";

const BAR_FMT = {}; // row id -> formats the grid line values

/**
 * items: [{key, label, sub?, value, from?, mark?, now?}], oldest first. With `from` a bar floats from
 * `from` up to `value` (a range, like lowest to highest heart rate); `mark` puts a dash across it (like resting),
 * `mark2` a second one (resting asleep).
 * opts: {height, floor?, fixedMax?, goal?, avg?, width?, gap?, perView?, selected?, tickFmt?, boxes?, step?, zero?}; with step the
 * row snaps to every step-th bar (12: a year of months per screen); with zero a grid line marks 0; with fixedMax the
 * scale stays put; with boxes the bars are muted boxes with square ends, for ranges.
 * Bind it with bindScrollBars once it is on the page.
 */
function scrollBars(id, items, opts) {
  const h = opts.height || 150, lo = opts.floor || 0;
  const subs = items.some((x) => x.sub); // every bar gets the second label row, so all bars start on one line
  const base = subs ? 38 : 21;
  const cols = items.map((x) => `<div class="col ${x.key === opts.selected ? "sel" : ""}" data-key="${esc(x.key)}" role="button" aria-label="${esc(x.aria || x.label)}">
      <div class="v num"></div><div class="b ${x.now ? "now" : ""}" data-v="${x.value}"${x.from ? ` data-from="${x.from}"` : ""}>${x.mark ? `<i class="mk" data-v="${x.mark}"></i>` : ""}${x.mark2 ? `<i class="mk mk2" data-v="${x.mark2}"></i>` : ""}</div>
      <div class="l ${x.now ? "now" : ""}">${esc(x.label)}</div>${subs ? `<div class="l2">${esc(x.sub || "")}</div>` : ""}</div>`).join("");
  if (opts.tickFmt) BAR_FMT[id] = opts.tickFmt;
  const data = `data-h="${h}" data-lo="${lo}" data-base="${base}" data-goal="${opts.goal || 0}" data-fixed="${opts.fixedMax || 0}"${opts.boxes ? ` data-boxes="1"` : ""}${opts.allLabels ? ` data-all="1"` : ""}${opts.step ? ` data-step="${opts.step}"` : ""}${opts.zero ? ` data-zero="1"` : ""}${opts.perView ? ` data-per="${Math.min(opts.perView, Math.max(items.length, 1))}"` : ""}`;
  const gap = opts.gap ? ` style="gap:${opts.gap}px"` : "";
  // One description for the whole chart (role img makes the bars inside it plain): the phone's accessibility
  // services would otherwise describe every bar again after each change, a big part of a frame with years of bars
  return `<div class="sbwrap${opts.tickFmt ? " ticked" : ""}" role="img" aria-label="${esc(opts.label || "Bar chart; the numbers are above and below it")}"><div class="tlabels"></div><div class="sbars" id="${id}" ${data} style="height:${h + base + 25}px;--colw:${opts.width || 42}px">
    <div class="track"${gap}><div class="tlines"></div>${opts.goal ? `<div class="goal"></div>` : ""}${opts.avg ? `<div class="avg" hidden></div>` : ""}${cols}</div></div></div>`;
}

/**
 * Sizes the bars from two screens before a to two after b that are not on the row's current scale yet. Only
 * those in view (a..b) glide to their new height; the others just take it (class "still": no transition), so
 * the phone animates a screen of bars, not five.
 */
function sizeNearBars(box, a, b) {
  const bars = box._bars, span = b - a + 1, still = [];
  for (let i = Math.max(0, a - 2 * span), end = Math.min(bars.length - 1, b + 2 * span); i <= end; i++) {
    if (bars[i]._scale === box._scale) continue;
    if (i < a || i > b) { bars[i].classList.add("still"); still.push(bars[i]); }
    sizeBar(box, bars[i], box._minPill);
    bars[i]._scale = box._scale;
  }
  if (still.length) requestAnimationFrame(() => { for (const el of still) el.classList.remove("still"); });
}

/** Height in px of a value on the row's current scale. */
function barHeight(box, v) {
  const d = box.dataset, lo = Number(d.lo), max = Number(d.max);
  const h = Number(d.h); // capped, so a tall bar just out of view never pokes above the chart
  return v > lo ? Math.min(h, Math.max(3, Math.round(((v - lo) / (max - lo)) * h))) : 0;
}

/**
 * Scales the row to the bars a..b (indexes) in view: bar heights, goal line and grid lines. Only the bars in and
 * near view are sized (sizeNearBars); the others when they come near. Sizing every bar of years of days at
 * each new scale is what made scrolling stutter.
 */
function rescaleBars(box, a, b) {
  const bars = box._bars || (box._bars = box.querySelectorAll(".col .b")), d = box.dataset, base = Number(d.base);
  let top = Math.max(Number(d.lo) + 1, Number(d.goal));
  for (let i = a; i <= b && i < bars.length; i++) top = Math.max(top, Number(bars[i].dataset.v));
  const max = Number(d.fixed) || top * 1.1, old = Number(d.max);
  if (old && Math.abs(max - old) / old < 0.04) { sizeNearBars(box, a, b); return; } // hardly changed: the scale stays
  d.max = max;
  box._scale = (box._scale || 0) + 1;
  if (!box._minPill) box._minPill = d.boxes ? 4 : Math.min(14, bars.length ? bars[0].getBoundingClientRect().width || 14 : 14); // read once, not per bar
  sizeNearBars(box, a, b);
  const goal = box.querySelector(".goal");
  if (goal) goal.style.bottom = `${base + barHeight(box, Number(d.goal))}px`;
  const ticks = (d.zero ? [0] : []).concat(niceTicks(Number(d.lo), Number(d.max), Number(d.fixed) > 0)), fmt = BAR_FMT[box.id];
  placeTicks(box.querySelector(".tlines"), ticks, (v) => base + barHeight(box, v), (v) => `<div class="tick${v === 0 ? " zero" : ""}"></div>`);
  if (fmt) placeTicks(box.parentElement.querySelector(".tlabels"), ticks, (v) => base + barHeight(box, v) - 7, (v) => `<span class="tickl num">${esc(fmt(v))}</span>`);
}

/**
 * Grid lines (or their labels) at these values. A value that stays keeps its element, so it glides
 * to its new place with the bars instead of jumping; new values fade in, old ones go.
 */
function placeTicks(box, values, y, html) {
  const keep = new Map([...box.children].map((el) => [el.dataset.t, el]));
  for (const v of values) {
    let el = keep.get(String(v));
    if (el) keep.delete(String(v));
    else {
      box.insertAdjacentHTML("beforeend", html(v));
      el = box.lastElementChild;
      el.dataset.t = String(v);
      el.classList.add("fresh");
      requestAnimationFrame(() => el.classList.remove("fresh"));
    }
    el.style.bottom = `${y(v)}px`;
  }
  for (const el of keep.values()) el.remove();
}

/** Height of a bar, or for a range bar its bottom and height, and the place of its dot. */
function sizeBar(box, el, minPill) {
  const top = barHeight(box, Number(el.dataset.v)), bottom = el.dataset.from ? barHeight(box, Number(el.dataset.from)) : 0;
  const minH = el.dataset.from ? minPill : (top ? 4 : 0); // a range is at least a round pill (a box: 4 px)
  el.style.height = `${Math.max(top ? minH : 0, top - bottom)}px`;
  el.style.marginBottom = `${bottom}px`;
  for (const mk of el.children) mk.style.bottom = `${barHeight(box, Number(mk.dataset.v)) - bottom}px`; // centred on the value by its CSS
}

/** Exact left edge of a bar within the row's scroll area (offsetLeft rounds to whole pixels). */
function colLeft(box, col) { return col.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft; }

/**
 * Where the bars stand, worked out instead of measured: they are all as wide, with the same gap, so the first
 * bar and the step to the next say where every bar is. Measuring each one (hundreds, years of days) is what
 * made drawing the row slow. {x0, slot, w, n}; fitBars makes it be worked out again.
 */
function barGeom(box) {
  if (box._geom) return box._geom;
  const cols = box.querySelectorAll(".col"), n = cols.length;
  if (!n) return { x0: 0, slot: 1, w: 0, n: 0 };
  const w = cols[0].getBoundingClientRect().width, x0 = colLeft(box, cols[0]);
  const slot = n > 1 ? colLeft(box, cols[1]) - x0 : w;
  return (box._geom = { x0, slot: slot || 1, w, n });
}

/** Two to four round values between lo and max for grid lines: 50/60/70, 5k/10k/15k; with `upTo`, max itself too. */
function niceTicks(lo, max, upTo) {
  const raw = (max - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) || 10 * mag;
  const out = [];
  const first = upTo ? Math.ceil((lo + 1) / step) * step : Math.ceil((lo + step * 0.3) / step) * step;
  for (let v = first; upTo ? v <= max : v < max * 0.97; v += step) out.push(v);
  return out;
}

/** Moves the dotted average line (rows made with opts.avg); call after rescaleBars. */
function setAvgLine(box, value) {
  const a = box.querySelector(".avg");
  if (!a) return;
  const show = value > Number(box.dataset.lo), y = Number(box.dataset.base) + barHeight(box, value);
  a.hidden = !show;
  a.style.bottom = `${y}px`;
  const wrap = box.parentElement;
  let tag = wrap.querySelector(".avgl");
  if (!tag && wrap.classList.contains("ticked")) wrap.insertAdjacentHTML("beforeend", `<span class="avgl">Avg</span>`), tag = wrap.querySelector(".avgl");
  if (tag) { tag.hidden = !show; tag.style.bottom = `${y - 8}px`; }
}

function bindScrollBars(box, selected, onSelect) {
  onBarTap(box, (key) => { selectBar(box, key); onSelect(key); });
  fitBars(box);
  snapBars(box);
  scrollBarsTo(box, selected, false);
  watchBarsInView(box, (a, b) => rescaleBars(box, a, b)); // first, so screens' own watchers see the new scale
}

/** Stretches the bars a little so a whole number of them fills the width: with snapping, no half bars. */
function fitBars(box) {
  const track = box.querySelector(".track"), cs = getComputedStyle(track), per = Number(box.dataset.per);
  if (per) track.style.gap = `${per <= 8 ? 8 : per <= 16 ? 5 : per <= 31 ? 3 : per <= 60 ? 2 : 1}px`; // zoomed out: tighter
  const gap = parseFloat(track.style.gap || cs.columnGap) || 0, pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const want = parseFloat(box.style.getPropertyValue("--colw")) || 42, room = box.clientWidth - pad;
  if (room <= 0) return;
  const n = per || Math.max(1, Math.round((room + gap) / (want + gap)));
  const w = (room - gap * (n - 1)) / n;
  box.style.setProperty("--colw", `${w}px`);
  box.style.setProperty("--bw", w < 12 ? "80%" : "46%");
  box._geom = null;
  box._minPill = 0; // the bar width changed: read it again
  thinLabels(box, w + gap);
}

/** Zoomed out, only every few bars keep their date label (counted from the newest), so labels never overlap. */
function thinLabels(box, slot) {
  if (box.dataset.all) return; // the row picked its own labels
  const every = Math.max(1, Math.ceil(30 / slot)), cols = box.querySelectorAll(".col");
  cols.forEach((c, i) => {
    const show = (cols.length - 1 - i) % every === 0;
    for (const l of c.querySelectorAll(".l, .l2")) l.style.visibility = show ? "" : "hidden";
  });
}

/** Pinch on the row: fingers together zooms out (+1 per step), apart zooms in (-1); onZoom(steps) once the pinch ends. */
function onPinch(box, onZoom) {
  let d0 = 0, steps = 0;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  // Listening to finger moves in a way that can stop scrolling (passive: false) makes every scroll wait for the
  // app, frame by frame (60 fps at most on a 120 Hz screen): so only while two fingers are down.
  const move = (e) => {
    if (e.touches.length !== 2 || !d0) return;
    e.preventDefault();
    const r = dist(e.touches) / d0;
    if (r < 0.72) { steps++; d0 = dist(e.touches); } else if (r > 1.38) { steps--; d0 = dist(e.touches); }
  };
  box.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 2) return;
    d0 = dist(e.touches); steps = 0;
    box.addEventListener("touchmove", move, { passive: false });
  }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (!d0 || e.touches.length >= 2) return;
    box.removeEventListener("touchmove", move, { passive: false });
    const s = steps;
    d0 = 0; steps = 0;
    if (s) onZoom(s);
  }, { passive: true });
  box.addEventListener("touchcancel", () => { box.removeEventListener("touchmove", move, { passive: false }); d0 = 0; steps = 0; }, { passive: true });
}

/**
 * When a scroll comes to rest, slides to the nearest whole bar:
 * a bar more than half in view comes fully in, one less than half goes out.
 */
function snapBars(box) {
  let touching = false, timer = 0;
  const settle = () => {
    if (touching) return;
    const g = barGeom(box);
    if (!g.n) return;
    const pad = g.x0, x = box.scrollLeft + pad, max = box.scrollWidth - box.clientWidth;
    const step = Number(box.dataset.step) || 1;
    const i = Math.max(0, Math.min(Math.floor((g.n - 1) / step) * step, Math.round((x - g.x0) / (g.slot * step)) * step)); // the nearest bar (a step's first)
    const target = Math.min(max, Math.max(0, g.x0 + i * g.slot - pad));
    if (Math.abs(target - box.scrollLeft) > 1) box.scrollTo({ left: target, behavior: "smooth" });
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(settle, 120); };
  box.addEventListener("touchstart", () => { touching = true; clearTimeout(timer); }, { passive: true });
  box.addEventListener("touchend", () => { touching = false; later(); }, { passive: true });
  box.addEventListener("scroll", later, { passive: true });
}

function selectBar(box, key) {
  for (const c of box.querySelectorAll(".col.sel")) c.classList.remove("sel");
  const col = box.querySelector(`.col[data-key="${CSS.escape(key)}"]`);
  if (col) col.classList.add("sel");
}

/** Calls onView(first, last), the indexes of the bars in view, now and whenever scrolling changes them. */
function watchBarsInView(box, onView) {
  let prev = "", queued = false;
  const check = () => {
    queued = false;
    const g = barGeom(box), a = box.scrollLeft, b = a + box.clientWidth, mid = (i) => g.x0 + i * g.slot + g.w / 2;
    if (!g.n) return;
    const first = Math.max(0, Math.ceil((a - g.x0 - g.w / 2) / g.slot)); // the first bar whose middle is in view
    const last = Math.min(g.n - 1, Math.floor((b - g.x0 - g.w / 2) / g.slot));
    if (first >= g.n || mid(first) > b || last < first || `${first}:${last}` === prev) return;
    prev = `${first}:${last}`;
    onView(first, last);
  };
  box.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(check); } }, { passive: true });
  check();
}

/** After the user scrolls and the row comes to rest, calls onRest(index) with the rightmost bar in view. */
function onBarsRest(box, onRest) {
  let rest = 0, first = true;
  watchBarsInView(box, (a, b) => {
    if (first) { first = false; return; } // the row was just drawn, not scrolled
    clearTimeout(rest);
    rest = setTimeout(() => onRest(b), 300);
  });
}

/** Brings the bar with this key into view, near the right edge (the newest days are on the right). */
function scrollBarsTo(box, key, smooth) {
  const col = box.querySelector(`.col[data-key="${CSS.escape(key)}"]`);
  if (!col) return;
  const l = colLeft(box, col), w = col.getBoundingClientRect().width;
  const left = l + w + parseFloat(getComputedStyle(box.querySelector(".track")).paddingRight) - box.clientWidth;
  if (l >= box.scrollLeft - 0.5 && l + w <= box.scrollLeft + box.clientWidth + 0.5) return;
  box.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
}
