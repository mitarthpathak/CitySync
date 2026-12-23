'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../lib/config');
const { createPointCache } = require('../lib/pointCache');
const { nextDelay } = require('../lib/normalize');
const { rateLimit } = require('../lib/rateLimit');
const { fetchFlood } = require('../adapters/flood');

config.useMock = false;
const tick = () => new Promise((r) => setImmediate(r));

test('point cache: pending first, shared by neighbours, keeps the last good value', async () => {
  let calls = 0;
  const cache = createPointCache({ name: 't', ttlMs: 60000, fetchPoint: async () => { calls += 1; return { n: calls }; } });
  assert.equal(cache.read(10, 10).pending, true);
  await tick();
  assert.deepEqual(cache.read(10.001, 10.001).data, { n: 1 });
  assert.equal(calls, 1);
});

test('point cache: a failure is reported and not retried at once', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let calls = 0;
  const cache = createPointCache({ name: 't', ttlMs: 60000, fetchPoint: async () => { calls += 1; throw new Error('HTTP 429'); } });
  cache.read(1, 1);
  await tick();
  const after = cache.read(1, 1);
  assert.equal(after.error, 'HTTP 429');
  assert.equal(after.pending, false);
  assert.equal(calls, 1);
});

test('back-off: doubles after each failure, up to a ceiling', () => {
  const source = { ttlMs: 10 * 60000 };
  const delays = [0, 1, 2, 3, 20].map((f) => nextDelay(source, f));
  assert.equal(delays[0], source.ttlMs);
  assert.ok(delays[1] < delays[2] && delays[2] < delays[3]);
  assert.equal(delays[4], Math.max(source.ttlMs, config.maxRetryMs));
});

test('rate limit: allows the burst, then answers 429 with Retry-After; 0 turns it off', () => {
  const run = (mw, ip) => {
    const res = { headers: {}, set(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json() {} };
    let passed = false;
    mw({ ip }, res, () => { passed = true; });
    return { passed, res };
  };
  const mw = rateLimit(3);
  assert.deepEqual([1, 2, 3].map(() => run(mw, 'a').passed), [true, true, true]);
  const blocked = run(mw, 'a');
  assert.equal(blocked.res.code, 429);
  assert.ok(Number(blocked.res.headers['Retry-After']) > 0);
  assert.equal(run(mw, 'b').passed, true);
  assert.equal(run(rateLimit(0), 'a').passed, true);
});

test('flood: a trickle doubling is not a flood; a river doubling is; far-off peaks are capped', async (t) => {
  const { pastDays } = config.flood;
  let series;
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ daily: { time: series.map((_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`), river_discharge: series } })));
  const past = (q) => Array(pastDays).fill(q);
  series = [...past(0.4), 0.4, 4];
  assert.deepEqual(await fetchFlood(), []);
  series = [...past(1000), 1000, 3500];
  assert.equal((await fetchFlood())[0].severity, 5);
  series = [...past(1000), ...Array(15).fill(1000), 3500];
  assert.equal((await fetchFlood())[0].severity, 3);
});
