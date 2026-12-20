// Scrollable bar rows (Steps, Heart rate, Sleep): a timeline of slim bars you scroll sideways.
// The scale follows the bars in view (rescaleBars), with grid lines, a goal line and an average
// line; scrolling snaps to whole bars, and the bars are sized so a whole number fits the width.
"use strict";

const BAR_FMT = {}; // row id -> formats the grid line values

/**
 * items: [{key, label, sub?, value, from?, mark?, now?}], oldest first. With `from` a bar floats from
 * `from` up to `value` (a range, like lowest to highest heart rate); `mark` puts a dot on it.
 * opts: {height, floor?, fixedMax?, goal?, avg?, width?, gap?, perView?, selected?, tickFmt?, line?}; with fixedMax the
 * scale stays put; with line the values are dots joined by a line, on a scale fitted to the values in view (not from 0).
 * Bind it with bindScrollBars once it is on the page.
 */
function scrollBars(id, items, opts) {
  const h = opts.height || 150, lo = opts.floor || 0;
  const subs = items.some((x) => x.sub); // every bar gets the second label row, so all bars start on one line
  const base = subs ? 38 : 21;
  const cols = items.map((x) => `<div class="col ${x.key === opts.selected ? "sel" : ""}" data-key="${esc(x.key)}" role="button" aria-label="${esc(x.aria || x.label)}">
      <div class="v num"></div><div class="b ${x.now ? "now" : ""}${opts.line ? " pt" : ""}" data-v="${x.value}"${x.from ? ` data-from="${x.from}"` : ""}>${x.mark ? `<i class="mk" data-v="${x.mark}"></i>` : ""}</div>
      <div class="l ${x.now ? "now" : ""}">${esc(x.label)}</div>${subs ? `<div class="l2">${esc(x.sub || "")}</div>` : ""}</div>`).join("");
  if (opts.tickFmt) BAR_FMT[id] = opts.tickFmt;
  const data = `data-h="${h}" data-lo="${lo}" data-base="${base}" data-goal="${opts.goal || 0}" data-fixed="${opts.fixedMax || 0}"${opts.line ? ` data-line="1"` : ""}${opts.allLabels ? ` data-all="1"` : ""}${opts.perView ? ` data-per="${Math.min(opts.perView, Math.max(items.length, 1))}"` : ""}`;
  const gap = opts.gap ? ` style="gap:${opts.gap}px"` : "";
  return `<div class="sbwrap${opts.tickFmt ? " ticked" : ""}"><div class="tlabels"></div><div class="sbars" id="${id}" ${data} style="height:${h + base + 25}px;--colw:${opts.width || 42}px">
    <div class="track"${gap}><div class="tlines"></div>${opts.line ? `<svg class="sline" aria-hidden="true"><path/></svg>` : ""}${opts.goal ? `<div class="goal"></div>` : ""}${opts.avg ? `<div class="avg" hidden></div>` : ""}${cols}</div></div></div>`;
}

/** Height in px of a value on the row's current scale. */
function barHeight(box, v) {
  const d = box.dataset, lo = Number(d.lo), max = Number(d.max);
  const h = Number(d.h); // capped, so a tall bar just out of view never pokes above the chart
  return v > lo ? Math.min(h, Math.max(3, Math.round(((v - lo) / (max - lo)) * h))) : 0;
}

/** Scales the row to the bars a..b (indexes) in view: bar heights, goal line and grid lines. */
function rescaleBars(box, a, b) {
  const bars = box.querySelectorAll(".col .b"), d = box.dataset, base = Number(d.base);
  if (d.line) return rescaleLine(box, bars, a, b);
  let top = Math.max(Number(d.lo) + 1, Number(d.goal));
  for (let i = a; i <= b && i < bars.length; i++) top = Math.max(top, Number(bars[i].dataset.v));
  d.max = Number(d.fixed) || top * 1.1;
  for (const el of bars) sizeBar(box, el);
  const goal = box.querySelector(".goal");
  if (goal) goal.style.bottom = `${base + barHeight(box, Number(d.goal))}px`;
  const ticks = niceTicks(Number(d.lo), Number(d.max), Number(d.fixed) > 0), fmt = BAR_FMT[box.id];
  box.querySelector(".tlines").innerHTML = ticks.map((v) => `<div class="tick" style="bottom:${base + barHeight(box, v)}px"></div>`).join("");
  const labels = box.parentElement.querySelector(".tlabels");
  if (fmt) labels.innerHTML = ticks.map((v) => `<span class="tickl num" style="bottom:${base + barHeight(box, v) - 7}px">${esc(fmt(v))}</span>`).join("");
}

