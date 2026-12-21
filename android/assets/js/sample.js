// Synthetic sample data, used when the page runs outside the app (in a browser) so every screen
// can be previewed. Made-up numbers only. Same shape as what the app's Health Connect sync sends.
"use strict";

window.Sample = (function () {
  let seed = 20261220;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 0.8;
  const MIN = 60000, DAY = 86400000;
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function night(wake) {
    // bedtime around 23:20, 6.5-8 h of sleep, cycles of light -> deep -> light -> REM
    const bed = new Date(wake); bed.setDate(bed.getDate() - 1); bed.setHours(23, 20 + Math.round(gauss() * 35), 0, 0);
    const total = Math.round(440 + gauss() * 35);
    const stages = [];
    let t = bed.getTime(), left = total, cyc = 0;
    const add = (type, m) => { m = Math.max(2, Math.min(left, Math.round(m))); if (m <= 0) return; stages.push({ start: t, end: t + m * MIN, type }); t += m * MIN; left -= m; };
    add(1, 6 + rnd() * 8);
    while (left > 0) {
      add(4, 25 + rnd() * 20);
      add(5, Math.max(4, (cyc < 2 ? 45 : 18) + gauss() * 8));
      add(4, 15 + rnd() * 15);
      add(6, (cyc < 2 ? 15 : 30) + gauss() * 6);
      if (rnd() < 0.35) add(1, 2 + rnd() * 6);
      cyc++;
    }
    return { id: "sleep-" + ymd(wake), start: bed.getTime(), end: t, origin: "com.sec.android.app.shealth", stages };
  }

  function data() {
    seed = 20261220;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const steps = [], nutrition = [], sleep = [], exercise = [], vo2 = [];
    let fitness = 45.5;
    for (let i = 400; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const dow = d.getDay();
      let s = 9000 + gauss() * 2300 - (dow === 5 ? 2600 : 0) + (dow === 6 ? 1200 : 0);
      if (i === 0) s *= Math.min(1, (now.getHours() * 60 + now.getMinutes()) / (21 * 60));
      steps.push({ date: ymd(d), value: Math.max(800, Math.round(s)) });
      if (i <= 150 && (i > 0 || now.getHours() >= 9)) {
        let kcal = 2200 + gauss() * 280;
        if (i === 0) kcal *= Math.min(1, now.getHours() / 21);
        const protein = kcal * (0.27 + gauss() * 0.02) / 4, fat = kcal * 0.28 / 9, carbs = (kcal - protein * 4 - fat * 9) / 4;
        nutrition.push({ date: ymd(d), kcal, protein, carbs, fat, fiber: 25 + gauss() * 6, origins: ["com.sbs.diet"] });
      }
      if (i <= 180) sleep.push(night(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 7)));
      // a run every 2-3 days, strength on Mondays and Thursdays, a long walk some Sundays
      if (i > 0 && (i % 3 === 1 || (i % 7 === 2 && rnd() < 0.5))) {
        const km = Math.max(4, 6.5 + gauss() * 1.8 + (dow === 6 ? 4 : 0));
        const pace = 330 - (45.5 - 45) * 4 - (fitness - 45) * 6 + gauss() * 10;
        const start = new Date(d); start.setHours(18, 15 + Math.round(rnd() * 40), 0, 0);
        const dur = km * pace * 1000;
        exercise.push({ id: "run-" + ymd(d), type: 33, title: null, start: start.getTime(), end: start.getTime() + dur,
          origin: "com.sec.android.app.shealth", distance: km * 1000, kcal: km * 68, avgHr: Math.round(150 + gauss() * 5), maxHr: Math.round(172 + gauss() * 4) });
        fitness += 0.02;
      }
      if (i > 0 && (dow === 1 || dow === 4) && i % 3 !== 1) {
        const start = new Date(d); start.setHours(12, 10, 0, 0);
        exercise.push({ id: "str-" + ymd(d), type: 45, title: null, start: start.getTime(), end: start.getTime() + 55 * MIN,
          origin: "com.sec.android.app.shealth", kcal: 310, avgHr: 118, maxHr: 151 });
      }
      if (i > 0 && dow === 0 && rnd() < 0.5) {
        const start = new Date(d); start.setHours(10, 30, 0, 0);
        exercise.push({ id: "walk-" + ymd(d), type: 53, title: null, start: start.getTime(), end: start.getTime() + 75 * MIN,
          origin: "com.sec.android.app.shealth", distance: 6200, kcal: 290, avgHr: 102, maxHr: 121 });
      }
      if (i % 9 === 0 && i <= 300) vo2.push({ t: d.getTime() + 20 * 3600000, value: Math.round(fitness * 10) / 10 });
    }
    const hourly = [];
    for (let k = 34; k >= 0; k--) {
      const last = k === 0 ? now.getHours() : 23;
      for (let h = 0; h <= last; h++) {
        const base = h < 7 ? 0 : h === 12 ? 1900 : h === 8 || h === 17 ? 1100 : h > 21 ? 60 : 420;
        hourly.push({ t: new Date(today.getFullYear(), today.getMonth(), today.getDate() - k, h).getTime(), value: Math.max(0, Math.round(base * (0.6 + rnd() * 0.8))) });
      }
    }
    return { since: today.getTime() - 400 * DAY, steps, hourly, nutrition, sleep, exercise, vo2, heart: heart(today), errors: [] };
  }

  /** Daily heart rate (made-up, without the shared random numbers so the rest stays the same). */
  function heart(today) {
    const out = [];
    for (let i = 400; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const low = Math.round(55 + 3 * Math.sin(i / 9) + (i % 7 === 5 ? 2 : 0));
      out.push({ date: ymd(d), min: low + 2, max: 115 + ((i * 37) % 50), avg: 70 + ((i * 13) % 9), low: low + 6, sleepMin: low - 6, sleepAvg: low - 1, sleepLow: low - 3 });
    }
    return out;
  }

  /** Speed and heart rate samples every 5 s for a run, like the app reads from Health Connect. */
  /** A run climbs from 128 to about 163; a night dips in the middle; a day follows the clock. */
  function sampleBpm(s, t, f, k) {
    if (s.distance) return Math.min(190, 128 + f * 35 + Math.sin(k / 9) * 3 + gauss() * 2);
    if (String(s.id).startsWith("sleep:")) return 56 - Math.sin(f * Math.PI) * 8 + Math.sin(k / 40) * 3 + gauss() * 2.5;
    const h = new Date(t).getHours();
    return h < 7 ? 52 + gauss() * 3 : 68 + Math.sin(h / 2) * 8 + Math.max(0, gauss()) * 12 + (h === 18 ? 60 : 0);
  }

  function detail(s) {
    const speed = [], hr = [];
    const avg = (s.distance || 0) / ((s.end - s.start) / 1000);
    for (let t = s.start, k = 0; t <= s.end; t += 5000, k++) {
      const f = (t - s.start) / (s.end - s.start);
      speed.push([t, Math.max(0.5, avg * (0.96 + f * 0.08) + gauss() * 0.12)]);
      hr.push([t, Math.round(sampleBpm(s, t, f, k))]);
    }
    const steps = [], cadence = [], elev = [];
    if (s.distance) for (let t = s.start; t < s.end; t += 60000) {
      const spm = 158 + Math.sin((t - s.start) / 400000) * 4 + gauss() * 2;
      cadence.push([t + 30000, spm]);
      steps.push([t, t + 60000, Math.round(spm), "com.sec.android.app.shealth"], [t, t + 60000, Math.round(spm * 0.9), "phone"]);
      if (gauss() > 1) elev.push([t, t + 60000, 1 + Math.random() * 2]);
    }
    const kcal = s.kcal ? [[s.start, s.end, s.kcal]] : [];
    return { id: s.id, speed, hr, dist: [], steps, cadence, elev, kcal, errors: [] };
  }

  /** A GPX loop for a run, in a park-sized area, timed to match the session. */
  function gpx(s) {
    const n = 600, lat0 = 50.8466, lon0 = 4.3528;
    const unit = [];
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2, r = 1 + 0.25 * Math.sin(a * 3);
      unit.push([r * Math.sin(a) * 0.75, r * Math.cos(a) * 1.3, a]);
    }
    // scale the loop so its length matches the workout's distance
    let len = 0;
    for (let k = 1; k <= n; k++) len += haversine(lat0 + unit[k - 1][0] * 0.01, lon0 + unit[k - 1][1] * 0.01, lat0 + unit[k][0] * 0.01, lon0 + unit[k][1] * 0.01);
    const f = 0.01 * (s.distance || 5000) / len;
    const pts = unit.map(([y, x, a], k) => {
      const t = new Date(s.start + (s.end - s.start) * (k / n)).toISOString();
      return `<trkpt lat="${(lat0 + y * f).toFixed(6)}" lon="${(lon0 + x * f).toFixed(6)}"><ele>${(30 + 12 * Math.sin(a * 2)).toFixed(1)}</ele><time>${t}</time></trkpt>`;
    });
    return `<?xml version="1.0"?><gpx><trk><name>Sample run</name><trkseg>${pts.join("")}</trkseg></trk></gpx>`;
  }

  return { data, detail, gpx };
})();
