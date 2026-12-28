'use strict';

const { fetchJson, withBackup, mapLimit } = require('../lib/http');
const { makeEvent } = require('../lib/event');
const { openMeteoTimeToIso, openMeteoHoursToMs } = require('../lib/time');
const { describeWeatherCode, severityFromTemperature } = require('../lib/weatherCodes');
const { fetchStations } = require('./metar');
const { fetchBackupAirNow, SOURCE: SILAM, SOURCE_URL: SILAM_URL } = require('./silam');
const { bandFromAqi } = require('../lib/aqi');
const CITIES = require('../config/world-cities');
const config = require('../lib/config');

// Open-Meteo takes comma-separated coordinate lists and answers with an array in the same
// order, so the whole grid is ONE weather request + ONE air-quality request.
const LATS = CITIES.map((c) => c.lat).join(',');
const LNGS = CITIES.map((c) => c.lng).join(',');

// hourly=precipitation_probability is the same request the weather event already needed -
// no separate "rain forecast" source, just this one extra hourly field (Tier 1 item 4).
const WEATHER_URL =
  'https://api.open-meteo.com/v1/forecast' +
  `?latitude=${LATS}&longitude=${LNGS}` +
  '&current=temperature_2m,weather_code,wind_speed_10m' +
  '&hourly=precipitation_probability,precipitation' +
  '&daily=temperature_2m_max&forecast_days=2&timezone=auto'; // 2 days, so the rain window can cross midnight

const AQ_URL =
  'https://air-quality-api.open-meteo.com/v1/air-quality' +
  `?latitude=${LATS}&longitude=${LNGS}` +
  '&current=us_aqi,pm2_5&timezone=auto';

const slug = (name) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

/** Open-Meteo returns a bare object for one location, an array for several. */
function asList(data) {
  const list = Array.isArray(data) ? data : [data];
  if (list.length !== CITIES.length) {
    throw new Error(`unexpected payload: ${list.length} locations for ${CITIES.length} cities`);
  }
  return list;
}

// Today's forecast max per city, remembered for the anomaly source (Tier 2) so it can
// compare against climatology without spending another forecast request.
let latestDailyMax = { at: 0, byCity: new Map() };

/**
 * The grid from airport weather reports, when Open-Meteo doesn't answer: one request, measured
 * values, no forecast. A city whose airport has not reported lately is left out.
 */
async function fetchAirportWeather() {
  const reports = await fetchStations(CITIES.map((c) => c.icao));
  if (!reports.size) throw new Error('no airport has reported lately');
  return CITIES.filter((c) => reports.has(c.icao)).map((city) => {
    const r = reports.get(city.icao);
    const heatNote = r.tempC >= 40 ? ' (extreme heat)' : r.tempC >= 35 ? ' (heat)' : '';
    return makeEvent({
      id: `weather-${slug(city.name)}-${r.at}`,
      type: 'weather',
      title: `${city.name}: ${r.label ?? 'Weather'}, ${r.tempC}°C${heatNote}`,
      lat: city.lat,
      lng: city.lng,
      timestamp: r.at,
      severity: Math.max(describeWeatherCode(r.weatherCode).severity, severityFromTemperature(r.tempC)),
      source: r.name,
      sourceUrl: `https://aviationweather.gov/data/metar/?id=${city.icao}`,
      raw: {
        city: city.name,
        country: city.country,
        weather_code: r.weatherCode,
        temperature_c: r.tempC,
        today_max_c: null,
        wind_speed_kmh: r.windKmh,
        measured_at: `${r.name} (METAR ${city.icao})`,
      },
    });
  });
}

