'use strict';

// Hourly forecasts of the German weather service (DWD) for some 5,900 places around the world,
// through the keyless Bright Sky API. The backup for the hours ahead when Open-Meteo doesn't answer.
// Outside Germany they have temperature, wind, dew point and a one-word condition, but rarely a rain
// probability or amount: those stay null, which is not the same as 0.
// https://brightsky.dev/ - data: Deutscher Wetterdienst

const { fetchJson } = require('../lib/http');
const { labelOf, humidityPct, apparentTempC } = require('../lib/weatherCodes');

const API = 'https://api.brightsky.dev/weather';
const USER_AGENT = 'Mozilla/5.0 (compatible; civic data dashboard)';

const num = (v) => (Number.isFinite(v) ? v : null);

/** Bright Sky's condition word (what falls) and icon (what the sky looks like) -> WMO code. */
function codeOf({ condition, icon, precipitation, cloud_cover: clouds }) {
  if (condition === 'rain') return precipitation >= 7.6 ? 65 : precipitation >= 2.5 ? 63 : 61;
  const falling = { thunderstorm: 95, hail: 96, sleet: 66, snow: 71, fog: 45 }[condition];
  if (falling) return falling;
  const sky = {
    'clear-day': 0,
    'clear-night': 0,
    'partly-cloudy-day': 2,
    'partly-cloudy-night': 2,
    cloudy: 3,
    fog: 45,
  }[icon];
  if (sky !== undefined) return sky;
  return Number.isFinite(clouds) ? (clouds >= 85 ? 3 : clouds >= 30 ? 2 : 0) : null; // icon "wind" hides the sky
}

function parseHours(data) {
  if (!Array.isArray(data?.weather) || !data.weather.length) throw new Error('unexpected payload: no hours');
  return data.weather.map((w) => {
    const weatherCode = codeOf(w);
    const humidity =
      num(w.relative_humidity) ??
      (Number.isFinite(w.temperature) && Number.isFinite(w.dew_point) ? humidityPct(w.temperature, w.dew_point) : null);
    return {
      at: new Date(w.timestamp).toISOString(),
      tempC: num(w.temperature),
      feelsLikeC: apparentTempC(w.temperature, humidity, w.wind_speed),
      humidityPct: humidity,
      precipProbPct: num(w.precipitation_probability),
      precipMm: num(w.precipitation),
      windKmh: num(w.wind_speed),
      gustKmh: num(w.wind_gust_speed),
      weatherCode,
      label: labelOf(weatherCode),
    };
  });
}

/** Hourly rows for the nearest forecast place (within 50 km; throws when there is none). */
async function fetchHours(lat, lng, fromMs, toMs) {
  const iso = (ms) => encodeURIComponent(new Date(ms).toISOString());
  return parseHours(
    await fetchJson(`${API}?lat=${lat}&lon=${lng}&date=${iso(fromMs)}&last_date=${iso(toMs)}`, {
      timeoutMs: 12000,
      userAgent: USER_AGENT,
    }),
  );
}

module.exports = { fetchHours, parseHours };
