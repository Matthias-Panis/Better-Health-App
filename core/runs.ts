// Runs and other activities: distance along a track, km splits, heart rate zones, best efforts.
// Times are epoch milliseconds, distances metres, speeds m/s.

export interface TrackPoint { t: number; lat?: number; lon?: number; ele?: number; hr?: number; d?: number }
export interface DistPoint { t: number; d: number }
export interface HrSample { t: number; bpm: number }
export interface SpeedSample { t: number; v: number }

export interface Split {
  index: number;        // 1-based
  distanceM: number;    // 1000, or less for the last, partial split
  durationS: number;
  paceSPerKm: number;
  avgHr: number | null;
  partial: boolean;
}

const R_EARTH = 6_371_008.8;
const rad = (x: number): number => (x * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Cumulative distance along GPS points (points without a position or time are skipped). */
export function withDistance(points: TrackPoint[]): DistPoint[] {
  const out: DistPoint[] = [];
  let d = 0;
  let prev: TrackPoint | null = null;
  for (const p of points) {
    if (p.lat == null || p.lon == null || !Number.isFinite(p.t)) continue;
    if (prev) d += haversine(prev.lat!, prev.lon!, p.lat, p.lon);
    out.push({ t: p.t, d });
    prev = p;
  }
  return out;
}

/**
 * Cumulative distance from speed samples (trapezoid rule). A gap of more than 15 s between
 * samples counts as a pause: no distance is added over it.
 */
export function distanceFromSpeed(samples: SpeedSample[]): DistPoint[] {
  const s = [...samples].sort((a, b) => a.t - b.t);
  const out: DistPoint[] = [];
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (i > 0) {
      const dt = (s[i].t - s[i - 1].t) / 1000;
      if (dt > 0 && dt <= 15) d += ((s[i].v + s[i - 1].v) / 2) * dt;
    }
    out.push({ t: s[i].t, d });
  }
  return out;
}

/** The time at which the track reaches distance `target`, interpolated; null past the end. */
function timeAt(track: DistPoint[], target: number, from = 0): { t: number; i: number } | null {
  for (let i = Math.max(1, from); i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    if (b.d >= target) {
      const f = b.d === a.d ? 0 : (target - a.d) / (b.d - a.d);
      return { t: a.t + f * (b.t - a.t), i };
    }
  }
  return null;
}

/** Average heart rate over [t0, t1), weighting each sample by the time until the next (at most 30 s). */
export function avgHr(hr: HrSample[], t0: number, t1: number): number | null {
  let sum = 0, w = 0;
  for (let i = 0; i < hr.length; i++) {
    const s = hr[i];
    if (s.t < t0 || s.t >= t1) continue;
    const next = i + 1 < hr.length ? hr[i + 1].t : s.t + 1000;
    const dt = Math.max(1000, Math.min(30_000, next - s.t, t1 - s.t));
    sum += s.bpm * dt;
    w += dt;
  }
  return w > 0 ? sum / w : null;
}

/** Splits per `unit` metres (default 1 km), plus a last partial split of at least 50 m. */
export function splits(track: DistPoint[], hr: HrSample[] = [], unit = 1000): Split[] {
  if (track.length < 2) return [];
  const sortedHr = [...hr].sort((a, b) => a.t - b.t);
  const total = track[track.length - 1].d;
  const out: Split[] = [];
  let startT = track[0].t, startD = track[0].d, idx = 0;
  for (let k = 1; startD + unit <= total + 1e-9; k++) {
    const hit = timeAt(track, startD + unit, idx);
    if (!hit) break;
    const durationS = (hit.t - startT) / 1000;
    out.push({ index: k, distanceM: unit, durationS, paceSPerKm: (durationS / unit) * 1000, avgHr: avgHr(sortedHr, startT, hit.t), partial: false });
    startT = hit.t; startD += unit; idx = hit.i;
  }
  const rest = total - startD;
  if (rest >= 50) {
    const endT = track[track.length - 1].t;
    const durationS = (endT - startT) / 1000;
    out.push({ index: out.length + 1, distanceM: rest, durationS, paceSPerKm: (durationS / rest) * 1000, avgHr: avgHr(sortedHr, startT, endT), partial: true });
  }
  return out;
}

/** Fastest time in seconds to cover `distM` anywhere in the track; null when the track is shorter. */
export function bestEffort(track: DistPoint[], distM: number): number | null {
  if (!track.length || track[track.length - 1].d - track[0].d < distM) return null;
  let best = Infinity;
  let j = 1;
  for (let i = 0; i < track.length; i++) {
    const target = track[i].d + distM;
    if (j <= i) j = i + 1;
    while (j < track.length && track[j].d < target) j++;
    if (j >= track.length) break;
    const a = track[j - 1], b = track[j];
    const f = b.d === a.d ? 0 : (target - a.d) / (b.d - a.d);
    const t = a.t + f * (b.t - a.t);
    best = Math.min(best, (t - track[i].t) / 1000);
  }
  return Number.isFinite(best) ? best : null;
}

/** Share of time in five zones by % of max heart rate: <60, 60-70, 70-80, 80-90, 90+. */
export function hrZones(hr: HrSample[], maxHr: number): number[] {
  const z = [0, 0, 0, 0, 0];
  const s = [...hr].sort((a, b) => a.t - b.t);
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const dt = i + 1 < s.length ? Math.min(30_000, s[i + 1].t - s[i].t) : 1000;
    if (dt <= 0) continue;
    const p = s[i].bpm / maxHr;
    const k = p < 0.6 ? 0 : p < 0.7 ? 1 : p < 0.8 ? 2 : p < 0.9 ? 3 : 4;
    z[k] += dt;
    total += dt;
  }
  return total ? z.map((x) => x / total) : z;
}

/** Climb in metres, ignoring wiggles under `threshold` metres (GPS elevation is noisy). */
export function elevationGain(points: TrackPoint[], threshold = 3): number {
  let gain = 0;
  let ref: number | null = null;
  for (const p of points) {
    if (p.ele == null) continue;
    if (ref == null) { ref = p.ele; continue; }
    if (p.ele - ref >= threshold) { gain += p.ele - ref; ref = p.ele; }
    else if (ref - p.ele >= threshold) ref = p.ele;
  }
  return gain;
}

/** 321 -> "5:21". */
export function fmtPace(sPerKm: number): string {
  if (!Number.isFinite(sPerKm) || sPerKm <= 0) return "–";
  const s = Math.round(sPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** 2702 -> "45:02", 3753 -> "1:02:33". */
export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number): string => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(r)}` : `${m}:${p(r)}`;
}

/** Health Connect exercise types the app names; anything else is "Workout". */
export const EXERCISE_NAMES: Record<number, string> = {
  33: "Run", 34: "Treadmill run", 53: "Walk", 21: "Hike", 4: "Ride", 5: "Indoor ride",
  45: "Strength", 55: "Weightlifting", 49: "Pool swim", 48: "Open water swim", 57: "Yoga",
  60: "Elliptical", 61: "Rowing machine", 31: "Rowing", 20: "HIIT", 8: "Calisthenics",
  51: "Tennis", 50: "Table tennis", 1: "Badminton", 58: "Workout",
};

export function exerciseName(type: number): string { return EXERCISE_NAMES[type] ?? "Workout"; }

/** Types where distance and pace mean something. */
export function isDistanceSport(type: number): boolean {
  return [33, 34, 53, 21, 4, 48, 49].includes(type);
}
