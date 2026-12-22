'use strict';

const { makeEvent } = require('../lib/event');
const { istClock } = require('../lib/time');

// Static Jaipur context: industrial areas and visitor sites. Hand-placed reference points, not
// live observations - they carry the date the list was compiled, never "now", so they can't
// float to the top of a "latest signals" feed.
const COMPILED_AT = '2026-09-25T00:00:00Z';

const INDUSTRIAL = [
  ['VKIA industrial area', 27.029, 75.776],
  ['Sitapura industrial area', 26.783, 75.828],
  ['Kaladera industrial area', 27.417, 75.515],
  ['Kant Kalwar RIICO industrial area', 27.176, 75.957],
];
const POIS = [
  ['Amer Fort', 26.9855, 75.8513],
  ['Maota Lake', 26.9873, 75.8538],
  ['Jaigarh Fort', 26.9957, 75.8525],
  ['NH-11C Amer corridor', 26.999, 75.87],
  ['Achrol Fort', 27.133, 75.95],
  ['Amity University Rajasthan', 27.1764, 75.9568],
];

/** Rule-of-thumb visitor pressure (1 = an ordinary weekday midday) from the India-time clock. */
function visitorMultiplier({ hour, day }) {
  if (hour < 7 || hour >= 20) return 0.1;
  const weekend = day === 0 || day === 6 ? 1.3 : 1;
  return weekend * (hour >= 10 && hour <= 17 ? 1.25 : 0.65);
}

function fetchContext(nowMs = Date.now()) {
  const multiplier = Number(visitorMultiplier(istClock(nowMs)).toFixed(2));
  const level = multiplier >= 1.4 ? 'high' : multiplier >= 1 ? 'typical' : multiplier >= 0.5 ? 'light' : 'minimal';

  const industrial = INDUSTRIAL.map(([title, lat, lng]) => makeEvent({
    id: `industrial-${title}`,
    type: 'event',
    layer: 'industrial_context',
    tag: 'REAL_STATIC',
    title,
    lat,
    lng,
    timestamp: COMPILED_AT,
    severity: 1,
    source: 'CitySync static context',
    raw: { note: 'Industrial context only; not a pollution measurement.' },
  }));
  const pois = POIS.map(([name, lat, lng]) => makeEvent({
    id: `poi-${name}`,
    type: 'event',
    layer: 'pois',
    tag: 'ESTIMATED',
    sourceUrl: 'https://www.tourism.rajasthan.gov.in/',
    title: `${name}: ${level} visitor pressure (estimate)`,
    lat,
    lng,
    timestamp: new Date(Math.floor(nowMs / 3600000) * 3600000).toISOString(),
    severity: multiplier >= 1.4 ? 2 : 1,
    source: 'CitySync tourism heuristic',
    raw: { crowd_multiplier: multiplier, basis: 'time-of-day and weekend heuristic; not measured data.' },
  }));
  return [...industrial, ...pois];
}

module.exports = { fetchContext, visitorMultiplier };
