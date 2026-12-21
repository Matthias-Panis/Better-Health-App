// The route on a map you can move: drag to pan, pinch or double-tap to zoom, + and − buttons, and a
// button to fit the whole route again. No map library: OpenStreetMap tiles in a grid (fetched through
// TileProxy in the app) and the route in an SVG on top, both drawn from one view {z, cx, cy}:
// z the zoom (fractional while pinching; tiles use the nearest whole zoom, scaled), cx/cy the world
// pixel at the centre of the box at zoom z. Touching the run chart puts a dot where you were then.
"use strict";

const RunMap = { route: null, view: null, fit: null, box: null, pts: null, colors: null, mark: null, imgs: new Map(), W: 0, H: 240 };

/** The map's HTML; bindRunMap fills it once it is on the page. */
function routeMap(route) {
  const W = Math.min(window.innerWidth, 480) - 24, H = RunMap.H;
  const v = fitView(route.pts.map(([lat, lon]) => ({ lat, lon })), W, H, 22);
  if (!v) return "";
  const pts = thin(route.pts.filter((x) => x[0] != null && Number.isFinite(x[2])), 500);
  RunMap.pts = pts;
  RunMap.colors = paceColors(pts);
  RunMap.W = W;
  const lats = pts.map((x) => x[0]), lons = pts.map((x) => x[1]);
  const [ax, by] = worldPx(Math.min(...lats), Math.min(...lons), v.zoom), [bx, ay] = worldPx(Math.max(...lats), Math.max(...lons), v.zoom);
  RunMap.fit = { z: v.zoom, cx: (ax + bx) / 2, cy: (ay + by) / 2 };
  if (RunMap.route !== route) { RunMap.view = { ...RunMap.fit }; RunMap.mark = null; } // the same run drawn again keeps where you were
  RunMap.route = route;
  return `<div class="map livemap" id="runMap"><div class="tiles"></div><svg width="${W}" height="${H}" role="img" aria-label="Map of the route"></svg>
    <span class="chip">Route from ${route.source === "strava" ? "Strava" : "GPX"}</span>
    <div class="mapbtns"><button data-map="in" aria-label="Zoom in">+</button><button data-map="out" aria-label="Zoom out">−</button><button data-map="fit" aria-label="Show the whole route">${icon("map")}</button></div>
    <span class="attr">© OpenStreetMap contributors</span></div>${RunMap.colors ? paceLegend() : ""}`;
}

/** Screen position in the box of a point at the current view. */
function mapXY(lat, lon) {
  const v = RunMap.view, [x, y] = worldPx(lat, lon, v.z);
  return [x - v.cx + RunMap.W / 2, y - v.cy + RunMap.H / 2];
}

/** Draws tiles and route for the current view. Tiles already on screen are moved, not loaded again. */
function drawRunMap() {
  const box = RunMap.box;
  if (!box || !box.isConnected) return;
  const v = RunMap.view, tz = Math.max(2, Math.min(19, Math.round(v.z))), scale = 2 ** (v.z - tz), size = 256 * scale;
  const n = 2 ** tz, left = v.cx / scale - RunMap.W / 2 / scale, top = v.cy / scale - RunMap.H / 2 / scale; // in tz world px
  const layer = $(".tiles", box), seen = new Set();
  for (let ty = Math.floor(top / 256); ty <= Math.floor((top + RunMap.H / scale) / 256); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / 256); tx <= Math.floor((left + RunMap.W / scale) / 256); tx++) {
      const key = `${tz}/${((tx % n) + n) % n}/${ty}`;
      let img = RunMap.imgs.get(key);
      if (!img) {
        img = document.createElement("img");
        img.alt = "";
        img.src = `https://tile.openstreetmap.org/${key}.png`;
        RunMap.imgs.set(key, img);
      }
      if (img.parentNode !== layer) layer.appendChild(img);
      img.style.cssText = `left:${((tx * 256 - left) * scale).toFixed(1)}px;top:${((ty * 256 - top) * scale).toFixed(1)}px;width:${size + 0.5}px;height:${size + 0.5}px`;
      seen.add(img);
    }
  }
  for (const img of [...layer.children]) if (!seen.has(img)) img.remove();
  $("svg", box).innerHTML = routeSvg();
}