/** Line rows: the scale fits the values in view with some room above and below, in steps of 5. */
function rescaleLine(box, bars, a, b) {
  const d = box.dataset, vals = [];
  for (let i = a; i <= b && i < bars.length; i++) { const v = Number(bars[i].dataset.v); if (v > 0) vals.push(v); }
  if (!vals.length) return;
  const mn = Math.min(...vals), mx = Math.max(...vals), pad = Math.max(3, (mx - mn) * 0.3);
  d.lo = Math.max(0, Math.floor((mn - pad) / 5) * 5);
  d.max = Math.ceil((mx + pad) / 5) * 5;
  const h = Number(d.h), y = (v) => Math.max(0, Math.min(h, ((v - d.lo) / (d.max - d.lo)) * h));
  for (const el of bars) { const v = Number(el.dataset.v); el.hidden = !(v > 0); el.style.marginBottom = `${y(v) - 4}px`; }
  drawLine(box, bars, y);
  const ticks = niceTicks(Number(d.lo), Number(d.max)), fmt = BAR_FMT[box.id], base = Number(d.base);
  box.querySelector(".tlines").innerHTML = ticks.map((v) => `<div class="tick" style="bottom:${base + y(v)}px"></div>`).join("");
  if (fmt) box.parentElement.querySelector(".tlabels").innerHTML = ticks.map((v) => `<span class="tickl num" style="bottom:${base + y(v) - 7}px">${esc(fmt(v))}</span>`).join("");
}

/** The line through the dots, broken where a day has no value. */
function drawLine(box, bars, y) {
  const track = box.querySelector(".track"), svg = track.querySelector(".sline"), H = track.clientHeight, base = Number(box.dataset.base);
  svg.setAttribute("width", track.scrollWidth); svg.setAttribute("height", H);
  let path = "", on = false;
  for (const el of bars) {
    const v = Number(el.dataset.v), col = el.parentElement;
    if (!(v > 0)) { on = false; continue; }
    path += `${on ? "L" : "M"}${(col.offsetLeft + col.offsetWidth / 2).toFixed(1)} ${(H - base - y(v)).toFixed(1)}`;
    on = true;
  }
  svg.firstElementChild.setAttribute("d", path);
}

/** Height of a bar, or for a range bar its bottom and height, and the place of its dot. */
function sizeBar(box, el) {
  const top = barHeight(box, Number(el.dataset.v)), bottom = el.dataset.from ? barHeight(box, Number(el.dataset.from)) : 0;
  const minH = el.dataset.from ? Math.min(14, el.getBoundingClientRect().width || 14) : (top ? 4 : 0); // a range is at least a round pill
  el.style.height = `${Math.max(top ? minH : 0, top - bottom)}px`;
  el.style.marginBottom = `${bottom}px`;
  const mk = el.firstElementChild;
  if (mk) mk.style.bottom = `${barHeight(box, Number(mk.dataset.v)) - bottom - 4}px`;
}

/** Exact left edge of a bar within the row's scroll area (offsetLeft rounds to whole pixels). */
function colLeft(box, col) { return col.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft; }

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
  box.addEventListener("touchstart", (e) => { if (e.touches.length === 2) { d0 = dist(e.touches); steps = 0; } }, { passive: true });
  box.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 2 || !d0) return;
    e.preventDefault();
    const r = dist(e.touches) / d0;
    if (r < 0.72) { steps++; d0 = dist(e.touches); } else if (r > 1.38) { steps--; d0 = dist(e.touches); }
  }, { passive: false });
  box.addEventListener("touchend", (e) => {
    if (!d0 || e.touches.length >= 2) return;
    const s = steps;
    d0 = 0; steps = 0;
    if (s) onZoom(s);
  }, { passive: true });
}

/**
 * When a scroll comes to rest, slides to the nearest whole bar:
 * a bar more than half in view comes fully in, one less than half goes out.
 */
function snapBars(box) {
  let touching = false, timer = 0;
  const settle = () => {
    if (touching) return;
    const pad = parseFloat(getComputedStyle(box.querySelector(".track")).paddingLeft);
    const cols = box.querySelectorAll(".col");
    const x = box.scrollLeft + pad, max = box.scrollWidth - box.clientWidth;
    let best = null;
    let bestL = 0;
    for (const c of cols) { const l = colLeft(box, c); if (!best || Math.abs(l - x) < Math.abs(bestL - x)) { best = c; bestL = l; } }
    if (!best) return;
    const target = Math.min(max, Math.max(0, bestL - pad));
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
  const mids = [...box.querySelectorAll(".col")].map((c) => colLeft(box, c) + c.getBoundingClientRect().width / 2);
  let prev = "", queued = false;
  const check = () => {
    queued = false;
    const a = box.scrollLeft, b = a + box.clientWidth;
    let first = mids.findIndex((m) => m >= a), last = first;
    while (last + 1 < mids.length && mids[last + 1] <= b) last++;
    if (first < 0 || mids[first] > b || `${first}:${last}` === prev) return;
    prev = `${first}:${last}`;
    onView(first, last);
  };
  box.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(check); } }, { passive: true });
  check();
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
