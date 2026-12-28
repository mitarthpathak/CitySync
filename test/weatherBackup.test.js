'use strict';

// Weather without Open-Meteo: airport reports, the DWD forecast, and when each of them is used.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fetchText, waitAfter429 } = require('../lib/http');
const { decodeWeather, parseReport } = require('../adapters/metar');
const { parseHours } = require('../adapters/brightSky');
const { fetchBackupWeather } = require('../adapters/weatherBackup');
const { fetchCityWeather, CITIES } = require('../adapters/cityGrid');
const { HOUR } = require('./helpers');

const NOW = Date.parse('2026-12-24T12:20:00Z');
const AMER = [26.986, 75.851];
const minutesAgo = (m, now = NOW) => (now - m * 60000) / 1000;
const report = (over) => ({
  icaoId: 'VIJP',
  name: 'Jaipur Intl, RJ, IN',
  lat: 26.824,
  lon: 75.812,
  obsTime: minutesAgo(20),
  temp: 18,
  dewp: 14,
  wspd: 8,
  visib: 1.5,
  wxString: 'BR',
  cover: 'FEW',
  ...over,
});
const dwdHour = (ms, over) => ({
  timestamp: new Date(ms).toISOString(),
  temperature: 10,
  dew_point: 5,
  wind_speed: 5,
  precipitation: null,
  precipitation_probability: null,
  condition: 'dry',
  icon: 'cloudy',
  ...over,
});
const DWD_HOURS = {
  weather: Array.from({ length: 49 }, (_, i) => dwdHour(Date.parse('2026-12-23T12:00:00Z') + i * HOUR)),
};

/** Replaces the network. `hosts`: host -> answer (or a function giving one); any other host is down. */
function network(t, hosts) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { host } = new URL(url);
    calls.push(url);
    const answer = typeof hosts[host] === 'function' ? hosts[host]() : hosts[host];
    if (!answer) throw new TypeError('fetch failed');
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer));
  });
  return calls;
}

test('airport codes: what falls beats what hangs in the air, and "in the vicinity" is not here', () => {
  const cases = [
    [['-SHRA BR', 'BKN', 3], 80, 'Rain showers'],
    [['+RA', 'OVC', 1], 65, 'Rain'],
    [['+TSRA', 'BKN', 2], 95, 'Thunderstorm'],
    [['TSGR', 'BKN', 2], 96, 'Thunderstorm with hail'],
    [['VCTS', 'SCT', '6+'], 2, 'Partly cloudy'],
    [['VCFG', 'CLR', '6+'], 0, 'Clear sky'],
    [['BLSN', 'OVC', 1], 3, 'Overcast'],
    [['HZ', 'FEW', 1.9], 1, 'Haze'],
    [['FG', 'OVX', 0.1], 45, 'Fog'],
    [['MIFG', 'FEW', 3], 1, 'Fog patches'],
    [['HZ', 'CLR', 0.3], 45, 'Haze'],
    [[undefined, 'CAVOK', '6+'], 0, 'Clear sky'],
    [[undefined, undefined, undefined], null, null],
  ];
  for (const [args, weatherCode, label] of cases)
    assert.deepEqual(decodeWeather(...args), { weatherCode, label }, String(args[0]));
});

test('airport report: knots become km/h, no amount of rain is claimed, and one without a temperature is useless', () => {
  const r = parseReport(report());
  assert.deepEqual(
    [r.name, r.tempC, r.windKmh, r.humidityPct, r.precipMm],
    ['Jaipur International Airport', 18, 14.8, 77, null],
  );
  assert.equal(parseReport(report({ temp: null })), null);
  assert.equal(parseReport(report({ obsTime: undefined })), null);
});

test('DWD hours: an unknown chance of rain stays unknown; words become weather codes', () => {
  const at = Date.parse('2026-12-24T16:00:00Z');
  const [h] = parseHours({ weather: [dwdHour(at, { condition: 'fog', icon: 'fog' })] });
  assert.deepEqual([h.at, h.precipProbPct, h.precipMm, h.weatherCode], ['2026-12-24T16:00:00.000Z', null, null, 45]);
  const code = (over) => parseHours({ weather: [dwdHour(at, over)] })[0].weatherCode;
  assert.deepEqual(
    [
      {},
      { icon: 'clear-night' },
      { condition: 'rain', precipitation: 8 },
      { condition: 'rain' },
      { icon: 'wind', cloud_cover: 90 },
    ].map(code),
    [3, 0, 65, 61, 3],
  );
  assert.throws(() => parseHours({ weather: [] }));
});

