// Running performance: race times from your fitness, training load (fitness, fatigue and form),
// and how efficiently you run. Plain functions on numbers, so they can be tested.

const DAY = 86_400_000;

// ------------------------------------------------------------------ race predictions

/**
 * Oxygen a running speed takes, in ml/kg/min, from metres a minute (Daniels and Gilbert's running
 * equation, the basis of their VDOT tables).
 */
export function vo2AtSpeed(mPerMin: number): number {
  return -4.6 + 0.182258 * mPerMin + 0.000104 * mPerMin * mPerMin;
}

/** The share of your VO2 max you can keep up for a race of this many minutes (Daniels and Gilbert). */
export function sustainableShare(minutes: number): number {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);
}

/**
 * The time, in seconds, a runner with this VO2 max (as a VDOT) can race `metres` in: the time where
 * the oxygen the race pace takes equals the share of VO2 max that can be kept up that long.
 */
export function raceSeconds(vdot: number, metres: number): number {
  if (!(vdot > 0) || !(metres > 0)) return NaN;
  let lo = metres / 1000 * 1.5, hi = metres / 1000 * 15; // between 1:30 and 15:00 a km, in minutes
  for (let i = 0; i < 60; i++) {
    const t = (lo + hi) / 2;
    if (vo2AtSpeed(metres / t) > vdot * sustainableShare(t)) lo = t; else hi = t;
  }
  return ((lo + hi) / 2) * 60;
}

/**
 * The race fitness (VDOT) a run shows: the oxygen its pace takes, divided by the share of VO2 max that
 * can be kept up that long. For an all-out run it is your race fitness; an easier run shows less.
 */
export function vdotOf(metres: number, seconds: number): number {
  if (!(metres > 0) || !(seconds > 0)) return NaN;
  const min = seconds / 60;
  return vo2AtSpeed(metres / min) / sustainableShare(min);
}

/**
 * Your race fitness from runs: the best one, unless it stands far above the next best (10% or more,
 * likely a GPS glitch or a mislabelled ride), then the next. NaN without runs.
 */
export function bestVdot(vdots: number[]): number {
  const s = vdots.filter(Number.isFinite).sort((a, b) => b - a);
  if (!s.length) return NaN;
  return s.length > 1 && s[0] > s[1] * 1.1 ? s[1] : s[0];
}

// ------------------------------------------------------------------ training load

/**
 * The load of one workout (Banister's TRIMP): minutes × the share of your heart rate reserve used,
 * weighted so that hard minutes count much more than easy ones.
 */
export function trimp(minutes: number, avgHr: number, restHr: number, maxHr: number): number {
  if (!(minutes > 0) || !(avgHr > 0) || !(maxHr > restHr)) return 0;
  const r = Math.min(1, Math.max(0, (avgHr - restHr) / (maxHr - restHr)));
  return minutes * r * 0.64 * Math.exp(1.92 * r);
}

export interface LoadDay { date: string; load: number; fitness: number; fatigue: number; form: number }

/**
 * Fitness (the load of the last ~6 weeks), fatigue (of the last ~week) and form (fitness − fatigue,
 * as it was going into the day) per day, from each day's load; days without a workout count as 0.
 */
export function loadSeries(days: { date: string; load: number }[], fitnessDays = 42, fatigueDays = 7): LoadDay[] {
  let fit = 0, fat = 0;
  return days.map(({ date, load }) => {
    const form = fit - fat;
    fit += (load - fit) / fitnessDays;
    fat += (load - fat) / fatigueDays;
    return { date, load, fitness: fit, fatigue: fat, form };
  });
}

export type FormState = "fresh" | "balanced" | "building" | "tired" | "unknown";

/** Form as a word: compared with your fitness, so it means the same for light and heavy trainers. */
export function formState(fitness: number, form: number): FormState {
  if (fitness < 5) return "unknown";
  const r = form / fitness;
  if (r > 0.05) return "fresh";
  if (r >= -0.1) return "balanced";
  if (r >= -0.3) return "building";
  return "tired";
}

// ------------------------------------------------------------------ efficiency

/** How far you run per heartbeat, in metres: speed divided by heart rate (Friel's efficiency factor). */
export function efficiency(metres: number, seconds: number, avgHr: number): number {
  if (!(metres > 0) || !(seconds > 0) || !(avgHr > 0)) return NaN;
  return (metres / (seconds / 60)) / avgHr;
}

/** The pace, in seconds a km, that an efficiency gives at a heart rate. */
export function paceAtHr(eff: number, hr: number): number {
  return eff > 0 && hr > 0 ? 1000 / (eff * hr) * 60 : NaN;
}

/** The middle value (the mean of the middle two for an even count); NaN for none. */
export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The median of the values whose time falls in [from, to), or NaN with fewer than `least`. */
export function medianIn(points: { t: number; v: number }[], from: number, to: number, least = 3): number {
  const vs = points.filter((p) => p.t >= from && p.t < to).map((p) => p.v);
  return vs.length >= least ? median(vs) : NaN;
}

/** A smooth line: per point, the median of the points in the `days` before it (at least `least` of them). */
export function rollingMedian(points: { t: number; v: number }[], days = 28, least = 3): { t: number; v: number }[] {
  return points
    .map((p) => ({ t: p.t, v: medianIn(points, p.t - days * DAY, p.t + 1, least) }))
    .filter((p) => Number.isFinite(p.v));
}
