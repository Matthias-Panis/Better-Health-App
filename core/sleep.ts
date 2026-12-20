// Sleep: stats for one night and a transparent sleep score, out of 100, built from six parts
// along the lines of Samsung Health's factors (duration, deep sleep, REM, cycles, awake time,
// regularity). Each part says how many points it earned and why, so the app can explain the number.
// Times are epoch milliseconds; durations are minutes.

export type Stage = "awake" | "light" | "deep" | "rem" | "sleeping" | "out" | "unknown";

export interface StageSegment { start: number; end: number; stage: Stage }

export interface SleepSession {
  id?: string;
  start: number;
  end: number;
  stages: StageSegment[];
}

export interface SleepStats {
  inBedMin: number;
  asleepMin: number;
  awakeMin: number;      // awake after first falling asleep (WASO)
  awakenings: number;    // awake segments of 2 minutes or more after falling asleep
  deepMin: number;
  lightMin: number;
  remMin: number;
  cycles: number;        // sleep cycles, counted as REM periods (REM less than 15 minutes apart is one period)
  hasStages: boolean;    // deep/light/REM known (a watch was worn)
  efficiency: number;    // asleep / in bed, 0..1
}

export interface ScorePart {
  key: "duration" | "deep" | "rem" | "cycles" | "restfulness" | "regularity";
  label: string;
  points: number;
  max: number;
  /** Numbers behind the part, for the explanation. */
  detail: Record<string, number>;
}

export interface SleepScore {
  score: number;         // 0..100
  parts: ScorePart[];    // only the parts that could be computed
  stats: SleepStats;
}

export interface ScoreOptions {
  targetMin?: number;    // sleep you need, default 7 h 30 m
  /** Earlier nights (any order), used for regularity. Needs at least 3. */
  history?: SleepSession[];
}

const MIN = 60_000;
const DAY_MIN = 1440;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** Minutes of overlap between [a0, a1) and [b0, b1). */
function overlapMin(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / MIN;
}

export function sleepStats(s: SleepSession): SleepStats {
  const inBedMin = (s.end - s.start) / MIN;
  const segs = [...s.stages].sort((a, b) => a.start - b.start);
  let deep = 0, light = 0, rem = 0, sleeping = 0, awake = 0, awakenings = 0;
  const firstSleep = segs.find((g) => isAsleep(g.stage));
  for (const g of segs) {
    const m = overlapMin(g.start, g.end, s.start, s.end);
    if (g.stage === "deep") deep += m;
    else if (g.stage === "light") light += m;
    else if (g.stage === "rem") rem += m;
    else if (g.stage === "sleeping") sleeping += m;
    else if ((g.stage === "awake" || g.stage === "out") && firstSleep && g.start >= firstSleep.start) {
      awake += m;
      if (m >= 2) awakenings++;
    }
  }
  const hasStages = deep + light + rem > 0;
  const cycles = remPeriods(segs);
  let asleepMin = deep + light + rem + sleeping;
  // No stages at all: treat the whole session as asleep.
  if (segs.length === 0) asleepMin = inBedMin;
  return {
    inBedMin, asleepMin, awakeMin: awake, awakenings,
    deepMin: deep, lightMin: light, remMin: rem, cycles, hasStages,
    efficiency: inBedMin > 0 ? clamp01(asleepMin / inBedMin) : 0,
  };
}

/** REM periods: REM segments with less than 15 minutes between them count as one period. */
function remPeriods(segs: StageSegment[]): number {
  let n = 0, lastEnd = -Infinity;
  for (const g of segs) {
    if (g.stage !== "rem") continue;
    if (g.start - lastEnd >= 15 * MIN) n++;
    lastEnd = g.end;
  }
  return n;
}

function isAsleep(st: Stage): boolean {
  return st === "light" || st === "deep" || st === "rem" || st === "sleeping";
}

/** Minutes after local midnight, shifted so evening times are negative (21:00 -> -180). */
export function clockMin(t: number): number {
  const d = new Date(t);
  const m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  return m >= 12 * 60 ? m - DAY_MIN : m;
}

/** Duration: full marks at the target, nothing at 4 hours or less. */
function durationPart(st: SleepStats, target: number): ScorePart {
  const floor = 240;
  const points = 30 * clamp01((st.asleepMin - floor) / Math.max(1, target - floor));
  return { key: "duration", label: "Duration", points, max: 30, detail: { asleepMin: st.asleepMin, targetMin: target } };
}

const share = (min: number, st: SleepStats): number => (st.asleepMin > 0 ? min / st.asleepMin : 0);

/** Deep sleep (physical recovery): full marks from 18% of sleep (healthy adults: about 15-25%). */
function deepPart(st: SleepStats): ScorePart {
  const sh = share(st.deepMin, st);
  return { key: "deep", label: "Deep sleep", points: 15 * clamp01(sh / 0.18), max: 15, detail: { deepMin: st.deepMin, share: sh } };
}

