'use strict';

// Current conditions + the last and next 24 hours for ANY point: weather and air quality from
// Open-Meteo (keyless). Two independent caches, because they are two services with separate
// quotas: when one is down the other keeps working. Each also has a backup: weatherBackup.js, silam.js.

const { fetchJson, withBackup } = require('../lib/http');
const { createPointCache } = require('../lib/pointCache');
const { labelOf } = require('../lib/weatherCodes');
const { fetchBackupWeather } = require('./weatherBackup');
const { fetchBackupAir } = require('./silam');
const { bandFromAqi } = require('../lib/aqi');

const HOURS_BACK = 24;
const HOURS_AHEAD = 25;
const HOUR_MS = 3600 * 1000;

const num = (v) => (Number.isFinite(v) ? v : null);
const windowParams = `&past_hours=${HOURS_BACK}&forecast_hours=${HOURS_AHEAD}&timezone=auto&timeformat=unixtime`;

function parseWeather(data) {
  const h = data?.hourly;
  if (!Array.isArray(h?.time)) throw new Error('unexpected payload: missing hourly');
  const c = data.current ?? {};
  return {
    utcOffsetSeconds: data.utc_offset_seconds ?? 0,
    timezone: data.timezone ?? null,
    sources: { now: 'Open-Meteo', past: 'Open-Meteo', ahead: 'Open-Meteo' },
    current: Number.isFinite(c.temperature_2m)
      ? {
          at: Number.isFinite(c.time) ? new Date(c.time * 1000).toISOString() : null,
          tempC: c.temperature_2m,
          feelsLikeC: num(c.apparent_temperature),
          humidityPct: num(c.relative_humidity_2m),
          windKmh: num(c.wind_speed_10m),
          gustKmh: num(c.wind_gusts_10m),
          precipMm: num(c.precipitation),
          weatherCode: num(c.weather_code),
          label: labelOf(c.weather_code),
        }
      : null,
    hours: h.time.map((t, i) => ({
      at: new Date(t * 1000).toISOString(),
      tempC: num(h.temperature_2m?.[i]),
      feelsLikeC: num(h.apparent_temperature?.[i]),
      precipProbPct: num(h.precipitation_probability?.[i]),
      precipMm: num(h.precipitation?.[i]),
      windKmh: num(h.wind_speed_10m?.[i]),
      weatherCode: num(h.weather_code?.[i]),
      label: labelOf(h.weather_code?.[i]),
    })),
  };
}

function parseAir(data) {
  const h = data?.hourly;
  if (!Array.isArray(h?.time)) throw new Error('unexpected payload: missing hourly');
  const c = data.current ?? {};
  return {
    utcOffsetSeconds: data.utc_offset_seconds ?? 0,
    source: 'Open-Meteo',
    current: Number.isFinite(c.us_aqi)
      ? {
          at: Number.isFinite(c.time) ? new Date(c.time * 1000).toISOString() : null,
          aqi: c.us_aqi,
          band: bandFromAqi(c.us_aqi).label,
          pm25: num(c.pm2_5),
          pm10: num(c.pm10),
        }
      : null,
    hours: h.time.map((t, i) => ({ at: new Date(t * 1000).toISOString(), aqi: num(h.us_aqi?.[i]) })),
  };
}

const weatherCache = createPointCache({
  name: 'pointWeather',
  ttlMs: 15 * 60 * 1000,
  fetchPoint: (lat, lng) =>
    withBackup(
      async () =>
        parseWeather(
          await fetchJson(
            `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
              '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,precipitation,wind_speed_10m,wind_gusts_10m' +
              `&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m${windowParams}`,
          ),
        ),
      () => fetchBackupWeather(lat, lng),
    ),
});

const airCache = createPointCache({
  name: 'pointAir',
  ttlMs: 60 * 60 * 1000, // the model itself only updates hourly
  fetchPoint: (lat, lng) =>
    withBackup(
      async () =>
        parseAir(
          await fetchJson(
            `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}` +
              `&current=us_aqi,pm2_5,pm10&hourly=us_aqi${windowParams}`,
          ),
        ),
      () => fetchBackupAir(lat, lng),
    ),
});

/** Hours from the running hour onward, so an older cached forecast still reads "from now". */
const fromNow = (hours, nowMs = Date.now()) => hours.filter((h) => Date.parse(h.at) > nowMs - HOUR_MS);

/** Cache-only: { weather, air }, each { data, fetchedAt, error, pending }. Never awaits the network. */
function getPointConditions(lat, lng) {
  return { weather: weatherCache.read(lat, lng), air: airCache.read(lat, lng) };
}

/** Warm a point; resolves when both fetches settled. Never rejects. */
const prefetchPoint = (lat, lng) => Promise.all([weatherCache.prefetch(lat, lng), airCache.prefetch(lat, lng)]);

/** The weather at a point, or null. Waits for a fetch that is needed or already running: for background jobs. */
async function awaitWeather(lat, lng) {
  await weatherCache.settle(lat, lng);
  return weatherCache.read(lat, lng).data;
}

module.exports = { getPointConditions, awaitWeather, prefetchPoint, fromNow, parseWeather, parseAir };
