# Better Health

A personal Android health hub: one home page with steps, nutrition, sleep and workouts, read from
Health Connect (Samsung Health, MacroFactor). It only reads, and health data never leaves the phone.
The only network use is map tiles from OpenStreetMap for run routes, and two things you turn on
yourself: weather for workouts (Open-Meteo) and routes from Strava.

## Screens

- **Home**: steps today, sleep and heart rate, latest workout, trend weight from the Weight Trend app, nutrition today, a VO2 max banner when it changes, and this week at a glance.
- **Steps**: week, month and year charts, totals, today by hour, quiet-day insight.
- **Nutrition**: calories per day against your target, macro averages (targets set in Settings).
- **Sleep**: the app's own score with a "Why 78?" breakdown (duration, deep + REM, restfulness, regularity), stages, last 7 nights.
- **Heart rate**: resting heart rate and daily range by week, month and year.
- **Activities**: weekly totals, VO2 max, all workouts by month with a color per sport, filters.
- **VO2 max**: the value and its year, and the runs it is estimated from (Samsung keeps its own out of Health Connect).
- **Records**: steps and bests per sport, most-used sport first.
- **Workout**: interactive route map, stats, km splits, heart rate zones, charts, records, optional weather.
- **Settings** and **Data check**: goals, Health Connect access, and exactly what Health Connect holds per app.

## Run routes

Samsung Health does not write routes to Health Connect. Two ways to add them, both matched to the
workout by start time:

- **Share a GPX file**: open the workout in Samsung Health, share it as GPX and pick Better Health.
- **Strava** (Settings › Strava routes): routes, elevation and heart rate for your Strava activities,
  fetched after each sync. Strava only lets an API app's owner connect to it, and its secret cannot
  ship in a public app, so you make your own API app at strava.com/settings/api (Strava asks for a
  subscription), set its callback domain to `localhost`, and enter its Client ID and Secret. Read only.

## Layout

| Folder | What |
| --- | --- |
| `core/` | Pure TypeScript logic: sleep score, splits and zones, GPX parsing, step periods, map maths |
| `test/` | Tests for `core/` (`npm test`) |
| `android/src/` | Java: WebView host, Health Connect reads (`HealthSync`), map tile proxy |
| `android/assets/` | The page: `index.html`, `style.css`, and one script per screen in `js/` |
| `scripts/` | `build-engine.mjs` (core → `engine.js`), `build-apk.mjs` (APK without Gradle) |

## Build

Needs Node, JDK 17 and an Android SDK (build-tools and platform 34 or newer).

```powershell
npm test
npm run apk
npm run install-apk
```

The first build makes a signing key in `android/keystore.jks` with its password in
`android/keystore.pass`. Both are ignored by git: keep them safe, they are needed for updates.

To preview the screens with sample data, serve `android/assets` (for example
`python -m http.server --directory android/assets`) after `npm run engine`.

All data in this repository is synthetic.
