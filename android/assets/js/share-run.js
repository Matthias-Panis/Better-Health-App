// Share image for one workout: its numbers, and the route as a line (no map tiles, nothing fetched)
// or, without a route, its heart rate over time. Drawn with share-canvas.js.
"use strict";

function shareRun(page) {
  const w = Store.data.exercise[RunView.id];
  if (!w) return null;
  const s = scNew(page), route = Store.data.routes[w.id], hr = runHr(Store.details[w.id], route);
  const dur = (w.end - w.start) / 1000, dist = w.distance && isDistanceSport(w.type);
  let y = scHeader(s, w.title || runTitle(w), `${fmtClock(w.start)} · ${exerciseName(w.type)} · ${sourceName([w.origin])}`, s.c.act, localDate(w.start));
  y = dist ? scHero(s, y, fmtKm(w.distance), "km", s.c.act) : scHero(s, y, fmtDuration(dur), "", s.c.act);
  const bpm = w.avgHr ? { k: "Heart rate", v: String(Math.round(w.avgHr)), u: "bpm" } : null;
  const kcal = w.kcal ? { k: "Calories", v: fmtInt(w.kcal), u: "kcal" } : null;
  y = scStats(s, y, dist ? [{ k: "Pace", v: fmtPace(dur / (w.distance / 1000)), u: "/km" }, { k: "Time", v: fmtDuration(dur) }, bpm || kcal]
    : [bpm, kcal, w.maxHr ? { k: "Max heart rate", v: String(Math.round(w.maxHr)), u: "bpm" } : null]);
  const pts = route ? route.pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) : [];
  if (pts.length > 1) scRoute(s, scPanel(s, y + 20), pts);
  else if (hr.length > 5) scHrLine(s, scPanel(s, y + 20), hr);
  else runExtraTiles(s, w, y + 30, dist);
  scFooter(s);
  return s.cv;
}

/** Without a route or heart rate samples: the other numbers as tiles. */
function runExtraTiles(s, w, top, dist) {
  const t = (label, value, unit) => ({ color: s.c.act, label, value, unit });
  const tiles = [dist && w.kcal && w.avgHr ? t("Calories", fmtInt(w.kcal), "kcal") : null, // not already in the stats row
    dist && w.maxHr ? t("Max heart rate", String(Math.round(w.maxHr)), "bpm") : null].filter(Boolean);
  const gap = 24, cw = (SC.W - 2 * SC.pad - gap) / 2, ch = Math.min(260, (SC.H - 120 - top - gap) / 2);
  tiles.slice(0, 4).forEach((x, i) => scTile(s, SC.pad + (i % 2) * (cw + gap), top + Math.floor(i / 2) * (ch + gap), cw, ch, x));
}

/** The route as a line, fitted into `box`, with a dot at the start and at the finish. */
function scRoute(s, box, pts) {
  const g = s.g, k = Math.cos((pts[0][0] * Math.PI) / 180), step = Math.max(1, Math.floor(pts.length / 1500));
  const xy = pts.filter((p, i) => i % step === 0 || i === pts.length - 1).map(([lat, lon]) => [lon * k, -lat]);
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), spanX = Math.max(...xs) - x0 || 1e-9, spanY = Math.max(...ys) - y0 || 1e-9;
  const pad = 40, scale = Math.min((box.w - 2 * pad) / spanX, (box.h - 2 * pad) / spanY);
  const ox = box.x + (box.w - spanX * scale) / 2, oy = box.y + (box.h - spanY * scale) / 2;
  const at = (p) => [ox + (p[0] - x0) * scale, oy + (p[1] - y0) * scale];
  g.save();
  g.lineWidth = 12; g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = s.c.act;
  g.beginPath();
  xy.forEach((p, i) => { const [x, y] = at(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  g.stroke();
  g.restore();
  scDot(s, at(xy[xy.length - 1]), s.c.ink);
  scDot(s, at(xy[0]), s.c.act);
}

function scDot(s, [x, y], color) {
  const g = s.g;
  g.beginPath(); g.arc(x, y, 20, 0, 2 * Math.PI); g.fillStyle = s.c.card; g.fill();
  g.beginPath(); g.arc(x, y, 13, 0, 2 * Math.PI); g.fillStyle = color; g.fill();
}

/** Heart rate over the workout as a line with a soft area under it. */
function scHrLine(s, box, hr) {
  const g = s.g, t0 = hr[0].t, t1 = hr[hr.length - 1].t || t0 + 1, vals = hr.map((p) => p.bpm);
  const lo = Math.min(...vals) - 5, hi = Math.max(...vals) + 5, top = box.y + 50, chartH = box.h - 100;
  const at = (p) => [box.x + ((p.t - t0) / (t1 - t0 || 1)) * box.w, top + chartH - ((p.bpm - lo) / (hi - lo)) * chartH];
  scText(s, "Heart rate", box.x, box.y + 4, 30, { weight: 600, color: s.c.mute });
  scText(s, `${Math.max(...vals)} bpm max`, box.x + box.w, box.y + 4, 26, { color: s.c.mute, align: "right" });
  g.beginPath();
  hr.forEach((p, i) => { const [x, y] = at(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  g.lineWidth = 6; g.lineJoin = "round"; g.strokeStyle = s.c.act; g.stroke();
  g.lineTo(box.x + box.w, top + chartH); g.lineTo(box.x, top + chartH); g.closePath();
  g.globalAlpha = 0.15; g.fillStyle = s.c.act; g.fill(); g.globalAlpha = 1;
  scText(s, "0:00", box.x, box.y + box.h - 6, 26, { color: s.c.mute });
  scText(s, fmtDuration((t1 - t0) / 1000), box.x + box.w, box.y + box.h - 6, 26, { color: s.c.mute, align: "right" });
}
