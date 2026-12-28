'use strict';

// Air quality when Open-Meteo doesn't answer: the global forecast of the Finnish Meteorological
// Institute (SILAM), hourly on a 20 km grid, keyless, CC BY 4.0. https://silam.fmi.fi/
//
// Like Open-Meteo's (CAMS) it is a model, and the two can differ a lot. Against ten days of measured
// PM2.5 (OpenAQ, 11-20 December 2026, 8 cities) it had the right AQI band more often: 53 times out of 73
// against 39. In Delhi and Mumbai it was 9 and 20% too low, Open-Meteo 42%; in Los Angeles far too high.

const { fetchText } = require('../lib/http');
const { bandFromAqi, usAqi } = require('../lib/aqi');

const API = 'https://thredds.silam.fmi.fi/thredds/ncss/grid/silam_glob_v6_1_sfc/silam_glob_v6_1_sfc_best.ncd';
const USER_AGENT = 'Mozilla/5.0 (compatible; civic data dashboard)';
const SOURCE = 'SILAM (FMI)';
const SOURCE_URL = 'https://silam.fmi.fi/';
const HOUR_MS = 3600 * 1000;

// key -> [name, the unit it must come in, factor to µg/m³ or ppm]
const COLUMNS = {
  pm25: ['cnc_PM2_5', 'kg/m3', 1e9],
  pm10: ['cnc_PM10', 'kg/m3', 1e9],
  o3: ['vmr_O3_gas', 'mole/mole', 1e6],
};
const VARIABLES = Object.values(COLUMNS)
  .map(([name]) => `var=${name}`)
  .join('&');

function parseRows(csv) {
  const [head, ...lines] = csv.trim().split('\n');
  const names = head.split(',');
  const columns = Object.entries(COLUMNS).map(([key, [name, unit, factor]]) => {
    const i = names.indexOf(`${name}[unit="${unit}"]`);
    if (i < 0) throw new Error(`unexpected payload: no ${name} in ${unit}`);
    return [key, i, factor];
  });
  return lines.map((line) => {
    const cells = line.split(',');
    return {
      ms: Date.parse(cells[0]),
      ...Object.fromEntries(columns.map(([key, i, factor]) => [key, parseFloat(cells[i]) * factor])),
    };
  });
}

/** Mean of the `hours` up to a moment; null when more than a quarter of them is missing. */
function meanUpTo(rows, ms, key, hours) {
  const known = rows.filter((r) => r.ms <= ms && r.ms > ms - hours * HOUR_MS && r[key] >= 0);
  return known.length < hours * 0.75 ? null : known.reduce((sum, r) => sum + r[key], 0) / known.length;
}

const aqiAt = (rows, ms) =>
  usAqi({
    pm25: meanUpTo(rows, ms, 'pm25', 24),
    pm10: meanUpTo(rows, ms, 'pm10', 24),
    o3: meanUpTo(rows, ms, 'o3', 8),
  });

const tenth = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);

/** Same shape as pointConditions' parseAir: now, and `back` / `ahead` hours around it. Throws when now is unknown. */
async function fetchBackupAir(lat, lng, { back = 24, ahead = 25, nowMs = Date.now() } = {}) {
  const thisHour = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const iso = (ms) => `${new Date(ms).toISOString().slice(0, 13)}:00:00Z`;
  const rows = parseRows(
    await fetchText(
      `${API}?${VARIABLES}&latitude=${lat}&longitude=${lng}&time_start=${iso(thisHour - (back + 23) * HOUR_MS)}&time_end=${iso(thisHour + ahead * HOUR_MS)}&accept=csv`,
      { timeoutMs: 25000, userAgent: USER_AGENT },
    ),
  );
  const now = rows.find((r) => r.ms === thisHour);
  const aqi = now && aqiAt(rows, thisHour);
  if (!Number.isFinite(aqi)) throw new Error('SILAM has no current value for this place');
  return {
    utcOffsetSeconds: null, // it only knows UTC
    source: SOURCE,
    current: {
      at: new Date(thisHour).toISOString(),
      aqi,
      band: bandFromAqi(aqi).label,
      pm25: tenth(now.pm25),
      pm10: tenth(now.pm10),
    },
    hours: rows
      .filter((r) => r.ms >= thisHour - back * HOUR_MS)
      .map((r) => ({ at: new Date(r.ms).toISOString(), aqi: aqiAt(rows, r.ms) })),
  };
}

/** Only the running hour: a third of the data, for the city grid. */
const fetchBackupAirNow = async (lat, lng) => (await fetchBackupAir(lat, lng, { back: 0, ahead: 0 })).current;

module.exports = { fetchBackupAir, fetchBackupAirNow, SOURCE, SOURCE_URL };