test('backup: measured now and in the past, forecast ahead; an old report gives way to the forecast', async (t) => {
  let reports = [report({ obsTime: minutesAgo(50), temp: 17 }), report()];
  const calls = network(t, { 'aviationweather.gov': () => reports, 'api.brightsky.dev': () => DWD_HOURS });
  const fresh = await fetchBackupWeather(...AMER, NOW);
  assert.equal(fresh.current.tempC, 18, 'the newest report');
  assert.ok(
    calls.some((url) => /bbox=.*&hours=3/.test(url)),
    'by default the service skips a station that reports late',
  );
  assert.deepEqual(fresh.sources, {
    now: 'Jaipur International Airport, about 20 km away',
    past: 'Jaipur International Airport, about 20 km away',
    ahead: 'DWD forecast (Bright Sky)',
  });
  const temperatures = Object.fromEntries(fresh.hours.map((h) => [h.at.slice(8, 13), h.tempC]));
  assert.equal(fresh.hours.length, 49, 'one row per hour, not one per source');
  assert.deepEqual([temperatures['24T12'], temperatures['24T13']], [18, 10]);

  reports = [report({ obsTime: minutesAgo(150), temp: 25 })];
  const late = await fetchBackupWeather(...AMER, NOW);
  assert.deepEqual([late.current.tempC, late.sources.now], [10, 'DWD forecast (Bright Sky)']);
  reports = [report({ obsTime: minutesAgo(200) }), report({ icaoId: 'VIDP', lat: 28.57, lon: 77.1 })];
  assert.equal(
    (await fetchBackupWeather(...AMER, NOW)).sources.past,
    'DWD forecast (Bright Sky)',
    'too old, or too far away',
  );
});

test('backup: either source will do; with neither it fails instead of inventing something', async (t) => {
  const hosts = { 'aviationweather.gov': [report()] };
  network(t, hosts);
  const station = await fetchBackupWeather(...AMER, NOW);
  assert.deepEqual([station.current.tempC, station.sources.ahead], [18, null]);
  delete hosts['aviationweather.gov'];
  await assert.rejects(fetchBackupWeather(...AMER, NOW), /neither/);
});

test('"too many requests": how long to wait, from the header or from the words', () => {
  const now = Date.parse('2026-12-24T23:40:30Z');
  const minutes = (header, body = '') => waitAfter429(header, body, now) / 60000;
  assert.equal(minutes('90'), 1.5);
  assert.equal(minutes('Thu, 24 Dec 2026 23:45:30 GMT'), 5);
  assert.equal(minutes(null, 'Hourly API request limit exceeded'), 19.5);
  assert.equal(minutes(null, 'Daily API request limit exceeded'), 19.5);
  assert.equal(minutes('86400'), 60, 'looks again at least once an hour');
  assert.equal(minutes(null, 'slow down'), 0);
});

test('a host that asked for a pause is not called again before it is over', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const calls = network(t, {
    'limited.example': () => new Response('slow down', { status: 429, headers: { 'Retry-After': '60' } }),
  });
  const ask = () => fetchText('https://limited.example/a').catch((err) => err);
  assert.deepEqual([(await ask()).retryAt, (await ask()).retryAt], [NOW + 60000, NOW + 60000]);
  assert.equal(calls.length, 1);
  t.mock.timers.setTime(NOW + 60001);
  await ask();
  assert.equal(calls.length, 2);
});

test('city grid: over the daily limit, measured airport weather takes over, without a rain forecast', async (t) => {
  const now = Date.now();
  const calls = network(t, {
    'api.open-meteo.com': () =>
      new Response('{"error":true,"reason":"Daily API request limit exceeded. Please try again tomorrow."}', {
        status: 429,
      }),
    'aviationweather.gov': () =>
      CITIES.slice(1).map((c) => report({ icaoId: c.icao, lat: c.lat, lon: c.lng, obsTime: minutesAgo(30, now) })),
  });
  await fetchCityWeather();
  const events = await fetchCityWeather();
  assert.equal(events.length, CITIES.length - 1, 'a city without a report is left out');
  assert.ok(
    events.every(
      (e) => e.type === 'weather' && e.tag === 'REAL_LIVE' && !e.isSimulated && e.source.includes('Airport'),
    ),
  );
  assert.equal(calls.filter((url) => url.includes('api.open-meteo.com')).length, 1);
});
