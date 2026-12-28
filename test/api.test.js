'use strict';

// The real server in mock mode: no network, every route.

process.env.USE_MOCK = 'true';
process.env.RATE_LIMIT_PER_MINUTE = '0';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../server');
const { startScheduler, stopScheduler } = require('../lib/normalize');
const { validateEvent } = require('../lib/event');
const { closeStreams } = require('../routes/stream');

let server;
let base;
before(async () => {
  await startScheduler();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  stopScheduler();
  closeStreams();
  server.closeAllConnections();
  server.close();
});
const get = async (path) => {
  const res = await fetch(base + path);
  return { status: res.status, headers: res.headers, body: await res.json() };
};

test('/events: valid events; filters narrow them', async () => {
  const { status, body } = await get('/events');
  assert.equal(status, 200);
  assert.ok(body.length > 10);
  for (const e of body) assert.equal(validateEvent(e), null);
  const severe = (await get('/events?minSeverity=4')).body;
  assert.ok(severe.length < body.length && severe.every((e) => e.severity >= 4));
  assert.equal((await get('/events?limit=3')).body.length, 3);
  assert.ok((await get('/events?layers=earthquakes')).body.every((e) => e.layer === 'earthquakes'));
});

test('/events: a wider local radius never shows less', async () => {
  const at = (r) => get(`/events?scope=local&radius=${r}`).then((r2) => r2.body.length);
  const [small, large] = [await at(3), await at(50)];
  assert.ok(small < large);
});

test("bad input is a 400 that names the problem, not someone else's data", async () => {
  for (const [query, word] of [
    ['scope=mars', 'scope'],
    ['layers=zzz', 'zzz'],
    ['scope=local&lat=5', 'together'],
    ['scope=local&lat=95&lng=0', 'lat'],
    ['scope=local&radius=999', 'radius'],
    ['minSeverity=9', 'minSeverity'],
  ]) {
    const { status, body } = await get(`/events?${query}`);
    assert.equal(status, 400, query);
    assert.ok(body.error.includes(word), body.error);
  }
});

test('/events.geojson is [lng, lat] GeoJSON', async () => {
  const { body, headers } = await get('/events.geojson?scope=local');
  assert.match(headers.get('content-type'), /geo\+json/);
  const [lng, lat] = body.features[0].geometry.coordinates;
  assert.ok(lng > 70 && lat < 30);
});

test('/api/local and /api/globe answer in the contract envelope', async () => {
  for (const path of ['/api/local?lat=26.9&lng=75.8', '/api/globe']) {
    const { body } = await get(path);
    for (const key of ['ok', 'generatedAt', 'source', 'tag', 'stale', 'confidence', 'data'])
      assert.ok(key in body, `${path} ${key}`);
    assert.equal(body.tag, 'ESTIMATED');
  }
  const { data } = (await get('/api/local')).body;
  assert.ok(data.pulse.method && data.brief.line && Array.isArray(data.insights));
});

test('/health and /api/sources agree, and leak no keys', async () => {
  const health = (await get('/health')).body;
  assert.equal(health.mode, 'mock');
  const rows = (await get('/api/sources')).body;
  assert.equal(rows.length, Object.keys(health.sources).length);
  assert.ok(rows.every((r) => !('key' in r) && typeof r.keyConfigured === 'boolean'));
});

test('unknown paths are JSON 404s; unchanged answers are 304s', async () => {
  assert.equal((await get('/api/nope')).status, 404);
  assert.equal((await get('/api/wards/nope')).status, 404);
  // node:http, because fetch() adds "Cache-Control: no-cache" to conditional requests
  const request = (headers) =>
    new Promise((resolve, reject) => {
      http
        .get(`${base}/events`, { headers }, (res) => {
          res.resume();
          res.on('end', () => resolve(res));
        })
        .on('error', reject);
    });
  const first = await request({});
  const again = await request({ 'If-None-Match': first.headers.etag, 'Cache-Control': 'max-age=0' });
  assert.equal(again.statusCode, 304);
});

test('/api/stream greets, then announces changed sources', async () => {
  const { updates } = require('../lib/normalize');
  const res = await fetch(`${base}/api/stream`);
  const reader = res.body.getReader();
  const read = async () => new TextDecoder().decode((await reader.read()).value);
  assert.match(await read(), /event: hello/);
  updates.emit('update', { version: 1, source: 'usgs', at: new Date().toISOString() });
  updates.emit('update', { version: 2, source: 'aq', at: new Date().toISOString() });
  const text = await read();
  assert.match(text, /event: update/);
  const { sources } = JSON.parse(/data: (.*)/.exec(text)[1]);
  assert.ok(sources.includes('usgs') && sources.includes('aq'), 'updates close together arrive as one message');
  await reader.cancel();
});
