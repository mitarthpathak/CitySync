'use strict';

// Live mode with the whole network down: what is missing stays missing, and nothing is made up.

process.env.USE_MOCK = 'false';
process.env.GDELT_MIN_GAP_MS = '1';
process.env.EARTH_ENGINE_PROJECT = ''; // its client library has a network of its own
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { SOURCES } = require('../lib/sources');
const {
  startScheduler,
  stopScheduler,
  getEvents,
  getSourceReport,
  getSourcesApiReport,
  refresh,
  updates,
} = require('../lib/normalize');
const { event } = require('./helpers');

const heard = [];
let atStart;
before(async () => {
  mock.method(console, 'warn', () => {});
  mock.method(console, 'log', () => {});
  mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  const running = startScheduler();
  atStart = await getSourceReport();
  await running;
  updates.on('update', (u) => heard.push(u.source));
});
after(stopScheduler);

/** A source from the registry with a different adapter. */
const source = (key, run, over) => ({ ...SOURCES.find((s) => s.key === key), run, ...over });
const status = async (key) => (await getSourceReport()).sources[key];
const down = async () => {
  throw new Error('HTTP 503');
};

test('nothing simulated is served, whatever is down', async () => {
  const events = await getEvents();
  assert.ok(events.length > 100, 'bundled data is still there');
  assert.deepEqual(
    events.filter((e) => e.isSimulated || e.tag === 'SIMULATED' || e.layer === 'simulated'),
    [],
  );
  assert.ok(
    events.some((e) => e.type === 'traffic' && e.tag === 'ESTIMATED'),
    'and so are the estimates',
  );
  assert.ok(!SOURCES.some((s) => s.simulated), 'no demo source outside mock mode');
});

test('a source is "waiting" until it has answered, then "down"; an estimate never counts as live', async () => {
  assert.ok(atStart.waitingSources > 5 && atStart.liveSources === 0);
  const now = await getSourceReport();
  assert.deepEqual([now.waitingSources, now.liveSources], [0, 0]);
  assert.equal(now.sources.trafficEstimate.status, 'live');
  const rows = await getSourcesApiReport();
  assert.ok(rows.filter((r) => r.status === 'down').every((r) => r.lastError && !r.reason));
});

test('only news is announced: the same answer again, or a failure that changes nothing, is not', async () => {
  const quake = event({ type: 'earthquake' });
  heard.length = 0;
  await refresh(source('usgs', async () => [quake]));
  await refresh(source('usgs', async () => [quake]));
  await refresh(source('usgs', down));
  assert.deepEqual(heard, ['usgs']);
  await refresh(source('usgs', async () => [{ ...quake, severity: 4 }]));
  assert.deepEqual(heard, ['usgs', 'usgs']);
});

test('after a failure the last good data stays for a while, marked as old, and is then dropped', async () => {
  await refresh(source('usgs', async () => [event({ type: 'earthquake' })]));
  await refresh(source('usgs', down));
  const kept = await status('usgs');
  assert.deepEqual([kept.status, kept.stale, kept.count], ['live', true, 1]);
  await refresh(source('usgs', down, { graceMs: 0 }));
  const dropped = await status('usgs');
  assert.deepEqual([dropped.status, dropped.stale, dropped.count], ['down', false, 0]);
});

test('measured traffic replaces the estimate for as long as there is some', async () => {
  const traffic = async () => (await getEvents()).filter((e) => e.type === 'traffic').map((e) => e.tag);
  assert.ok((await traffic()).every((tag) => tag === 'ESTIMATED'));
  await refresh(source('tomtom', async () => [event({ type: 'traffic' })]));
  assert.deepEqual(await traffic(), ['REAL_LIVE']);
  await refresh(source('tomtom', down, { graceMs: 0 }));
  assert.ok((await traffic()).length > 1);
});
