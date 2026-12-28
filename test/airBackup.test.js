'use strict';

// Air quality without Open-Meteo: the index worked out from FMI's SILAM forecast.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { usAqi } = require('../lib/aqi');
const { fetchBackupAir } = require('../adapters/silam');
const { fetchAirQuality } = require('../adapters/airQuality');
const { fetchWeather } = require('../adapters/weather');
const { fetchWaterlogging } = require('../adapters/waterlogging');
const { fetchCityWeather, fetchCityAirQuality, CITIES } = require('../adapters/cityGrid');
const { parseAir, prefetchPoint } = require('../adapters/pointConditions');
const { buildArea } = require('../lib/area');
const { HOUR } = require('./helpers');

const NOW = Date.parse('2026-12-24T12:20:00Z');
const THIS_HOUR = Date.parse('2026-12-24T12:00:00Z');
const HEAD =
  'time,station,latitude[unit="degrees_north"],longitude[unit="degrees_east"],cnc_PM2_5[unit="kg/m3"],cnc_PM10[unit="kg/m3"],vmr_O3_gas[unit="mole/mole"]';

/** Answers like the real server: hourly rows for the hours asked for. `row(k)` gives µg/m³ and ppm, k hours from `now`. */
const silam =
  (row, now = THIS_HOUR, head = HEAD) =>
  (url) => {
    const query = new URL(url).searchParams;
    const lines = [];
    for (let t = Date.parse(query.get('time_start')); t <= Date.parse(query.get('time_end')); t += HOUR) {
      const { pm25 = 10, pm10 = 20, o3 = 0.02 } = row(Math.round((t - now) / HOUR));
      lines.push(
        `${new Date(t).toISOString().slice(0, 19)}Z,GridPoint,27.000,75.800,${pm25 * 1e-9},${pm10 * 1e-9},${o3 * 1e-6}`,
      );
    }
    return new Response([head, ...lines, ''].join('\n'));
  };

/** Replaces the network. `answer` stands for SILAM; every other host is down. */
function network(t, answer) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    if (new URL(url).host !== 'thredds.silam.fmi.fi' || !answer) throw new TypeError('fetch failed');
    return answer(url);
  });
  return calls;
}

test('US AQI: the EPA breakpoints, and the worst pollutant counts', () => {
  assert.deepEqual(
    [0, 9, 9.1, 35.4, 35.9, 55.4, 125.4, 225.4, 325.4, 900].map((pm25) => usAqi({ pm25 })),
    [0, 50, 51, 100, 102, 150, 200, 300, 500, 500],
  );
  assert.deepEqual(
    [54, 54.9, 55, 154, 604].map((pm10) => usAqi({ pm25: 0, pm10 })),
    [50, 50, 51, 100, 500],
  );
  assert.deepEqual(
    [0.054, 0.07, 0.078, 0.2].map((o3) => usAqi({ pm25: 0, o3 })),
    [50, 100, 126, 300],
  );
  assert.equal(usAqi({ pm25: 40, pm10: 20, o3: 0.08 }), usAqi({ pm25: 0, o3: 0.08 }));
  assert.equal(usAqi({ pm25: null, pm10: 40, o3: 0.02 }), null, 'without fine dust there is no index');
});

test('backup air quality: 24-hour means, 24 hours back and 25 ahead, in the same shape as the usual source', async (t) => {
  network(
    t,
    silam((k) => ({ pm25: k > -24 ? 60 : 10 })),
  ); // clean until a day ago
  const air = await fetchBackupAir(26.99, 75.85, { nowMs: NOW });
  assert.deepEqual(Object.keys(air).sort(), Object.keys(parseAir({ hourly: { time: [] } })).sort());
  assert.deepEqual(
    [air.source, air.current.at, air.current.aqi, air.current.band, air.current.pm25],
    ['SILAM (FMI)', '2026-12-24T12:00:00.000Z', usAqi({ pm25: 60 }), 'Unhealthy', 60],
  );
  assert.deepEqual(
    [air.hours.length, air.hours[0].at, air.hours.at(-1).at],
    [50, '2026-12-23T12:00:00.000Z', '2026-12-25T13:00:00.000Z'],
  );
  assert.equal(air.hours[0].aqi, usAqi({ pm25: 10 }));
  assert.equal(air.hours[12].aqi, usAqi({ pm25: 35 }), 'half a day at 60, half at 10');
});

