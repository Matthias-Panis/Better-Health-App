// Weather during an outdoor workout, from Open-Meteo (free, no account), only when you allow it.
// What leaves the phone: the start of the route rounded to about 1 km, and the date. Nothing else.
// Each workout's weather is fetched once and kept with the app's data.
"use strict";

const WEATHER_TEXT = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
  80: "Rain showers", 81: "Rain showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers",
  95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail",
};

const WeatherLoading = {};

/** Weather for a workout: only outdoors, with a route to know where. */
function weatherCard(s, route) {
  if (!route || !isDistanceSport(s.type)) return "";
  const allowed = Store.settings.weather;
  if (allowed === false) return "";
  if (allowed == null) {
    return `<div class="card weatherask"><h2>Weather for your runs?</h2>
      <p class="small mute" style="margin:4px 0 12px">To show temperature, wind and rain during outdoor workouts, the app asks Open-Meteo for the weather. It sends only roughly where the route starts (to about 1 km) and the date, nothing about you or the workout. You can change this in Settings.</p>
      <div class="row"><button class="sec" data-weather="yes">Allow</button><button class="sec" data-weather="no">No thanks</button></div></div>`;
  }
  const w = (Store.data.weather || {})[s.id];
  if (!w) { fetchWeather(s, route); return `<div class="card"><h2>Weather</h2><div class="empty">Loading…</div></div>`; }
  if (w.error) return `<div class="card"><h2>Weather</h2><div class="empty">${esc(w.error)}</div></div>`;
  const dir = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(w.windDir / 45) % 8];
  return `<div class="card"><div class="head"><h2>Weather</h2><span class="small mute">${esc(WEATHER_TEXT[w.code] || "")}</span></div>
    ${statGrid([statTile("Temperature", w.temp.toFixed(1), "°C", `feels like ${w.feels.toFixed(1)} °C`),
      statTile("Wind", Math.round(w.wind), "km/h", `from the ${dir}`),
      statTile("Humidity", Math.round(w.humidity), "%"),
      statTile("Rain", w.rain.toFixed(1), "mm", w.rain ? "during the hour" : "dry")])}
    <div class="small mute" style="margin-top:8px">Weather data by Open-Meteo.com, for the hour of the workout.</div></div>`;
}

/** Asks Open-Meteo for the hour in the middle of the workout, keeps it, and draws the page again. */
async function fetchWeather(s, route) {
  if (WeatherLoading[s.id]) return;
  WeatherLoading[s.id] = true;
  const [lat, lon] = route.pts[0], mid = new Date((s.start + s.end) / 2);
  const day = mid.toISOString().slice(0, 10), old = Date.now() - mid.getTime() > 6 * DAY_MS;
  const host = old ? "https://archive-api.open-meteo.com/v1/archive" : "https://api.open-meteo.com/v1/forecast";
  const url = `${host}?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&start_date=${day}&end_date=${day}&timezone=GMT` +
    "&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m";
  let w;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
    const h = (await res.json()).hourly, i = h.time.indexOf(mid.toISOString().slice(0, 13) + ":00");
    if (i < 0) throw new Error("No weather for that hour");
    w = { temp: h.temperature_2m[i], feels: h.apparent_temperature[i], humidity: h.relative_humidity_2m[i], rain: h.precipitation[i] || 0,
      code: h.weather_code[i], wind: h.wind_speed_10m[i], windDir: h.wind_direction_10m[i] };
  } catch (e) {
    WeatherLoading[s.id] = false;
    w = { error: "Could not load the weather. Check the internet connection and open the workout again." };
    (Store.data.weather = Store.data.weather || {})[s.id] = w;
    rerunIfShown(s.id);
    delete Store.data.weather[s.id]; // try again next time
    return;
  }
  (Store.data.weather = Store.data.weather || {})[s.id] = w;
  saveData();
  rerunIfShown(s.id);
}

function rerunIfShown(id) {
  if (current() === "pRun" && RunView.id === id) renderRun(document.getElementById("pRun"), {});
}

/** The Allow / No thanks buttons on the run page. */
function bindWeatherAsk(el) {
  for (const b of el.querySelectorAll("[data-weather]")) {
    b.addEventListener("click", () => {
      Store.settings.weather = b.dataset.weather === "yes";
      saveSettings();
      renderRun(el, {});
    });
  }
}

/** Settings: weather on or off. */
function weatherSettingCard() {
  const on = Store.settings.weather === true;
  const b = (v, label) => `<button data-weather-set="${v}" class="${String(on) === v ? "on" : ""}">${label}</button>`;
  return `<div class="card"><h2>Weather for workouts</h2><div class="small mute" style="margin-top:2px">Fetched from Open-Meteo for outdoor workouts with a route. Sends only roughly where the route starts (to about 1 km) and the date.</div>
    <div class="chips" style="margin:12px 0 0">${b("true", "On")}${b("false", "Off")}</div></div>`;
}

function bindWeatherSetting(el) {
  for (const b of el.querySelectorAll("[data-weather-set]")) {
    b.addEventListener("click", () => { Store.settings.weather = b.dataset.weatherSet === "true"; saveSettings(); renderSettings(el); });
  }
}
