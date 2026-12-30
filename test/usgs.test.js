'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fetchUsgs } = require('../adapters/usgs');

const quake = {
  id: 'example',
  properties: { place: 'Near Example Bay', time: Date.parse('2026-01-02T03:04:05Z'), mag: 4.5 },
  geometry: { coordinates: [-122.4, 37.8, 9.2] },
};

function mockFeed(t, payload) {
  t.mock.method(globalThis, 'fetch', async () => Response.json(payload));
}

test('USGS maps the place, time, coordinates, magnitude and depth', async (t) => {
  mockFeed(t, { features: [quake] });
  const events = await fetchUsgs();
  assert.equal(events.length, 1);
  const [event] = events;
  assert.equal(event.type, 'earthquake');
  assert.equal(event.title, 'Near Example Bay');
  assert.equal(event.timestamp, '2026-01-02T03:04:05.000Z');
  assert.equal(event.lat, 37.8);
  assert.equal(event.lng, -122.4);
  assert.deepEqual(event.raw, { magnitude: 4.5, depthKm: 9.2 });
});

test('USGS uses the magnitude when the place is missing', async (t) => {
  mockFeed(t, { features: [{ ...quake, properties: { time: quake.properties.time, mag: 4.5 } }] });
  const [event] = await fetchUsgs();
  assert.equal(event.title, 'Earthquake M4.5');
});

test('USGS treats missing magnitude as informational and classifies the thresholds', async (t) => {
  const magnitudes = [undefined, 2.9, 3, 3.9, 4, 4.9, 5];
  mockFeed(t, {
    features: magnitudes.map((mag, index) => ({
      ...quake,
      id: String(index),
      properties: { time: quake.properties.time, mag },
    })),
  });
  const events = await fetchUsgs();
  assert.equal(events[0].raw.magnitude, null);
  assert.equal(events[0].title, 'Earthquake');
  assert.deepEqual(
    events.map((event) => event.severity),
    [1, 2, 3, 3, 4, 4, 5],
  );
});

test('USGS skips a malformed feature and keeps both neighbors', async (t) => {
  mockFeed(t, { features: [quake, { geometry: null }, { ...quake, id: 'next' }] });
  const events = await fetchUsgs();
  assert.deepEqual(
    events.map((event) => event.id),
    ['usgs-example', 'usgs-next'],
  );
});

test('USGS rejects a payload without features', async (t) => {
  mockFeed(t, {});
  await assert.rejects(fetchUsgs(), /no "features" array/);
});