/** The route (one line per stretch of one pace color), start and finish, and the dot from the chart. */
function routeSvg() {
  const p = RunMap.pts, xy = p.map(([lat, lon]) => mapXY(lat, lon).map((k) => k.toFixed(1)).join(" "));
  let lines = "";
  if (RunMap.colors) {
    let start = 0;
    for (let i = 1; i <= p.length; i++) {
      if (i < p.length && RunMap.colors[i] === RunMap.colors[start]) continue;
      const part = xy.slice(start, Math.min(i + 1, p.length));
      if (part.length > 1) lines += `<path d="M${part.join("L")}" stroke="${RunMap.colors[start]}"/>`;
      start = i;
    }
  } else lines = `<path d="M${xy.join("L")}" style="stroke:var(--teal)"/>`;
  const [sx, sy] = mapXY(p[0][0], p[0][1]), [ex, ey] = mapXY(p[p.length - 1][0], p[p.length - 1][1]);
  let mark = "";
  if (RunMap.mark != null) {
    const q = p.reduce((a, b) => (Math.abs(b[2] - RunMap.mark) < Math.abs(a[2] - RunMap.mark) ? b : a), p[0]), [mx, my] = mapXY(q[0], q[1]);
    mark = `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="8" fill="var(--ink)" stroke="var(--card)" stroke-width="3"/>`;
  }
  return `<g fill="none" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${lines}</g>
    <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="6" fill="#a8174a" stroke="#fff" stroke-width="2.5"/>
    <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="7" fill="#2f8a4f" stroke="#fff" stroke-width="3"/>${mark}`;
}

/** Zooms by `dz` keeping the world point under (px, py) in the box where it is. */
function zoomMap(dz, px, py) {
  const v = RunMap.view, z = Math.max(3, Math.min(19, v.z + dz)), f = 2 ** (z - v.z);
  const ox = px - RunMap.W / 2, oy = py - RunMap.H / 2;
  RunMap.view = { z, cx: (v.cx + ox) * f - ox, cy: (v.cy + oy) * f - oy };
  drawRunMap();
}

/** Puts the chart's moment on the map (null hides it). */
function markRunMap(t) {
  RunMap.mark = t;
  if (RunMap.box && RunMap.box.isConnected) $("svg", RunMap.box).innerHTML = routeSvg();
}

/** Drag, pinch, double-tap and the buttons. */
function bindRunMap(el) {
  const box = $("#runMap", el);
  RunMap.box = box;
  if (!box) return;
  RunMap.imgs = new Map();
  drawRunMap();
  const touch = new Map();
  let pinch = null, lastTap = 0;
  const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  box.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".mapbtns")) return;
    try { box.setPointerCapture(e.pointerId); } catch (err) { /* keep going without capture */ }
    touch.set(e.pointerId, local(e));
    if (touch.size === 2) {
      const [a, b] = [...touch.values()];
      pinch = { dist: Math.hypot(a[0] - b[0], a[1] - b[1]), z: RunMap.view.z };
    }
    const now = Date.now();
    if (touch.size === 1 && now - lastTap < 300) { const [x, y] = local(e); zoomMap(1, x, y); lastTap = 0; } else lastTap = now;
  });
  box.addEventListener("pointermove", (e) => {
    if (!touch.has(e.pointerId)) return;
    const [x, y] = local(e), [px, py] = touch.get(e.pointerId);
    if (touch.size === 1) {
      RunMap.view = { ...RunMap.view, cx: RunMap.view.cx - (x - px), cy: RunMap.view.cy - (y - py) };
      touch.set(e.pointerId, [x, y]);
      drawRunMap();
    } else if (touch.size === 2 && pinch) {
      touch.set(e.pointerId, [x, y]);
      const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const target = pinch.z + Math.log2(d / pinch.dist);
      zoomMap(target - RunMap.view.z, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    }
  });
  const up = (e) => { touch.delete(e.pointerId); if (touch.size < 2) pinch = null; };
  box.addEventListener("pointerup", up);
  box.addEventListener("pointercancel", up);
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-map]");
    if (!b) return;
    if (b.dataset.map === "fit") { RunMap.view = { ...RunMap.fit }; drawRunMap(); }
    else zoomMap(b.dataset.map === "in" ? 1 : -1, RunMap.W / 2, RunMap.H / 2);
  });
}
