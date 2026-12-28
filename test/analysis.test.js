'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JAIPUR, event, hoursAround, conditions, noAlerts, HOUR } = require('./helpers');
const { computePulse } = require('../lib/pulse');
const { buildInsights } = require('../lib/insights');
const { findHotspots } = require('../lib/hotspots');
const { alertsForPoint } = require('../lib/areaAlerts');
const { setAlertAreas } = require('../lib/alertAreas');
const { rainWindow } = require('../lib/rain');
const { composeBrief } = require('../lib/brief');
const { mergeHours } = require('../lib/area');

const alert = (over) => event({ type: 'alert', severity: 5, layer: 'alerts', ...over });
const pulse = (over) => computePulse({ events: [], conditions: conditions(), alerts: noAlerts, ...over });

test('pulse: simulated events never raise the score, and are reported as ignored', () => {
  const events = [
    event({ type: 'traffic', severity: 5, isSimulated: true, layer: 'simulated' }),
    event({ type: 'traffic', severity: 5, isSimulated: true, layer: 'traffic' }),
  ];
  const p = pulse({ events, conditions: conditions({ aqi: 20 }) });
  assert.equal(p.score, 0);
  assert.equal(p.level, 'Calm');
  assert.equal(p.simulatedIgnored, 2);
});

test('pulse: says it has no data instead of calling silence calm', () => {
  assert.equal(pulse().hasData, false);
  assert.equal(pulse({ conditions: conditions({ aqi: 20 }) }).hasData, true);
});

test('pulse: rises with severity, combines factors, never passes 100', () => {
  const score = (aqi) => pulse({ conditions: conditions({ aqi }) }).score;
  assert.ok(score(40) < score(120) && score(120) < score(180) && score(180) < score(350));
  const everything = pulse({
    conditions: conditions({ aqi: 400, weather: { feelsLikeC: 50, gustKmh: 120, weatherCode: 95 } }),
    alerts: { covering: [{ event: alert(), distanceKm: 0, basis: 'inside' }], regional: [] },
  });
  assert.equal(everything.level, 'Alert');
  assert.ok(everything.score > score(400) && everything.score <= 100);
  const points = everything.contributors.map((c) => c.points);
  assert.deepEqual(
    points,
    [...points].sort((a, b) => b - a),
  );
});

test('pulse: a ground station beats the model', () => {
  const station = event({ type: 'air_quality', layer: 'aqi_station', severity: 5, raw: { measured_aqi: 310 } });
  const [air] = pulse({ events: [station], conditions: conditions({ aqi: 90 }) }).contributors;
  assert.match(air.detail, /AQI 310.*ground station/);
  assert.equal(air.eventId, station.id);
});

test('insights: rain ahead over a known hotspot is linked, with openable evidence and hedged wording', () => {
  const now = Date.now();
  const hotspot = event({
    type: 'waterlogging',
    layer: 'waterlogging_risk',
    severity: 2,
    title: 'Possible waterlogging risk: JLN Marg, Jaipur',
  });
  const input = {
    events: [hotspot],
    center: JAIPUR,
    alerts: noAlerts,
    conditions: conditions({
      weather: {},
      hours: hoursAround(now, (k) => (k >= 2 && k <= 3 ? { precipProbPct: 80, precipMm: 3 } : {})),
    }),
  };
  const link = buildInsights(input).find((i) => i.id === 'rain-waterlogging');
  assert.match(link.title, /may/);
  assert.ok(link.evidence.some((e) => e.eventId === hotspot.id));
  assert.equal(buildInsights({ ...input, events: [{ ...hotspot, isSimulated: true }] }).length, 0);
});

test('insights: nothing to say without coinciding signals', () => {
  assert.deepEqual(
    buildInsights({
      events: [],
      center: JAIPUR,
      alerts: noAlerts,
      conditions: conditions({ weather: {}, aqi: 30, hours: hoursAround(Date.now()) }),
    }),
    [],
  );
});

test('hotspots: need two independent kinds of real, serious signal', () => {
  const quake = event({ type: 'earthquake', severity: 4 });
  const flood = event({ type: 'flood', layer: 'flood_forecast', severity: 4, tag: 'ESTIMATED', lat: JAIPUR.lat + 0.5 });
  assert.equal(findHotspots([quake, event({ type: 'earthquake', severity: 5 })]).length, 0, 'one family');
  assert.equal(findHotspots([quake, { ...flood, isSimulated: true }]).length, 0, 'simulated');
  assert.equal(findHotspots([quake, { ...flood, severity: 2 }]).length, 0, 'minor');
  assert.equal(findHotspots([quake, { ...flood, lat: JAIPUR.lat + 5 }]).length, 0, 'far apart');
  const [spot] = findHotspots([quake, flood]);
  assert.deepEqual(spot.signals.map((s) => s.family).sort(), ['Earthquake', 'River forecast']);
});

