// GPX files (shared from Samsung Health, Strava, ...): track points, and which run they belong to.

import type { TrackPoint } from "./runs.ts";

export interface Gpx { name: string | null; points: TrackPoint[] }

const num = (s: string | undefined): number | undefined => {
  if (s == null) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};

/** Parses <trkpt> (or <rtept>) points with time, elevation and heart rate (Garmin/Strava extension). */
export function parseGpx(xml: string): Gpx {
  const name = /<name>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/name>/.exec(xml)?.[1]?.trim() || null;
  const points: TrackPoint[] = [];
  const re = /<(trkpt|rtept)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = m[2], body = m[4] ?? "";
    const lat = num(/\blat\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1]);
    const lon = num(/\blon\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1]);
    if (lat == null || lon == null) continue;
    const time = /<time>\s*([^<]+?)\s*<\/time>/.exec(body)?.[1];
    const t = time ? Date.parse(time) : NaN;
    const p: TrackPoint = { t, lat, lon };
    const ele = num(/<ele>\s*([^<]+?)\s*<\/ele>/.exec(body)?.[1]);
    if (ele != null) p.ele = ele;
    const hr = num(/<(?:\w+:)?hr>\s*([^<]+?)\s*<\/(?:\w+:)?hr>/.exec(body)?.[1]);
    if (hr != null) p.hr = hr;
    points.push(p);
  }
  return { name, points };
}

/** Start and end time of the timed points, or null when the track has no times. */
export function timeRange(points: TrackPoint[]): { start: number; end: number } | null {
  const ts = points.map((p) => p.t).filter((t) => Number.isFinite(t));
  if (!ts.length) return null;
  return { start: Math.min(...ts), end: Math.max(...ts) };
}

/**
 * The session the track belongs to: the one it overlaps most in time, as long as the overlap
 * covers at least half of the shorter of the two. Null when none fits.
 */
export function matchSession<S extends { start: number; end: number }>(points: TrackPoint[], sessions: S[]): S | null {
  const r = timeRange(points);
  if (!r) return null;
  let best: S | null = null, bestFrac = 0;
  for (const s of sessions) {
    const ov = Math.min(r.end, s.end) - Math.max(r.start, s.start);
    if (ov <= 0) continue;
    const frac = ov / Math.max(1, Math.min(r.end - r.start, s.end - s.start));
    if (frac > bestFrac) { best = s; bestFrac = frac; }
  }
  return bestFrac >= 0.5 ? best : null;
}

/** Keeps at most `max` points, evenly spaced, always including the last; enough to draw a route. */
export function thin<T>(points: T[], max: number): T[] {
  if (points.length <= max) return points;
  const out: T[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}
