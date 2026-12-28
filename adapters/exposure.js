'use strict';

// OSM facilities (hospitals, schools, bus stations, markets) counted per Jaipur ward. Reads
// the snapshot built by scripts/fetch-exposure.js; never calls Overpass itself.

const { makeEvent } = require('../lib/event');
const { readJson } = require('../lib/runtimeCache');
const { wardAt } = require('../lib/wards');

const FILE = 'jaipur-exposure.json';

function fetchExposure() {
  const snapshot = readJson(FILE);
  if (!snapshot.updatedAt) throw new Error('exposure cache has not been built yet');

  const groups = new Map();
  for (const f of snapshot.features ?? []) {
    const ward = wardAt(f.lat, f.lng);
    if (!ward) continue;
    const { ward_id: id, ward_name: name } = ward.properties;
    if (!groups.has(id))
      groups.set(id, {
        id,
        name,
        counts: { hospital: 0, school: 0, bus_station: 0, marketplace: 0 },
        lat: f.lat,
        lng: f.lng,
      });
    const g = groups.get(id);
    g.counts[f.kind] = (g.counts[f.kind] ?? 0) + 1;
  }

  return [...groups.values()].map((g) => {
    const total = Object.values(g.counts).reduce((a, b) => a + b, 0);
    return makeEvent({
      id: `exposure-${g.id}`,
      type: 'exposure',
      layer: 'exposure',
      tag: 'REAL_STATIC',
      sourceUrl: `https://www.openstreetmap.org/#map=15/${g.lat}/${g.lng}`,
      ward_id: g.id,
      title: `Exposure: ${total} ${total === 1 ? 'facility' : 'facilities'} in ${g.name}`,
      lat: g.lat,
      lng: g.lng,
      timestamp: snapshot.updatedAt,
      severity: 1,
      source: 'OpenStreetMap Overpass cache',
      raw: { ...g.counts, total, cached_at: snapshot.updatedAt },
    });
  });
}

module.exports = { fetchExposure };
