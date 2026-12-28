import { test } from 'node:test'
import assert from 'node:assert/strict'
import { phaseOf, skyOf, subsolarPoint, sunAltitude, sunTimes, weatherKind } from '../src/lib/sky.js'
import { nowIndexOf, placeTime, ticksFor } from '../src/lib/hours.js'
import { isLand } from '../src/lib/landMask.js'

const JAIPUR = [26.9124, 75.7873]
const at = (iso) => Date.parse(iso)
const near = (ms, iso, minutes = 4) =>
  assert.ok(Math.abs(ms - at(iso)) < minutes * 60_000, `${new Date(ms).toISOString()} is not near ${iso}`)

test('sunrise and sunset match the almanac', () => {
  const jaipur = sunTimes(...JAIPUR, at('2026-12-23T06:00:00Z'))
  near(jaipur.sunrise, '2026-12-23T01:42:00Z')
  near(jaipur.sunset, '2026-12-23T12:08:00Z')
  const london = sunTimes(51.5074, -0.1278, at('2026-06-21T12:00:00Z'))
  near(london.sunrise, '2026-06-21T03:43:00Z')
  near(london.sunset, '2026-06-21T20:21:00Z')
  assert.equal(sunTimes(78.2, 15.6, at('2026-12-23T12:00:00Z')), null, 'polar night has no sunrise')
})

test('the sky follows the sun and the weather', () => {
  assert.ok(sunAltitude(...JAIPUR, at('2026-12-23T06:55:00Z')) > 38)
  assert.equal(phaseOf(...JAIPUR, at('2026-12-23T06:55:00Z')), 'day')
  assert.equal(phaseOf(...JAIPUR, at('2026-12-23T18:30:00Z')), 'night')
  assert.equal(phaseOf(...JAIPUR, at('2026-12-23T01:42:00Z')), 'dawn')
  assert.equal(phaseOf(...JAIPUR, at('2026-12-23T12:08:00Z')), 'dusk')
  assert.deepEqual([0, 3, 45, 63, 75, 95, undefined].map(weatherKind), [
    'clear',
    'cloud',
    'fog',
    'rain',
    'snow',
    'storm',
    weatherKind(null),
  ])
  const sky = skyOf({ lat: JAIPUR[0], lng: JAIPUR[1], code: 63, ms: at('2026-12-23T18:30:00Z') })
  assert.equal(sky.kind, 'rain')
  assert.equal(sky.colors.length, 3)
})

test("hours: the place's own clock, the current hour, round axis ticks", () => {
  assert.equal(
    placeTime('2026-12-23T18:30:00Z', 19800, { hour: 'numeric', hourCycle: 'h23' })
      .replace(/^24$/, '00')
      .padStart(2, '0'),
    '00',
  )
  const hours = ['2026-01-01T00:00:00Z', '2026-01-01T01:00:00Z', '2026-01-01T02:00:00Z'].map((time) => ({ at: time }))
  assert.equal(nowIndexOf(hours, at('2026-01-01T01:40:00Z')), 1)
  const ticks = ticksFor(11, 26)
  assert.ok(ticks[0] <= 11 && ticks[ticks.length - 1] >= 26 && ticks.length >= 2)
})

test('the dotted globe has land where there is land', () => {
  for (const [name, lat, lng] of [
    ['Jaipur', ...JAIPUR],
    ['Sahara', 23, 10],
    ['Brazil', -10, -52],
    ['Australia', -25, 134],
    ['Siberia', 62, 100],
  ])
    assert.equal(isLand(lat, lng), true, name)
  for (const [name, lat, lng] of [
    ['Atlantic', 30, -40],
    ['Pacific', 0, -140],
    ['Indian Ocean', -25, 80],
  ])
    assert.equal(isLand(lat, lng), false, name)
})

test('the sun stands over the subsolar point, and on the other side it is midnight', () => {
  for (const iso of ['2026-03-20T12:00:00Z', '2026-06-21T03:20:00Z', '2026-12-23T17:30:00Z']) {
    const ms = Date.parse(iso)
    const { lat, lng } = subsolarPoint(ms)
    assert.ok(lng >= -180 && lng <= 180)
    assert.ok(sunAltitude(lat, lng, ms) > 89.5, `${iso}: ${sunAltitude(lat, lng, ms)}`)
    assert.ok(sunAltitude(-lat, lng > 0 ? lng - 180 : lng + 180, ms) < -89.5)
  }
  assert.ok(Math.abs(subsolarPoint(Date.parse('2026-06-21T12:00:00Z')).lat - 23.44) < 0.1)
})