/** REM sleep (mental recovery): full marks from 22% of sleep (healthy adults: about 20-25%). */
function remPart(st: SleepStats): ScorePart {
  const sh = share(st.remMin, st);
  return { key: "rem", label: "REM sleep", points: 15 * clamp01(sh / 0.22), max: 15, detail: { remMin: st.remMin, share: sh } };
}

/** Sleep cycles: full marks from 4 (a full night has 4 to 6), nothing for 1 or none. */
function cyclesPart(st: SleepStats): ScorePart {
  return { key: "cycles", label: "Sleep cycles", points: 10 * clamp01((st.cycles - 1) / 3), max: 10, detail: { cycles: st.cycles } };
}

/** Restfulness: awake time after falling asleep. Up to 30 minutes is normal with a watch, 90 minutes or more scores 0. */
function restPart(st: SleepStats): ScorePart {
  return {
    key: "restfulness", label: "Restfulness", points: 15 * clamp01(1 - (st.awakeMin - 30) / 60), max: 15,
    detail: { awakeMin: st.awakeMin, awakenings: st.awakenings },
  };
}

/** Regularity: bedtime and wake time against the average of up to 14 earlier nights. 30 min off is free, 2 h 30 m scores 0. */
function regularityPart(s: SleepSession, history: SleepSession[]): ScorePart | null {
  const prior = history.filter((h) => h.end <= s.start).sort((a, b) => b.end - a.end).slice(0, 14);
  if (prior.length < 3) return null;
  const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const bedAvg = avg(prior.map((h) => clockMin(h.start)));
  const wakeAvg = avg(prior.map((h) => clockMin(h.end)));
  const bedOff = clockMin(s.start) - bedAvg;   // positive: later than usual
  const wakeOff = clockMin(s.end) - wakeAvg;
  const off = (Math.abs(bedOff) + Math.abs(wakeOff)) / 2;
  return {
    key: "regularity", label: "Regularity", points: 15 * clamp01(1 - (off - 30) / 120), max: 15,
    detail: { bedOffMin: bedOff, wakeOffMin: wakeOff, nights: prior.length },
  };
}

/**
 * The score: points earned over points possible, times 100. Parts that cannot be computed
 * (no stages without a watch, too few earlier nights for regularity) are left out, so the
 * score is not punished for missing data. Points: duration 30, deep 15, REM 15, cycles 10,
 * restfulness 15, regularity 15.
 */
export function sleepScore(s: SleepSession, opts: ScoreOptions = {}): SleepScore {
  const stats = sleepStats(s);
  const parts: ScorePart[] = [durationPart(stats, opts.targetMin ?? 450)];
  if (stats.hasStages) parts.push(deepPart(stats), remPart(stats), cyclesPart(stats));
  parts.push(restPart(stats));
  const reg = regularityPart(s, opts.history ?? []);
  if (reg) parts.push(reg);
  const got = parts.reduce((a, p) => a + p.points, 0);
  const max = parts.reduce((a, p) => a + p.max, 0);
  return { score: Math.round((got / max) * 100), parts, stats };
}

/** The part that cost the most points, as a share of its maximum; null when all are near full. */
export function weakestPart(sc: SleepScore): ScorePart | null {
  let worst: ScorePart | null = null;
  for (const p of sc.parts) {
    if (p.points / p.max > 0.9) continue;
    if (!worst || p.max - p.points > worst.max - worst.points) worst = p;
  }
  return worst;
}

/** Local calendar date "YYYY-MM-DD" of a time. */
export function localDate(t: number): string {
  const d = new Date(t);
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Joins sleep sessions less than `maxGapMin` apart into one night (Samsung Health sometimes
 * writes a night as two sessions, for example after getting up or taking the watch off).
 * The gap itself is not counted as sleep or as awake time.
 */
export function joinSplitNights(sessions: SleepSession[], maxGapMin = 120): SleepSession[] {
  const sorted = [...sessions].sort((a, b) => a.start - b.start);
  const out: SleepSession[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.start - last.end < maxGapMin * MIN && s.start >= last.start) {
      out[out.length - 1] = { id: last.id, start: last.start, end: Math.max(last.end, s.end), stages: [...last.stages, ...s.stages] };
    } else out.push(s);
  }
  return out;
}

/**
 * The main sleep of each night, keyed by the date you woke up: the longest session that ends
 * on that date. Naps (under 3 hours, ending after 14:00) are left out.
 */
export function nightsByWakeDate(sessions: SleepSession[]): Map<string, SleepSession> {
  const out = new Map<string, SleepSession>();
  for (const s of joinSplitNights(sessions)) {
    const len = s.end - s.start;
    const endHour = new Date(s.end).getHours();
    if (len < 3 * 60 * MIN && endHour >= 14) continue;
    const key = localDate(s.end);
    const cur = out.get(key);
    if (!cur || len > cur.end - cur.start) out.set(key, s);
  }
  return out;
}
