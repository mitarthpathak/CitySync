import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { LAYERS, LOCAL_LAYERS, layerOf, layerStatuses, safeUrl, tagOf } from '../src/lib/layers.js'
import { isValidEvent } from '../src/lib/severity.js'
import { rawRows } from '../src/lib/rawFields.js'
import { scoreWards } from '../src/lib/scoreWards.js'
import { formatAgo } from '../src/lib/time.js'
import { chartCredit, emptyReason, isDrawable, readingText } from '../src/lib/hours.js'
import { incidentTile, rainTile, trafficTile } from '../src/app/areaTiles.js'
import { DEFAULT_RADIUS_KM, LOCATIONS, fromSearch, toLocation, toSearch } from '../src/config/locations.config.js'

const backend = createRequire(import.meta.url)('../../lib/event.js')
const event = {
  id: 'a',
  type: 'flood',
  title: 't',
  lat: 1,
  lng: 2,
  timestamp: '2026-01-01T00:00:00Z',
  severity: 3,
  source: 's',
  isSimulated: false,
  raw: {},
  layer: 'flood_forecast',
  tag: 'ESTIMATED',
}

test('the UI has a label for every backend layer, and accepts every backend event type', () => {
  const known = [...LAYERS, ...LOCAL_LAYERS].map((l) => l.id)
  for (const layer of backend.LAYERS) assert.ok(known.includes(layer), layer)
  for (const type of backend.EVENT_TYPES) assert.ok(isValidEvent({ ...event, type }), type)
})

test('real data on a local layer is never counted as simulated', () => {
  assert.equal(layerOf({ ...event, layer: 'transit' }), 'transit')
  assert.equal(layerOf({ type: 'news' }), 'news')
  assert.equal(tagOf({ ...event, tag: 'REAL_LIVE', isSimulated: true }), 'SIMULATED')
})

test('malformed events and unsafe links are refused', () => {
  for (const bad of [
    null,
    [],
    { ...event, lat: 100 },
    { ...event, severity: 2.5 },
    { ...event, raw: null },
    { ...event, type: '' },
  ])
    assert.equal(isValidEvent(bad), false)
  assert.equal(safeUrl('javascript:alert(1)'), null)
  assert.equal(safeUrl('https://a.b/'), 'https://a.b/')
})

test('raw fields: units on the value, geometry and empties left out', () => {
  const rows = rawRows({
    temperature_c: 21.456,
    peak_m3s: 12,
    route_geometry: [[[1, 2]]],
    nothing: null,
    us_aqi: 90,
    dump: Array(200).fill({ a: 1 }),
  })
  assert.deepEqual(
    rows.map((r) => `${r.label}: ${r.text}`),
    ['Temperature: 21.46 °C', 'Peak: 12 m³/s', 'US AQI: 90'],
  )
})

test('links round-trip a place and radius; broken ones are ignored', () => {
  const place = toLocation({
    lat: 48.85341,
    lng: 2.3488,
    label: 'Paris & co',
    admin: 'Île-de-France',
    region: 'Île-de-France, France',
  })
  assert.deepEqual(fromSearch(toSearch(place, 25)), { location: place, radiusKm: 25 })
  assert.deepEqual(fromSearch(toSearch(LOCATIONS[2], DEFAULT_RADIUS_KM)).location, LOCATIONS[2])
  for (const bad of ['', '?lat=1', '?lat=x&lng=2', '?lat=91&lng=2']) assert.equal(fromSearch(bad), null)
  assert.equal(fromSearch('?lat=1&lng=2&r=7').radiusKm, DEFAULT_RADIUS_KM)
})

test('ward scores: real signals only, weighted by people', () => {
  const wards = { type: 'FeatureCollection', features: ['1', '2', '3'].map((ward_id) => ({ properties: { ward_id } })) }
  const at = (ward_id, over) => ({ ...event, ward_id, ...over })
  const people = (ward_id, population) =>
    at(ward_id, { layer: 'exposure', tag: 'REAL_STATIC', severity: 1, raw: { population } })
  const [a, b, c] = scoreWards(wards, [
    people('1', 1000),
    people('2', 500),
    at('1', { severity: 4 }),
    at('2', { severity: 5, isSimulated: true, tag: 'SIMULATED' }),
  ]).features.map((f) => f.properties)
  assert.deepEqual([a.hazard, a.exposure, a.impact], [80, 100, 80])
  assert.deepEqual([b.hazard, b.exposure, b.impact], [0, 50, 0])
  assert.equal(c.population, 0)
})

test('relative times go both ways', () => {
  const at = (min) => formatAgo(new Date(Date.now() + min * 60000).toISOString())
  assert.deepEqual([at(-5), at(0), at(180), at(-3 * 1440)], ['5m ago', 'just now', 'in 3h', '3d ago'])
})

test('traffic tile: a measurement first, else the estimate for the nearest road, marked with "~"', () => {
  const road = (name, lat, raw, over) => ({
    ...event,
    id: name,
    type: 'traffic',
    layer: 'traffic',
    lat,
    lng: 75.8,
    title: name,
    raw: { road: name, ...raw },
    ...over,
  })
  const estimates = [road('far', 26.8, { congestionPct: 45 }), road('near', 26.98, { congestionPct: 10 })]
  const place = { lat: 26.99, lng: 75.8 }
  assert.deepEqual(
    [trafficTile(estimates, place)].map((t) => [t.value, t.sub]),
    [['~10%', 'near']],
  )
  const measured = [
    road('calm', 26.98, { current_speed_kmh: 45, free_flow_speed_kmh: 50 }, { tag: 'REAL_LIVE', severity: 1 }),
    road('jam', 26.8, { current_speed_kmh: 10, free_flow_speed_kmh: 50 }, { tag: 'REAL_LIVE', severity: 4 }),
  ]
  assert.equal(trafficTile([...estimates, ...measured], place).value, '80%')
  assert.equal(trafficTile([], place).value, '–')
})