test('backup air quality: gaps are not guessed over, and a changed unit is refused', async (t) => {
  const calls = network(
    t,
    silam((k) => ({ pm25: k > -5 ? NaN : 60 })),
  );
  const air = await fetchBackupAir(1, 1, { nowMs: NOW });
  assert.equal(air.current.aqi, usAqi({ pm25: 60 }), '19 of 24 hours are enough');
  assert.equal(air.current.pm25, null);
  assert.equal(air.hours.find((h) => h.at === '2026-12-24T14:00:00.000Z').aqi, null, '17 are not');
  assert.equal(calls.length, 1);
  t.mock.restoreAll();
  network(
    t,
    silam(() => ({}), THIS_HOUR, HEAD.replace('kg/m3', 'ug/m3')),
  );
  await assert.rejects(fetchBackupAir(1, 1, { nowMs: NOW }), /no cnc_PM2_5 in kg\/m3/);
});

test('Amer and the city grid use the backup, and name it', async (t) => {
  const now = Math.floor(Date.now() / HOUR) * HOUR;
  const calls = network(
    t,
    silam(() => ({ pm25: 60 }), now),
  );
  const [amer] = await fetchAirQuality();
  assert.deepEqual(
    [amer.title, amer.source, amer.severity, amer.isSimulated],
    ['Amer air quality: AQI 154 (Unhealthy), PM2.5 60 µg/m³', 'SILAM (FMI)', 4, false],
  );
  calls.length = 0;
  const cities = await fetchCityAirQuality();
  assert.deepEqual([cities.length, calls.length], [CITIES.length, 1 + CITIES.length]);
  assert.ok(cities.every((e) => e.source === 'SILAM (FMI)' && e.raw.us_aqi === 154));
});

test('a city the backup has nothing for is left out, not guessed', async (t) => {
  const usual = silam(() => ({ pm25: 60 }), Math.floor(Date.now() / HOUR) * HOUR);
  network(t, (url) => (url.includes(`latitude=${CITIES[1].lat}&`) ? new Response('no', { status: 500 }) : usual(url)));
  assert.deepEqual(
    (await fetchCityAirQuality()).map((e) => e.raw.city),
    CITIES.filter((c) => c !== CITIES[1]).map((c) => c.name),
  );
});

test('any place: the backup fills the air part of the area, and the app is told whose it is', async (t) => {
  network(
    t,
    silam(() => ({ pm25: 60 }), Math.floor(Date.now() / HOUR) * HOUR),
  );
  await prefetchPoint(10, 10);
  const { conditions, pulse } = await buildArea({ center: { lat: 10, lng: 10 }, radiusKm: 15 });
  assert.deepEqual(
    [conditions.air.source, conditions.air.current.aqi, conditions.air.error],
    ['SILAM (FMI)', 154, null],
  );
  assert.equal(conditions.hours.filter((h) => h.aqi === 154).length, 50);
  assert.deepEqual(
    pulse.contributors.map((c) => c.id),
    ['air'],
  );
});

test('with the backup down too, the other cities are not asked for', async (t) => {
  const calls = network(t, null);
  await assert.rejects(fetchCityAirQuality(), /network error/);
  assert.deepEqual(
    calls.map((url) => new URL(url).host),
    ['air-quality-api.open-meteo.com', 'thredds.silam.fmi.fi'],
  );
});

test('over the limit and the backup down as well: both reasons are given, and nobody waits an hour for the backup', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!url.includes('open-meteo.com')) throw new TypeError('fetch failed');
    return new Response('Daily API request limit exceeded', { status: 429 });
  });
  for (const run of [fetchWeather, fetchAirQuality, fetchCityWeather, fetchCityAirQuality, fetchWaterlogging]) {
    const err = await run().then(
      () => null,
      (e) => e,
    );
    assert.match(err?.message ?? 'no error', /limit.*; backup: \w/, run.name);
    assert.equal(err.retryAt, undefined, `${run.name}: the scheduler would stay away as long as Open-Meteo asked for`);
  }
});