/** One Open-Meteo request -> one weather event per city. */
async function fetchModelWeather() {
  const list = asList(await fetchJson(WEATHER_URL, { timeoutMs: 12000 }));
  const events = [];
  const dailyMax = new Map();

  list.forEach((data, i) => {
    const city = CITIES[i];
    const current = data?.current;
    if (!current || typeof current.temperature_2m !== 'number' || typeof current.weather_code !== 'number') return;

    const tempC = current.temperature_2m;
    const { label, severity: conditionSeverity } = describeWeatherCode(current.weather_code);
    const heatNote = tempC >= 40 ? ' (extreme heat)' : tempC >= 35 ? ' (heat)' : '';
    const todayMax = data?.daily?.temperature_2m_max?.[0];
    if (typeof todayMax === 'number') dailyMax.set(city.name, { city, maxC: todayMax, date: data.daily.time?.[0] });

    try {
      events.push(
        makeEvent({
          id: `weather-${slug(city.name)}-${current.time}`,
          type: 'weather',
          title: `${city.name}: ${label}, ${tempC}°C${heatNote}`,
          lat: city.lat,
          lng: city.lng,
          timestamp: openMeteoTimeToIso(current.time, data.utc_offset_seconds),
          severity: Math.max(conditionSeverity, severityFromTemperature(tempC)),
          source: 'Open-Meteo',
          isSimulated: false,
          layer: 'weather',
          tag: 'REAL_LIVE',
          sourceUrl: `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lng}&current=temperature_2m,weather_code,precipitation,wind_speed_10m&hourly=precipitation_probability,precipitation&forecast_days=1&timezone=auto`,
          raw: {
            city: city.name,
            country: city.country,
            weather_code: current.weather_code,
            temperature_c: tempC,
            today_max_c: typeof todayMax === 'number' ? todayMax : null,
            wind_speed_kmh: current.wind_speed_10m ?? null,
          },
        }),
      );
    } catch {
      /* one bad city must not drop the grid */
    }

    // Predictive: a distinct "rain_forecast" event (ESTIMATED, never REAL_LIVE - see
    // lib/event.js's DEFAULT_TAG) for cities with a high near-term rain probability.
    // Uses the very same response, no extra request.
    const hourly = data?.hourly;
    if (hourly?.time && hourly?.precipitation_probability) {
      const now = Date.now();
      const windowMs = config.rainForecast.windowHours * 3600000;
      const hoursMs = openMeteoHoursToMs(hourly.time, data.utc_offset_seconds);
      const idx = hoursMs.map((t, j) => (t >= now && t < now + windowMs ? j : -1)).filter((j) => j >= 0);
      if (idx.length) {
        const avgProbability = idx.reduce((sum, j) => sum + (hourly.precipitation_probability[j] || 0), 0) / idx.length;
        const totalRain = idx.reduce((sum, j) => sum + (hourly.precipitation?.[j] || 0), 0);
        if (avgProbability >= config.rainForecast.probabilityThreshold) {
          try {
            events.push(
              makeEvent({
                id: `rain-forecast-${slug(city.name)}-${current.time}`,
                type: 'rain_forecast',
                tag: 'ESTIMATED',
                sourceUrl: `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lng}&current=temperature_2m,weather_code,precipitation,wind_speed_10m&hourly=precipitation_probability,precipitation&forecast_days=1&timezone=auto`,
                title: `${city.name}: ${Math.round(avgProbability)}% chance of rain in the next ${config.rainForecast.windowHours}h`,
                lat: city.lat,
                lng: city.lng,
                timestamp: openMeteoTimeToIso(current.time, data.utc_offset_seconds),
                severity: avgProbability >= 90 ? 3 : 2,
                source: 'Open-Meteo forecast',
                raw: {
                  city: city.name,
                  country: city.country,
                  probability_pct: Math.round(avgProbability),
                  window_hours: config.rainForecast.windowHours,
                  expected_mm: Number(totalRain.toFixed(1)),
                  note: 'FORECAST probability, not observed rain. A possibility, not a confirmed prediction.',
                },
              }),
            );
          } catch {
            /* skip */
          }
        }
      }
    }
  });

  if (!events.length) throw new Error('no usable city in the weather response');
  latestDailyMax = { at: Date.now(), byCity: dailyMax };
  return events;
}

function cityAirEvent(city, { at, aqi, pm25, source, sourceUrl }) {
  const { label, severity } = bandFromAqi(aqi);
  return makeEvent({
    id: `aq-${slug(city.name)}-${at}`,
    type: 'air_quality',
    title: `${city.name} air quality: AQI ${aqi} (${label})${pm25 === null ? '' : `, PM2.5 ${pm25} µg/m³`}`,
    lat: city.lat,
    lng: city.lng,
    timestamp: at,
    severity,
    source,
    sourceUrl,
    raw: { city: city.name, country: city.country, us_aqi: aqi, band: label, pm2_5: pm25 },
  });
}

/** The grid from the backup model, which answers for one place at a time: about half a minute. */
async function fetchBackupCityAir() {
  const read = (city) => fetchBackupAirNow(city.lat, city.lng);
  const [first, ...rest] = CITIES;
  const air = [await read(first), ...(await mapLimit(rest, 4, read))]; // when the first fails, don't ask for the others
  return CITIES.map(
    (city, i) => air[i] && cityAirEvent(city, { ...air[i], source: SILAM, sourceUrl: SILAM_URL }),
  ).filter(Boolean);
}

/** One Open-Meteo Air Quality request -> one air_quality event per city. */
async function fetchModelAir() {
  const list = asList(await fetchJson(AQ_URL, { timeoutMs: 12000 }));
  const events = [];

  list.forEach((data, i) => {
    const city = CITIES[i];
    const current = data?.current;
    // Open-Meteo returns null us_aqi where the model has no value; skip, never invent one.
    if (!current || typeof current.us_aqi !== 'number') return;
    try {
      events.push(
        cityAirEvent(city, {
          at: openMeteoTimeToIso(current.time, data.utc_offset_seconds),
          aqi: current.us_aqi,
          pm25: current.pm2_5 ?? null,
          source: 'Open-Meteo AQ',
          sourceUrl: `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${city.lat}&longitude=${city.lng}&current=us_aqi,pm2_5,pm10&timezone=auto`,
        }),
      );
    } catch {
      /* skip */
    }
  });

  if (!events.length) throw new Error('no usable city in the air-quality response');
  return events;
}

const fetchCityWeather = () => withBackup(fetchModelWeather, fetchAirportWeather);
const fetchCityAirQuality = () => withBackup(fetchModelAir, fetchBackupCityAir);

const getLatestDailyMax = () => latestDailyMax;

module.exports = { fetchCityWeather, fetchCityAirQuality, getLatestDailyMax, CITIES, slug };
