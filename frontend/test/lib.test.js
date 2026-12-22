import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { LAYERS, LOCAL_LAYERS, layerOf, safeUrl, tagOf } from '../src/lib/layers.js'
import { isValidEvent } from '../src/lib/severity.js'
import { rawRows } from '../src/lib/rawFields.js'
import { scoreWards } from '../src/lib/scoreWards.js'
import { formatAgo } from '../src/lib/time.js'
import { DEFAULT_RADIUS_KM, LOCATIONS, fromSearch, toLocation, toSearch } from '../src/config/locations.config.js'

const backend = createRequire(import.meta.url)('../../lib/event.js')
const event = { id: 'a', type: 'flood', title: 't', lat: 1, lng: 2, timestamp: '2026-01-01T00:00:00Z', severity: 3, source: 's', isSimulated: false, raw: {}, layer: 'flood_forecast', tag: 'ESTIMATED' }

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
  for (const bad of [null, [], { ...event, lat: 100 }, { ...event, severity: 2.5 }, { ...event, raw: null }, { ...event, type: '' }]) assert.equal(isValidEvent(bad), false)
  assert.equal(safeUrl('javascript:alert(1)'), null)
  assert.equal(safeUrl('https://a.b/'), 'https://a.b/')
})

test('raw fields: units on the value, geometry and empties left out', () => {
  const rows = rawRows({ temperature_c: 21.456, peak_m3s: 12, route_geometry: [[[1, 2]]], nothing: null, us_aqi: 90, dump: Array(200).fill({ a: 1 }) })
  assert.deepEqual(rows.map((r) => `${r.label}: ${r.text}`), ['Temperature: 21.46 °C', 'Peak: 12 m³/s', 'US AQI: 90'])
})

test('links round-trip a place and radius; broken ones are ignored', () => {
  const place = toLocation({ lat: 48.85341, lng: 2.3488, label: 'Paris & co', admin: 'Île-de-France', region: 'Île-de-France, France' })
  assert.deepEqual(fromSearch(toSearch(place, 25)), { location: place, radiusKm: 25 })
  assert.deepEqual(fromSearch(toSearch(LOCATIONS[2], DEFAULT_RADIUS_KM)).location, LOCATIONS[2])
  for (const bad of ['', '?lat=1', '?lat=x&lng=2', '?lat=91&lng=2']) assert.equal(fromSearch(bad), null)
  assert.equal(fromSearch('?lat=1&lng=2&r=7').radiusKm, DEFAULT_RADIUS_KM)
})

test('ward scores: real signals only, weighted by people', () => {
  const wards = { type: 'FeatureCollection', features: ['1', '2', '3'].map((ward_id) => ({ properties: { ward_id } })) }
  const at = (ward_id, over) => ({ ...event, ward_id, ...over })
  const people = (ward_id, population) => at(ward_id, { layer: 'exposure', tag: 'REAL_STATIC', severity: 1, raw: { population } })
  const [a, b, c] = scoreWards(wards, [people('1', 1000), people('2', 500), at('1', { severity: 4 }), at('2', { severity: 5, isSimulated: true, tag: 'SIMULATED' })]).features.map((f) => f.properties)
  assert.deepEqual([a.hazard, a.exposure, a.impact], [80, 100, 80])
  assert.deepEqual([b.hazard, b.exposure, b.impact], [0, 50, 0])
  assert.equal(c.population, 0)
})

test('relative times go both ways', () => {
  const at = (min) => formatAgo(new Date(Date.now() + min * 60000).toISOString())
  assert.deepEqual([at(-5), at(0), at(180), at(-3 * 1440)], ['5m ago', 'just now', 'in 3h', '3d ago'])
})
