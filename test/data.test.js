'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateEvent, makeEvent, LAYERS } = require('../lib/event');
const { geometryContains, haversineKm } = require('../lib/geo');
const { openMeteoHoursToMs, istClock, dayTypeOf, clockLabel, utcOffsetOf } = require('../lib/time');
const { classifyHazard } = require('../lib/hazards');
const { wardAt, wards } = require('../lib/wards');
const { nearestPlace } = require('../lib/gazetteer');
const { SOURCES } = require('../lib/sources');
const { parseFeed, parseCap } = require('../adapters/sachet');
const { parseWeather, parseAir, fromNow } = require('../adapters/pointConditions');
const { event } = require('./helpers');

test('event schema: accepts a good event, rejects broken ones', () => {
  const good = event();
  assert.equal(validateEvent(good), null);
  assert.equal(makeEvent({ ...good, severity: 9 }).severity, 5, 'severity is clamped');
  assert.equal(makeEvent({ ...good, isSimulated: true, tag: 'REAL_LIVE' }).tag, 'SIMULATED');
  for (const bad of [{ lat: 91 }, { type: 'nope' }, { title: '' }, { timestamp: 'soon' }, { layer: 'nope' }]) {
    assert.throws(() => makeEvent({ ...good, ...bad }), JSON.stringify(bad));
  }
});

test('every source feeds a layer the schema knows', () => {
  for (const s of SOURCES) assert.ok(LAYERS.includes(s.layer), `${s.key}: ${s.layer}`);
  assert.equal(new Set(SOURCES.map((s) => s.key)).size, SOURCES.length);
});

test('geometry: holes are outside', () => {
  const ring = (a, b) => [
    [a, a],
    [b, a],
    [b, b],
    [a, b],
    [a, a],
  ];
  const donut = { type: 'Polygon', coordinates: [ring(0, 10), ring(4, 6)] };
  assert.equal(geometryContains(donut, 2, 2), true);
  assert.equal(geometryContains(donut, 5, 5), false);
  assert.equal(geometryContains(donut, 11, 5), false);
});

test('wards: a point in ward 1 is found, the sea is in none', () => {
  assert.equal(wards.features.length, 152);
  assert.equal(wardAt(27.02042, 75.74875).properties.ward_id, '1');
  assert.equal(wardAt(0, 0) ?? null, null);
});

test('time: local Open-Meteo hours become real instants', () => {
  assert.deepEqual(openMeteoHoursToMs(['2026-07-01T05:30'], 19800), [Date.parse('2026-07-01T00:00Z')]);
  assert.equal(istClock(Date.parse('2026-07-01T20:00Z')).hour, 1);
});

test('time: kind of day and clock labels in India', () => {
  const kind = (date) => dayTypeOf(istClock(Date.parse(`${date}T00:30+05:30`)));
  assert.deepEqual(['2026-12-21', '2026-12-19', '2026-12-20', '2026-12-25'].map(kind), [
    'work',
    'saturday',
    'off',
    'off',
  ]);
  assert.deepEqual([0, 9, 9.5, 12, 21.5].map(clockLabel), ['12 AM', '9 AM', '9:30 AM', '12 PM', '9:30 PM']);
});

test('time: the clock at a point, from whichever service knows it, else from the map', () => {
  const at = (weather, air, lat, lng) => utcOffsetOf({ weather: { data: weather }, air: { data: air } }, { lat, lng });
  assert.equal(at({ utcOffsetSeconds: 0 }, { utcOffsetSeconds: 3600 }, 51, 0), 0);
  assert.equal(at({ utcOffsetSeconds: null }, { utcOffsetSeconds: 3600 }, 51, 0), 3600);
  assert.equal(at(null, null, 26.9, 75.8), 19800);
  assert.equal(at(null, null, 40.7, -74), -5 * 3600);
});

test('hazard names in several languages map to one vocabulary', () => {
  const cases = {
    'Yellow Fog warning': 'fog',
    'NEIGE ET VERGLAS': 'ice',
    'Aviso de vientos de nivel amarillo': 'wind',
    'VENT VIOLENT': 'wind',
    'Forest fire danger': 'wildfire',
    Coastalevent: 'coastal',
    'Other severe event': 'other',
  };
  for (const [text, kind] of Object.entries(cases)) assert.equal(classifyHazard(text).kind, kind, text);
});

test('sachet: RSS items and CAP documents parse; an unrelated page yields nothing', () => {
  const rss =
    '<rss><channel><item><title>Dense Fog</title><link>https://x/cap?id=1</link><guid>1</guid><author>a (IMD)</author><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
  assert.equal(parseFeed(rss)[0].title, 'Dense Fog');
  assert.deepEqual(parseFeed('<html><body>maintenance</body></html>'), []);
  const cap = parseCap(
    '<cap:alert><cap:identifier>1</cap:identifier><cap:info><cap:language>hi</cap:language><cap:event>X</cap:event></cap:info><cap:info><cap:language>en-IN</cap:language><cap:event>Fog</cap:event></cap:info></cap:alert>',
  );
  assert.equal(cap.event, 'Fog');
  assert.throws(() => parseCap('<html></html>'));
});

test('point conditions: unix times, missing values stay null, fromNow starts at the current hour', () => {
  const hour = Math.floor(Date.now() / 3600000) * 3600;
  const w = parseWeather({
    utc_offset_seconds: 0,
    current: { time: hour, temperature_2m: 3, weather_code: 0 },
    hourly: { time: [hour - 3600, hour, hour + 3600], temperature_2m: [1, null, 3] },
  });
  assert.deepEqual(
    w.hours.map((h) => h.tempC),
    [1, null, 3],
  );
  assert.equal(fromNow(w.hours).length, 2);
  assert.equal(parseAir({ hourly: { time: [hour], us_aqi: [55] }, current: {} }).current, null);
  assert.throws(() => parseWeather({}));
});

test('rivers: every corrected model cell stays next to its city', () => {
  const { world, jaipur } = require('../config/river-points');
  for (const p of [...world, ...jaipur])
    if (p.cell) assert.ok(haversineKm(p.lat, p.lng, p.cell.lat, p.cell.lng) < 20, p.name);
});

test('nearest place reads naturally', () => {
  assert.equal(nearestPlace(28.6139, 77.209).name, 'Delhi');
  assert.match(nearestPlace(0, -140).name, /^\d+ km from /);
});
