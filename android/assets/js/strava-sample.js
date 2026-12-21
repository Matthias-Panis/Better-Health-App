// A stand-in for Strava in the browser preview (there is no app to log in with there): a login that
// succeeds at once, your recent sample runs as Strava activities, and a loop round Brussels as their
// tracks. Only used when not in the app (Bridge.stravaHttp).
"use strict";

const StravaSample = {
  redirect() { setTimeout(() => window.onStravaRedirect({ code: "preview", scope: "read,activity:read_all", error: null }), 300); },

  answer(method, url) {
    const ok = (body) => ({ status: 200, body: JSON.stringify(body) });
    if (url.includes("/oauth/token")) return ok({ access_token: "preview", refresh_token: "preview", expires_at: Math.floor(Date.now() / 1000) + 21600, athlete: { firstname: "Preview", lastname: "Runner" } });
    if (url.includes("/oauth/deauthorize")) return ok({});
    if (url.includes("/streams")) return ok(StravaSample.streams(Number(url.match(/activities\/(\d+)/)[1])));
    if (url.includes("/athlete/activities")) return ok(url.includes("page=1") ? StravaSample.activities() : []);
    return { status: 404, body: "" };
  },

  /** The sample runs of the last 60 days as Strava activities (ids are their start times in seconds). */
  activities() {
    const from = Date.now() - 60 * DAY_MS;
    return sessions().filter((s) => s.type === 33 && s.start >= from).map((s) => ({
      id: Math.floor(s.start / 1000) + 90, start_date: new Date(s.start + 90000).toISOString(), elapsed_time: Math.round((s.end - s.start) / 1000),
      sport_type: "Run", name: "Evening Run", map: { summary_polyline: "sample" },
    }));
  },

  /** A loop of about 6 km round the centre of Brussels, one point every 5 seconds. */
  streams(id) {
    const a = StravaSample.activities().find((x) => x.id === id), n = Math.floor(a.elapsed_time / 5);
    const latlng = [], time = [], altitude = [], heartrate = [];
    for (let i = 0; i <= n; i++) {
      const k = (i / n) * 2 * Math.PI, r = 0.009 * (1 + 0.25 * Math.sin(3 * k));
      latlng.push([50.8467 + r * Math.sin(k), 4.3525 + 1.55 * r * Math.cos(k)]);
      time.push(i * 5); altitude.push(Math.round(40 + 18 * Math.sin(k))); heartrate.push(Math.round(140 + 12 * Math.sin(k * 2) + i / n * 10));
    }
    return { latlng: { data: latlng }, time: { data: time }, altitude: { data: altitude }, heartrate: { data: heartrate } };
  },
};
