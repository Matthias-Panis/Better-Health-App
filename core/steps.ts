// Daily totals (steps, and anything else counted per day): periods, averages and simple insights.
// Days are local dates "YYYY-MM-DD".

export interface DayValue { date: string; value: number }

export interface PeriodStats {
  days: DayValue[];      // every day of the period, missing days as 0
  total: number;
  average: number;       // over days that have passed (today counts)
  goalDays: number;
  best: DayValue | null;
}


/** "2026-12-20" -> local midnight in ms. */
export function dateToMs(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** Local midnight in ms -> "2026-12-20". */
export function msToDate(ms: number): string {
  const d = new Date(ms);
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** `n` dates ending with `last`, oldest first (DST-safe: steps by calendar day). */
export function dateRange(last: string, n: number): string[] {
  const [y, m, d] = last.split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(msToDate(new Date(y, m - 1, d - i).getTime()));
  return out;
}

/** Monday of the week that contains `date`. */
export function weekStart(date: string): string {
  const ms = dateToMs(date);
  const dow = (new Date(ms).getDay() + 6) % 7; // Monday = 0
  const [y, m, d] = date.split("-").map(Number);
  return msToDate(new Date(y, m - 1, d - dow).getTime());
}

export function periodStats(values: DayValue[], dates: string[], goal: number, today: string): PeriodStats {
  const byDate = new Map(values.map((v) => [v.date, v.value]));
  const days = dates.map((date) => ({ date, value: byDate.get(date) ?? 0 }));
  const past = days.filter((d) => d.date <= today);
  const total = past.reduce((a, d) => a + d.value, 0);
  let best: DayValue | null = null;
  for (const d of past) if (!best || d.value > best.value) best = d;
  return {
    days, total,
    average: past.length ? total / past.length : 0,
    goalDays: past.filter((d) => d.value >= goal).length,
    best: best && best.value > 0 ? best : null,
  };
}

/** Change of `cur` against `prev` as a fraction (0.06 = +6%), or null without a base. */
export function change(cur: number, prev: number): number | null {
  return prev > 0 ? cur / prev - 1 : null;
}

export interface WeekdayInsight { weekday: number; average: number; others: number; weeks: number }

/**
 * A weekday that is clearly quieter than the rest: over the last `weeks` full weeks before today,
 * the weekday whose average is at least 20% under the average of the other days. Null when none.
 * weekday: 0 = Monday.
 */
export function quietWeekday(values: DayValue[], today: string, weeks = 4): WeekdayInsight | null {
  const dates = dateRange(today, weeks * 7 + 1).slice(0, -1); // up to yesterday
  const byDate = new Map(values.map((v) => [v.date, v.value]));
  const sums = [0, 0, 0, 0, 0, 0, 0], counts = [0, 0, 0, 0, 0, 0, 0];
  for (const date of dates) {
    const v = byDate.get(date);
    if (v == null || v === 0) continue;
    const wd = (new Date(dateToMs(date)).getDay() + 6) % 7;
    sums[wd] += v;
    counts[wd]++;
  }
  let best: WeekdayInsight | null = null;
  for (let wd = 0; wd < 7; wd++) {
    if (counts[wd] < Math.min(3, weeks)) continue;
    const avg = sums[wd] / counts[wd];
    let os = 0, oc = 0;
    for (let k = 0; k < 7; k++) if (k !== wd) { os += sums[k]; oc += counts[k]; }
    if (!oc) continue;
    const others = os / oc;
    if (avg < others * 0.8 && (!best || avg / others < best.average / best.others)) {
      best = { weekday: wd, average: avg, others, weeks: counts[wd] };
    }
  }
  return best;
}

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