const HOURS = (count, over) =>
  Array.from({ length: count }, (_, i) => ({
    at: new Date(Date.UTC(2026, 0, 1, i)).toISOString(),
    precipProbPct: null,
    weatherCode: null,
    ...over?.(i),
  }))

test('rain tile: percentages when every hour has one, else what falls, else nothing', () => {
  assert.equal(rainTile(HOURS(24, (i) => ({ precipProbPct: i * 5 }))).value, '55%')
  assert.equal(rainTile(HOURS(24, () => ({ precipProbPct: 0 }))).value, '0%')
  assert.deepEqual(
    rainTile(HOURS(24, (i) => ({ weatherCode: i < 3 ? 45 : 61 }))),
    { value: 'Rain', wetFrom: '2026-01-01T03:00:00.000Z' },
    'fog is not rain',
  )
  assert.equal(rainTile(HOURS(24, () => ({ weatherCode: 73 }))).value, 'Snow')
  assert.deepEqual(rainTile(HOURS(24, () => ({ weatherCode: 3 }))), { value: 'Dry', wetFrom: null })
  assert.equal(
    rainTile(HOURS(24, (i) => ({ weatherCode: 3, precipProbPct: i < 2 ? 4 : null }))).value,
    'Dry',
    'two percentages say nothing about the other hours',
  )
  assert.equal(rainTile(HOURS(24)).value, null)
  assert.equal(rainTile(HOURS(1, () => ({ weatherCode: 3 }))).value, null, 'one hour is no forecast')
})

test('incident tile: confirmed ones hide the simulated ones', () => {
  const incident = (over) => ({ ...event, type: 'civic', layer: 'alerts', ...over })
  assert.equal(
    incidentTile([incident({ isSimulated: true, title: 'demo', severity: 5 }), incident({ title: 'real' })]).sub,
    'real',
  )
  assert.equal(incidentTile([]).value, '0')
})

test('charts name their real source', () => {
  const credit = (past, ahead, source) => chartCredit({ weather: { sources: { past, ahead } }, air: { source } })
  assert.equal(credit('Open-Meteo', 'Open-Meteo', 'Open-Meteo'), 'Open-Meteo model')
  assert.equal(chartCredit({ weather: { sources: null }, air: {} }), 'Open-Meteo model', 'an older server names none')
  assert.equal(
    credit('Jaipur Airport', 'DWD forecast', 'Open-Meteo'),
    'Weather: Jaipur Airport, until now; then DWD forecast. Air quality: Open-Meteo model',
  )
  assert.equal(credit('Jaipur Airport', null, 'SILAM (FMI)'), 'Weather: Jaipur Airport. Air quality: SILAM (FMI) model')
  assert.equal(credit('Open-Meteo', 'Open-Meteo', 'SILAM (FMI)'), 'Weather: Open-Meteo. Air quality: SILAM (FMI) model')
})

test('charts without numbers: words for what is known, no claim about what is not', () => {
  const rain = { key: 'precipProbPct', unit: '%' }
  assert.deepEqual(
    [{ precipProbPct: 40.4 }, { weatherCode: 3 }, { weatherCode: 80 }, { weatherCode: null }].map((h) =>
      readingText(rain, h),
    ),
    ['40%', 'Dry', 'Rain', null],
  )
  assert.equal(readingText({ key: 'tempC', unit: '°C' }, { tempC: null, weatherCode: 3 }), null)
  const reason = (count, code) =>
    emptyReason(
      'precipProbPct',
      HOURS(count, (i) => ({ weatherCode: code(i) })),
      24,
      5.5 * 3600,
    )
  assert.match(
    reason(49, () => 3),
    /^No rain in the next 24 hours\./,
  )
  assert.match(
    reason(49, (i) => (i >= 30 ? 61 : 3)),
    /^Rain from \S+ \S+.*without percentages/,
  )
  assert.match(
    reason(49, () => 71),
    /^Snow now\./,
  )
  assert.doesNotMatch(
    reason(25, () => 3),
    /No rain/,
    'nothing is known after the running hour',
  )
  assert.equal(
    isDrawable(
      HOURS(49, (i) => ({ precipProbPct: i % 20 ? null : 3 })),
      'precipProbPct',
    ),
    false,
  )
  assert.equal(
    isDrawable(
      HOURS(49, () => ({ precipProbPct: 0 })),
      'precipProbPct',
    ),
    true,
  )
})

test('layer status: the best of its sources; an estimate is never shown as live', () => {
  const source = (layer, status, over) => ({ layer, status, ...over })
  assert.deepEqual(
    layerStatuses({
      a: source('traffic', 'live', { estimated: true }),
      b: source('traffic', 'disabled'),
      c: source('weather', 'down'),
      d: source('weather', 'live'),
      e: source('news', 'waiting'),
      f: source('news', 'down'),
      g: source('simulated', 'live', { simulated: true }),
      h: source('alerts', 'disabled'),
    }),
    { traffic: 'estimate', weather: 'live', news: 'waiting', simulated: 'mock' },
  )
})
