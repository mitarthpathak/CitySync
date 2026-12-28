'use strict';

// The estimates: plausible, always marked as estimates, and never loud enough to raise an alarm.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { estimateTraffic } = require('../adapters/trafficEstimate');
const { estimateVisitors } = require('../adapters/visitors');
const { waterLoad, severityOf } = require('../adapters/waterlogging');
const { ROADS, MONUMENTS } = require('../config/jaipur');
const { traffic, visitors } = require('../lib/heuristics');
const { HOUR } = require('./helpers');

const ist = (text) => Date.parse(`${text}+05:30`);
const RAIN = { tempC: 25, precipMm: 9, weatherCode: 65 };
const DRY = { tempC: 25, precipMm: 0, weatherCode: 0 };
const slowdown = (when, road, current = DRY) =>
  estimateTraffic(ist(when), current).find((e) => e.raw.road === road).raw.congestionPct;
const crowd = (when, name, current = DRY) =>
  estimateVisitors(ist(when), current).find((e) => e.type === 'crowd' && e.raw.place === name);

test('traffic: one estimate per road at any hour, never above "minor", never dressed up as measured', () => {
  const monday = ist('2026-12-21T00:00');
  for (let h = 0; h < 7 * 24; h += 1) {
    for (const weather of [null, DRY, RAIN]) {
      const events = estimateTraffic(monday + h * HOUR, weather);
      assert.equal(events.length, ROADS.length);
      for (const e of events) {
        assert.equal(e.tag, 'ESTIMATED');
        assert.ok(
          e.severity <= 2 && /estimate/.test(e.title) && e.raw.congestionPct >= 0 && e.raw.congestionPct < 80,
          e.title,
        );
      }
    }
  }
});

test('traffic: evening rush > noon > night; offices rest on Sunday, the fort does not; rain slows everyone', () => {
  const [rush, noon, night] = ['T18:30', 'T12:30', 'T03:00'].map((t) => slowdown(`2026-12-22${t}`, 'Tonk Road'));
  assert.ok(rush > noon && noon > night, `${rush} ${noon} ${night}`);
  assert.ok(slowdown('2026-12-20T18:30', 'Tonk Road') < rush);
  assert.ok(slowdown('2026-12-20T18:30', 'Amer Road') >= slowdown('2026-12-22T18:30', 'Amer Road'));
  assert.ok(slowdown('2026-12-22T18:30', 'Tonk Road', RAIN) > rush);
  // The published peak: 95% more travel time is 49% less speed.
  assert.ok(Math.abs(rush - 100 * (1 - 100 / (100 + Math.max(...traffic.extraTimePct)))) <= 5);
});

test('traffic: nothing changes within ten minutes, so nobody is told to reload', () => {
  assert.deepEqual(estimateTraffic(ist('2026-12-22T18:31'), DRY), estimateTraffic(ist('2026-12-22T18:39'), DRY));
});

test('visitors: a closed gate is a published fact, an open one gets an estimate', () => {
  const [early, open, evening] = ['T07:00', 'T13:00', 'T18:30'].map((t) => crowd(`2026-12-22${t}`, 'Amber Fort'));
  assert.deepEqual([early.tag, early.title], ['REAL_STATIC', 'Amber Fort: closed now, opens at 9 AM']);
  assert.match(evening.title, /closed now, opens tomorrow at 9 AM/);
  assert.equal(open.tag, 'ESTIMATED');
  assert.match(open.title, /probably .* \(estimate\)/);
  assert.match(crowd('2026-12-22T18:00', 'Albert Hall Museum').title, /opens at 7 PM/, 'between two sessions');
});

test('visitors: Christmas beats a December weekday, winter beats May, heat and rain keep people away', () => {
  const busy = (...args) => crowd(...args).raw.busyPct;
  assert.ok(busy('2026-12-25T13:00', 'Amber Fort') > busy('2026-12-22T13:00', 'Amber Fort'));
  assert.ok(busy('2026-12-22T13:00', 'Amber Fort') > busy('2026-05-19T13:00', 'Amber Fort'));
  assert.ok(busy('2026-05-19T13:00', 'Amber Fort') > busy('2026-05-19T13:00', 'Amber Fort', { ...DRY, tempC: 43 }));
  assert.ok(busy('2026-12-22T13:00', 'Amber Fort') > busy('2026-12-22T13:00', 'Amber Fort', RAIN));
});

test('visitors: every monument is listed all year round, and never above "minor"', () => {
  for (let day = 0; day < 366; day += 5) {
    for (const time of [6, 9, 13, 16.5, 20]) {
      const events = estimateVisitors(ist('2026-01-01T00:00') + (day * 24 + time) * HOUR);
      const crowds = events.filter((e) => e.type === 'crowd');
      assert.equal(crowds.length, MONUMENTS.length);
      assert.ok(events.every((e) => e.severity <= 2 && !e.isSimulated && ['ESTIMATED', 'REAL_STATIC'].includes(e.tag)));
      assert.ok(crowds.every((e) => !e.raw.open || (e.raw.busyPct >= 0 && e.raw.busyPct <= 100)));
    }
  }
  assert.equal(visitors.monthFactor.length, 12);
});

test("waterlogging: yesterday's rain fades, tomorrow's counts by its chance, a dry week is no risk", () => {
  const now = ist('2026-07-15T12:00');
  const load = (...hours) =>
    waterLoad(
      hours.map(([k, mm, probPct = null]) => ({ at: now + k * HOUR, mm, probPct })),
      now,
    );
  assert.equal(load([0, 20]).score, 100);
  assert.equal(load([-8, 20]).score, 50, 'half after eight hours');
  assert.equal(load([-60, 200]).score, 0, 'forgotten after two days');
  assert.equal(load([1, 20, 50]).score, 50, 'a 50% chance counts half');
  assert.equal(load([5, 20, 100]).score, 0, 'too far ahead');
  assert.deepEqual([0, 10, 35, 70].map(severityOf), [1, 2, 3, 4]);
  assert.equal(load().probPct, null, 'no forecast is not a 0% chance');
});
