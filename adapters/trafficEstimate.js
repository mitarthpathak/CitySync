'use strict';

// Traffic on Jaipur's main roads, estimated. There is no free live feed for it: TomTom needs a key,
// and when one is set and answering, its measurements replace these (see lib/sources.js).
//
// The basis is the published rush-hour level for Jaipur, spread over the day by a typical curve, then
// adjusted for the day, the kind of road, and the rain or fog there is right now. It describes an
// ordinary hour, so it is always a range, always tagged ESTIMATED, and never above severity 2: it
// must not raise an alarm on its own.

const { makeEvent } = require('../lib/event');
const { AMER, haversineKm } = require('../lib/geo');
const { istClock, dayTypeOf } = require('../lib/time');
const { typicalRainMm } = require('../lib/weatherCodes');
const { ROADS } = require('../config/jaipur');
const { awaitWeather } = require('./pointConditions');
const { traffic: H } = require('../lib/heuristics');
const TROUBLE_SPOTS = require('../data/places.json');

const SLOT_MS = 10 * 60 * 1000;
const DAY_WORD = { work: 'working day', saturday: 'Saturday', off: 'day off' };

const floodProne = (road) => TROUBLE_SPOTS.some((p) => haversineKm(road.lat, road.lng, p.lat, p.lng) <= 1);

/** The curve holds the level in the middle of each hour; between two middles it is a straight line. */
function extraTimePct({ hour, minute }) {
  const position = (hour + minute / 60 + 23.5) % 24;
  const i = Math.floor(position);
  const [a, b] = [H.extraTimePct[i], H.extraTimePct[(i + 1) % 24]];
  return a + (b - a) * (position - i);
}

/** { pct, why } of speed lost to the weather on one road. */
function weatherSlowdown(current, road) {
  if (!current) return { pct: 0, why: null };
  const mm = current.precipMm ?? typicalRainMm(current.weatherCode);
  if (mm >= 0.2) {
    const level = mm >= 7.6 || (mm >= 2.5 && floodProne(road)) ? 'heavy' : mm >= 2.5 ? 'moderate' : 'light';
    return { pct: H.rainSlowdownPct[level], why: `rain (-${H.rainSlowdownPct[level]}% speed)` };
  }
  if ([45, 48].includes(current.weatherCode))
    return { pct: H.fogSlowdownPct, why: `fog (-${H.fogSlowdownPct}% speed)` };
  return { pct: 0, why: null };
}

const to5 = (n) => Math.max(0, Math.round(n / 5) * 5);

/** Pure: the estimate for every road at `nowMs`. `current` is the weather there, or null. */
function estimateTraffic(nowMs, current = null) {
  const slot = Math.floor(nowMs / SLOT_MS) * SLOT_MS;
  const clock = istClock(slot);
  const day = dayTypeOf(clock);

  return ROADS.map((road) => {
    const extra = extraTimePct(clock) * H.dayFactor[road.kind][day];
    const weather = weatherSlowdown(current, road);
    const slower = 100 * (1 - (100 / (100 + extra)) * (1 - weather.pct / 100));
    const [low, high] = [to5(slower - H.spreadPct), to5(slower + H.spreadPct)];
    const level = slower >= 42 ? 'heavy' : slower >= 28 ? 'moderate' : slower >= 15 ? 'light' : 'free-flowing';
    return makeEvent({
      id: `traffic-estimate-${road.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      type: 'traffic',
      layer: 'traffic',
      tag: 'ESTIMATED',
      title:
        level === 'free-flowing'
          ? `${road.name}: probably free-flowing (estimate)`
          : `${road.name}: ${level} traffic likely, ${low}–${high}% slower (estimate)`,
      lat: road.lat,
      lng: road.lng,
      timestamp: slot,
      severity: slower >= 28 ? 2 : 1,
      source: 'CitySync traffic estimate',
      sourceUrl: 'https://www.tomtom.com/traffic-index/city/jaipur/',
      raw: {
        road: road.name,
        level,
        congestionPct: to5(slower),
        range: `${low}–${high}% slower than an empty road`,
        based_on: [
          'published rush-hour levels for Jaipur (TomTom Traffic Index 2025)',
          `time of day, ${DAY_WORD[day]}`,
          weather.why ?? (current ? 'dry weather' : 'weather unknown'),
        ],
        note: 'An estimate for an ordinary hour like this one, not a measurement. Accidents, processions and closures are not in it.',
      },
    });
  });
}

/** For the scheduler: the estimate with the weather Amer has right now (cached; no extra request). */
async function fetchTrafficEstimate() {
  const weather = await awaitWeather(AMER.lat, AMER.lng);
  return estimateTraffic(Date.now(), weather?.current ?? null);
}

module.exports = { fetchTrafficEstimate, estimateTraffic };
