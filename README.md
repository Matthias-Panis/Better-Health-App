# Better Health

A personal Android health hub: one home page with steps, nutrition, sleep and workouts, read from
Health Connect (Samsung Health, MacroFactor). It only reads, and health data never leaves the phone.
The only network use is map tiles from OpenStreetMap for run routes.

## Screens

- **Home**: steps today, nutrition today, last night's sleep score, latest workout, a VO2 max banner when it changes.
- **Steps**: week, month and year charts, totals, today by hour, quiet-day insight.
- **Nutrition**: calories per day against your target, macro averages (targets set in Settings).
- **Sleep**: the app's own score with a "Why 78?" breakdown (duration, deep + REM, restfulness, regularity), stages, last 7 nights.
- **Activities**: weekly run distance, VO2 max trend, all workouts by month.
- **Workout**: route map, stats, km splits, heart rate zones, fastest 1 km and 5 km.
- **Settings** and **Data check**: goals, Health Connect access, and exactly what Health Connect holds per app.

## Run routes

Samsung Health does not write routes to Health Connect. Open the workout in Samsung Health, share it
as GPX and pick Better Health; the route is matched to the workout by time.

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
