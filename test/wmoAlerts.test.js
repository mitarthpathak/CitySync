'use strict';

const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const { alertCovers } = require('../lib/alertAreas');
const population = require('../lib/areaPopulation');

// The adapter captures these functions on import. Keep the synthetic feed offline.
mock.method(population, 'cachedPopulation', () => null);
mock.method(population, 'fillPopulations', async () => 0);
const { fetchWmoAlerts } = require('../adapters/wmoAlerts');

function polygon([w, s, e, n]) {
  const ring = [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
    [w, s],
  ];
  return {
    bbox: [w, s, e, n],
    properties: { cn: 'ru-test', event: 'Snow', sent: '2026-01-02T03:04:05Z' },
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

test('WMO groups both sides of the date line without moving the covered areas', async (t) => {
  const features = [polygon([179, 65, 180, 67]), polygon([-180, 65, -179, 67])];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ features }));
  const markers = [];
  for (let i = 0; i < 2; i++) {
    const events = await fetchWmoAlerts();
    assert.equal(events.length, 1);
    const [event] = events;
    assert.equal(event.raw.polygonCount, 2);
    assert.equal(event.lat, 66);
    assert.equal(Math.abs(event.lng), 180);
    assert.equal(alertCovers(event.id, { lat: 66, lng: 179.5 }), true);
    assert.equal(alertCovers(event.id, { lat: 66, lng: -179.5 }), true);
    assert.equal(alertCovers(event.id, { lat: 66, lng: 0 }), false);
    markers.push(event.lng);
    features.reverse();
  }
  assert.equal(markers[0], markers[1]);
});

test('WMO keeps the usual bounds centre for a group crossing Greenwich', async (t) => {
  const features = [polygon([-4, 51, 0, 54]), polygon([0, 52, 2, 55])];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ features }));
  const [event] = await fetchWmoAlerts();
  assert.equal(event.lat, 53);
  assert.equal(event.lng, -1);
});

test('WMO centres the full longitude span, including overlapping boxes', async (t) => {
  const features = [polygon([170, 61, 180, 67]), polygon([173, 64, 174, 66]), polygon([-180, 63, -176, 65])];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ features }));
  const [event] = await fetchWmoAlerts();
  assert.equal(event.lng, 177);
  assert.equal(event.lat, 64);
});