test('hotspots: a country is only named when a known city is close', () => {
  const at = { lat: -40, lng: -120 }; // open Pacific
  const [spot] = findHotspots([event({ type: 'earthquake', severity: 5, ...at }), alert(at)]);
  assert.match(spot.place, /km from/);
  assert.equal(spot.country, null);
});

test('alerts: polygon, state name and distance each decide coverage', () => {
  const inside = alert({ id: 'in' });
  const outside = alert({ id: 'out' });
  const square = (x, y) => ({
    type: 'MultiPolygon',
    coordinates: [
      [
        [
          [x, y],
          [x + 1, y],
          [x + 1, y + 1],
          [x, y + 1],
          [x, y],
        ],
      ],
    ],
  });
  setAlertAreas([
    ['in', square(75.3, 26.4)],
    ['out', square(77, 28)],
  ]);
  const sameState = alert({ id: 's1', raw: { state: 'Rajasthan' } });
  const otherState = alert({ id: 's2', raw: { state: 'Haryana' } });
  const fake = alert({ id: 'in-sim', isSimulated: true });
  const all = [inside, outside, sameState, otherState, fake];

  const known = alertsForPoint(all, JAIPUR, 'rajasthan');
  assert.deepEqual(known.covering.map((a) => a.event.id).sort(), ['in', 's1']);
  assert.deepEqual(known.regional, []);
  const unknown = alertsForPoint(all, JAIPUR);
  assert.deepEqual(
    unknown.covering.map((a) => a.event.id),
    ['in'],
  );
  assert.deepEqual(unknown.regional.map((a) => a.event.id).sort(), ['s1', 's2']);
  setAlertAreas([]);
});

test("rain window: first contiguous spell, labelled in the place's own time", () => {
  const at = Date.parse('2026-07-01T10:00:00Z');
  const hours = hoursAround(at, (k) => (k === 2 || k === 3 ? { precipProbPct: 90, precipMm: 8 } : {})).slice(24);
  const w = rainWindow(hours, 5.5 * 3600, at);
  assert.equal(w.label, '5:30–7:30 PM');
  assert.equal(w.kind, 'heavy rain');
  assert.equal(w.startsNow, false);
  assert.equal(rainWindow(hoursAround(at).slice(24), 0, at), null);
});

test('brief: marks simulated items, and admits when the weather is missing', () => {
  const outage = event({
    type: 'civic',
    layer: 'simulated',
    isSimulated: true,
    severity: 3,
    title: 'Power outage in Kunda',
    raw: { category: 'power' },
  });
  const c = conditions({ aqi: 80 });
  c.weather.error = 'HTTP 429';
  const brief = composeBrief({ events: [outage], conditions: c, alerts: noAlerts, center: JAIPUR });
  assert.match(brief.line, /Weather data is unavailable/);
  assert.match(brief.line, /Power outage in Kunda \(simulated\)/);
  assert.ok(brief.now.some((i) => i.text === 'AQI 80'));
});

test('mergeHours: one ordered row per hour, either service may be missing', () => {
  const t = (k) => new Date(k * HOUR).toISOString();
  const rows = mergeHours(
    [{ at: t(2), tempC: 5, precipProbPct: 1, precipMm: 0 }],
    [
      { at: t(1), aqi: 9 },
      { at: t(2), aqi: 10 },
    ],
  );
  assert.deepEqual(
    rows.map((r) => [r.at, r.tempC, r.aqi]),
    [
      [t(1), null, 9],
      [t(2), 5, 10],
    ],
  );
});

test('mergeHours: weather in UTC hours and air quality on the half hour still give one row per hour', () => {
  const t = (k) => new Date(k * HOUR).toISOString();
  const rows = mergeHours(
    [1, 2].map((k) => ({ at: t(k), tempC: k })),
    [0.5, 1.5, 2.5].map((k) => ({ at: t(k), aqi: k * 100 })),
  );
  assert.deepEqual(
    rows.map((r) => [r.at, r.tempC, r.aqi]),
    [
      [t(1), 1, 100],
      [t(2), 2, 200],
    ],
  );
});

test('rain without numbers: the forecast says "rain", and nobody invents a percentage or calls it 0%', () => {
  const now = Date.now();
  const forecast = (code) =>
    conditions({
      weather: { precipMm: null },
      hours: hoursAround(now, (k) => ({
        precipProbPct: null,
        precipMm: null,
        weatherCode: k >= 2 && k <= 3 ? code : 3,
        label: 'x',
      })),
    });
  const wet = rainWindow(forecast(63).weather.data.hours.slice(24), 0, now);
  assert.deepEqual([wet.kind, wet.maxProbPct, wet.maxMmPerHour], ['rain', null, null]);
  assert.equal(rainWindow(forecast(3).weather.data.hours.slice(24), 0, now), null);
  const lineOf = (code) =>
    composeBrief({ events: [], conditions: forecast(code), alerts: noAlerts, center: JAIPUR }).line;
  assert.match(lineOf(63), /[Rr]ain likely/);
  for (const line of [lineOf(63), lineOf(3)]) assert.doesNotMatch(line, /%|null|NaN|undefined/);
});
