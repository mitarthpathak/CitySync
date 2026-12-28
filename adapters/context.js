'use strict';

const { makeEvent } = require('../lib/event');

// Static Jaipur context: industrial areas and landmarks. Hand-placed reference points, not live
// observations - they carry the date the list was compiled, never "now", so they can't float to the
// top of a "latest signals" feed. Monuments, with their opening hours, are in visitors.js.
const COMPILED_AT = '2026-09-25T00:00:00Z';

const INDUSTRIAL = [
  ['VKIA industrial area', 27.029, 75.776],
  ['Sitapura industrial area', 26.783, 75.828],
  ['Kaladera industrial area', 27.417, 75.515],
  ['Kant Kalwar RIICO industrial area', 27.176, 75.957],
];
const LANDMARKS = [
  ['Maota Lake', 26.9873, 75.8538],
  ['Achrol Fort', 27.133, 75.95],
  ['Amity University Rajasthan', 27.1764, 75.9568],
];

function fetchContext() {
  const point =
    (prefix, layer, note) =>
    ([title, lat, lng]) =>
      makeEvent({
        id: `${prefix}-${title}`,
        type: 'event',
        layer,
        tag: 'REAL_STATIC',
        title,
        lat,
        lng,
        timestamp: COMPILED_AT,
        severity: 1,
        source: 'CitySync static context',
        raw: { note },
      });
  return [
    ...INDUSTRIAL.map(
      point('industrial', 'industrial_context', 'Industrial context only; not a pollution measurement.'),
    ),
    ...LANDMARKS.map(point('poi', 'pois', 'Landmark, for orientation.')),
  ];
}

module.exports = { fetchContext };
