// Heart rate: the per-day summaries from the sync, and the readings of one day for its chart.

/** A day from the sync: min, max and avg while awake; sleepMin and sleepAvg of the night that ended on it. */
export interface HeartDay { date: string; min?: number; max?: number; avg?: number; low?: number; rest?: number; sleepMin?: number; sleepAvg?: number; sleepLow?: number }
export interface HrSample { t: number; bpm: number }
export interface HeartStats {
  resting: number;                                   // average resting heart rate awake, of the days that have one
  restingAsleep: number;                             // average resting heart rate asleep
  average: number;                                   // average of the daily averages (while awake)
  asleep: number;                                    // average of the nights' averages
  asleepLowest: { date: string; bpm: number } | null; // lowest reading asleep
  lowest: { date: string; bpm: number } | null;      // lowest single reading
  highest: { date: string; bpm: number } | null;     // highest single reading
  days: number;                                      // days with readings
}

/** The resting heart rate of a day while awake: the calmest 30 minutes awake, else the one an app wrote. */
export function restingOf(d: HeartDay | undefined): number {
  return d ? d.low || d.rest || 0 : 0;
}

/** The resting heart rate asleep: the calmest 30 minutes of the night that ended on the day. */
export function restingAsleepOf(d: HeartDay | undefined): number {
  return d ? d.sleepLow || 0 : 0;
}

/** Readings averaged per `minutes`, for a calm line: [{t: middle of the bin, value}], oldest first. */
export function binSamples(samples: HrSample[], minutes: number): { t: number; value: number }[] {
  const size = minutes * 60_000;
  const bins = new Map<number, { sum: number; n: number }>();
  for (const s of samples) {
    const k = Math.floor(s.t / size);
    const b = bins.get(k) ?? { sum: 0, n: 0 };
    b.sum += s.bpm;
    b.n++;
    bins.set(k, b);
  }
  return [...bins.entries()].sort((a, b) => a[0] - b[0])
    .map(([k, b]) => ({ t: k * size + size / 2, value: Math.round(b.sum / b.n) }));
}

/** Summary over a set of days. */
export function heartStats(days: HeartDay[]): HeartStats {
  const measured = days.filter((d) => d.avg);
  const rests = days.map(restingOf).filter((v) => v > 0);
  let lowest: HeartStats["lowest"] = null, highest: HeartStats["highest"] = null;
  for (const d of measured) {
    if (d.min && (!lowest || d.min < lowest.bpm)) lowest = { date: d.date, bpm: d.min };
    if (d.max && (!highest || d.max > highest.bpm)) highest = { date: d.date, bpm: d.max };
  }
  let asleepLowest: HeartStats["asleepLowest"] = null;
  for (const d of days) if (d.sleepMin && (!asleepLowest || d.sleepMin < asleepLowest.bpm)) asleepLowest = { date: d.date, bpm: d.sleepMin };
  const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  return { resting: mean(rests), restingAsleep: mean(days.map(restingAsleepOf).filter((v) => v > 0)), average: mean(measured.map((d) => d.avg as number)), asleep: mean(days.map((d) => d.sleepAvg ?? 0).filter((v) => v > 0)),
    asleepLowest, lowest, highest, days: measured.length };
}

export type HeartMetric = "rest" | "sleepRest" | "avg" | "min" | "max";

/** One value of `metric` for a set of days: resting and average as the mean, lowest as the minimum, highest as the maximum; 0 without readings. */
export function heartMetric(days: HeartDay[], metric: HeartMetric): number {
  const vals = days.map((d) => (metric === "rest" ? restingOf(d) : metric === "sleepRest" ? restingAsleepOf(d) : d[metric] ?? 0)).filter((v) => v > 0);
  if (!vals.length) return 0;
  if (metric === "min") return Math.min(...vals);
  if (metric === "max") return Math.max(...vals);
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export interface HourRange { hour: number; min: number; max: number; avg: number }

/** Per clock hour of the day that starts at `dayStart` (local midnight, ms): lowest, highest and average reading; hours without readings left out. */
export function hourlyRanges(samples: HrSample[], dayStart: number): HourRange[] {
  const hours = new Map<number, { min: number; max: number; sum: number; n: number }>();
  for (const s of samples) {
    const h = Math.floor((s.t - dayStart) / 3_600_000);
    if (h < 0 || h > 23) continue;
    const x = hours.get(h) ?? { min: Infinity, max: -Infinity, sum: 0, n: 0 };
    x.min = Math.min(x.min, s.bpm); x.max = Math.max(x.max, s.bpm); x.sum += s.bpm; x.n++;
    hours.set(h, x);
  }
  return [...hours.entries()].sort((a, b) => a[0] - b[0])
    .map(([hour, x]) => ({ hour, min: x.min, max: x.max, avg: Math.round(x.sum / x.n) }));
}

