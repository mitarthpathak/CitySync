'use strict';

const { fetchJson, withBackup } = require('../lib/http');
const { makeEvent } = require('../lib/event');
const { openMeteoTimeToIso } = require('../lib/time');
const { AMER } = require('../lib/geo');
const { describeWeatherCode, severityFromTemperature } = require('../lib/weatherCodes');
const { fetchBackupWeather } = require('./weatherBackup');

const URL =
  'https://api.open-meteo.com/v1/forecast' +
  `?latitude=${AMER.lat}&longitude=${AMER.lng}` +
  '&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto';

/** Real current weather at Amer (Open-Meteo, or the nearest airport when that is down). One event. */
const fetchWeather = async () => [await withBackup(fromOpenMeteo, fromBackup)];

async function fromBackup() {
  const { current, sources } = await fetchBackupWeather(AMER.lat, AMER.lng);
  if (!current) throw new Error('it has no current weather');
  return amerEvent({
    at: current.at,
    tempC: current.tempC,
    code: current.weatherCode,
    label: current.label,
    windKmh: current.windKmh,
    source: sources.now,
    sourceUrl: current.station
      ? `https://aviationweather.gov/data/metar/?id=${current.station}`
      : 'https://brightsky.dev/',
  });
}

async function fromOpenMeteo() {
  const data = await fetchJson(URL);
  const current = data?.current;
  if (!current || typeof current.temperature_2m !== 'number' || typeof current.weather_code !== 'number') {
    throw new Error('unexpected payload: missing current temperature / weather_code');
  }

  return amerEvent({
    at: openMeteoTimeToIso(current.time, data.utc_offset_seconds),
    tempC: current.temperature_2m,
    code: current.weather_code,
    windKmh: current.wind_speed_10m ?? null,
    source: 'Open-Meteo',
    sourceUrl: URL,
  });
}

function amerEvent({ at, tempC, code, label, windKmh, source, sourceUrl }) {
  const known = describeWeatherCode(code);
  const heatNote = tempC >= 40 ? ' (extreme heat)' : tempC >= 35 ? ' (heat)' : '';
  return makeEvent({
    id: `weather-amer-${at}`,
    type: 'weather',
    title: `${label ?? known.label}, ${tempC}°C at Amer${heatNote}`,
    lat: AMER.lat,
    lng: AMER.lng,
    timestamp: at,
    severity: Math.max(known.severity, severityFromTemperature(tempC)),
    source,
    sourceUrl,
    raw: { weather_code: code, temperature_c: tempC, wind_speed_kmh: windKmh },
  });
}

module.exports = { fetchWeather };
