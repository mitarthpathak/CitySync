'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AMER, LOCAL_RADIUS_KM } = require('../lib/geo');
const {
  BadRequest,
  parseCenter,
  parseRadius,
  parseScope,
  parseLayers,
  parseMinSeverity,
  parseLimit,
  parseAdmin,
} = require('../lib/params');

function rejectsBadRequest(parse, query, message) {
  assert.throws(
    () => parse(query),
    (error) => {
      assert.ok(error instanceof BadRequest);
      assert.equal(error.status, 400);
      assert.match(error.message, message);
      return true;
    },
  );
}

test('BadRequest carries a client error status and the supplied message', () => {
  const error = new BadRequest('invalid parameter');
  assert.ok(error instanceof Error);
  assert.equal(error.status, 400);
  assert.equal(error.message, 'invalid parameter');
});

test('parseCenter: defaults to Amer, accepts coordinate extremes, rejects incomplete or invalid pairs', () => {
  assert.deepEqual(parseCenter({ lat: '0', lng: '0' }), { lat: 0, lng: 0 });
  assert.deepEqual(parseCenter({}), { lat: AMER.lat, lng: AMER.lng });
  assert.deepEqual(parseCenter({ lat: '', lng: '' }), { lat: AMER.lat, lng: AMER.lng });
  assert.deepEqual(parseCenter({ lat: '26.5', lng: '75.25' }), { lat: 26.5, lng: 75.25 });
  assert.deepEqual(parseCenter({ lat: '89.9', lng: '179.9' }), { lat: 89.9, lng: 179.9 });
  assert.deepEqual(parseCenter({ lat: '-90', lng: '-180' }), { lat: -90, lng: -180 });
  assert.deepEqual(parseCenter({ lat: '90', lng: '180' }), { lat: 90, lng: 180 });
  for (const query of [{ lat: '0' }, { lng: '0' }, { lat: '', lng: '10' }]) {
    rejectsBadRequest(parseCenter, query, /lat and lng must be given together/);
  }
  for (const lat of ['90.1', '-90.1', 'north', '  ']) {
    rejectsBadRequest(parseCenter, { lat, lng: '0' }, /lat must be a number/);
  }
  for (const lng of ['180.1', '-180.1', 'east', '\t']) {
    rejectsBadRequest(parseCenter, { lat: '0', lng }, /lng must be a number/);
  }
});

for (const [name, parse, key, min, max, fallback, normal] of [
  ['parseRadius', parseRadius, 'radius', 1, 100, LOCAL_RADIUS_KM, 12],
  ['parseMinSeverity', parseMinSeverity, 'minSeverity', 1, 5, 1, 3],
  ['parseLimit', parseLimit, 'limit', 1, 5000, Infinity, 25],
]) {
  test(`${name}: defaults, inclusively bounded numbers, and bad requests`, () => {
    assert.equal(parse({}), fallback);
    assert.equal(parse({ [key]: '' }), fallback);
    assert.equal(parse({ [key]: String(normal) }), normal);
    assert.equal(parse({ [key]: String(min + 1) }), min + 1);
    assert.equal(parse({ [key]: String(max - 1) }), max - 1);
    assert.equal(parse({ [key]: String(min) }), min);
    assert.equal(parse({ [key]: String(max) }), max);
    for (const value of [String(min - 0.01), String(max + 0.01), 'oops', 'Infinity']) {
      rejectsBadRequest(parse, { [key]: value }, new RegExp(`${key} must be a number`));
    }
  });
}

test('parseLimit: floors a valid fractional request limit', () => {
  assert.equal(parseLimit({ limit: '2.9' }), 2);
});

test('parseScope: normalizes case and rejects unknown scopes', () => {
  assert.equal(parseScope({}), 'global');
  assert.equal(parseScope({ scope: 'LOCAL' }), 'local');
  assert.equal(parseScope({ scope: 'global' }), 'global');
  for (const scope of ['', 'regional', '42']) {
    rejectsBadRequest(parseScope, { scope }, /scope must be one of/);
  }
});

test('parseLayers: normalizes valid selections, treats absent or empty lists as all layers, rejects unknown names', () => {
  assert.equal(parseLayers({}), null);
  assert.equal(parseLayers({ layers: '' }), null);
  assert.equal(parseLayers({ layers: ',' }), null);
  assert.equal(parseLayers({ layers: ' , , ' }), null);
  assert.deepEqual(parseLayers({ layers: ' WEATHER, , earthquakes ' }), ['weather', 'earthquakes']);
  rejectsBadRequest(parseLayers, { layers: 'weather,unknown' }, /unknown layer\(s\): unknown/);
  rejectsBadRequest(parseLayers, { layers: '123' }, /unknown layer\(s\): 123/);
});

test('parseAdmin: trims text, keeps the 80-character boundary, and ignores absent or non-string values', () => {
  assert.equal(parseAdmin({}), null);
  assert.equal(parseAdmin({ admin: '  Jaipur  ' }), 'Jaipur');
  assert.equal(parseAdmin({ admin: ' ' }), null);
  assert.equal(parseAdmin({ admin: 12 }), null);
  assert.equal(parseAdmin({ admin: 'x'.repeat(79) }), 'x'.repeat(79));
  assert.equal(parseAdmin({ admin: 'x'.repeat(80) }), 'x'.repeat(80));
  assert.equal(parseAdmin({ admin: 'x'.repeat(81) }), 'x'.repeat(80));
});
