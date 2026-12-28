'use strict';

// Weather for a place when Open-Meteo doesn't answer. Its free quota counts per address, and a
// hosting provider shares one address between many apps, so that happens on ordinary days.
// Two independent public sources fill the gap: the nearest airport for now and the past day
// (measured), the German weather service for the hours ahead (forecast).

const { fetchNearestStation } = require('./metar');
const { fetchHours } = require('./brightSky');

const HOUR_MS = 3600 * 1000;
const FRESH_MS = 2 * HOUR_MS; // from then on, the forecast for this hour beats an old measurement
const FORECAST = 'DWD forecast (Bright Sky)';

/** The report closest to each full hour of the past day. */
function hourlyFrom(reports, nowMs) {
  const best = new Map();
  for (const r of reports) {
    const t = Date.parse(r.at);
    const hour = Math.round(t / HOUR_MS) * HOUR_MS;
    const off = Math.abs(t - hour);
    if (hour <= nowMs && off < (best.get(hour)?.off ?? Infinity)) best.set(hour, { off, r });
  }
  return [...best].map(([hour, { r }]) => ({
    at: new Date(hour).toISOString(),
    tempC: r.tempC,
    feelsLikeC: r.feelsLikeC,
    precipProbPct: null,
    precipMm: null,
    windKmh: r.windKmh,
    weatherCode: r.weatherCode,
    label: r.label,
  }));
}

/** Same shape as pointConditions' parseWeather. Throws when neither source covers the place. */
async function fetchBackupWeather(lat, lng, nowMs = Date.now()) {
  const thisHour = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const [station, forecast] = (
    await Promise.allSettled([
      fetchNearestStation(lat, lng, nowMs),
      fetchHours(lat, lng, thisHour - 24 * HOUR_MS, thisHour + 24 * HOUR_MS),
    ])
  ).map((r) => (r.status === 'fulfilled' ? r.value : null));
  if (!station && !forecast) throw new Error('neither airport reports nor the DWD forecast for this place');

  const rows = new Map((forecast ?? []).map((h) => [h.at, h]));
  for (const h of hourlyFrom(station?.past ?? [], nowMs)) rows.set(h.at, h); // measured beats forecast
  const hours = [...rows.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  const away = station && Math.round(station.km / 5) * 5;
  const airport = station && `${station.now.name}${away ? `, about ${away} km away` : ''}`;
  const running = forecast?.find((h) => Date.parse(h.at) === thisHour && Number.isFinite(h.tempC)) ?? null;
  const measured = station && (!running || nowMs - Date.parse(station.now.at) < FRESH_MS);
  return {
    utcOffsetSeconds: null, // neither source knows the local clock
    timezone: null,
    current: measured ? station.now : running,
    hours,
    sources: { now: measured ? airport : FORECAST, past: airport ?? FORECAST, ahead: forecast ? FORECAST : null },
  };
}

module.exports = { fetchBackupWeather };
