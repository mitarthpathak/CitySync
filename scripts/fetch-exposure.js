'use strict';

// Builds the OSM facility snapshot for Jaipur + Achrol (Overpass, keyless). Never called from an
// HTTP route.
//   node scripts/fetch-exposure.js             -> data/jaipur-exposure.json   (committed seed)
//   node scripts/fetch-exposure.js --runtime   -> .cache/jaipur-exposure.json (used by the server)

const fs = require('fs');
const path = require('path');
const { writeJson, DATA_DIR } = require('../lib/runtimeCache');

const FILE = 'jaipur-exposure.json';
const BBOX = '26.72,75.65,27.22,76.02';
const QUERY = `[out:json][timeout:90];(nwr[amenity~"^(hospital|school|bus_station|marketplace)$"](${BBOX}););out center tags;`;

async function build() {
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    signal: AbortSignal.timeout(120000),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': 'CitySync/1.0 (exposure cache builder)',
    },
    body: `data=${encodeURIComponent(QUERY)}`,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const features = (data.elements ?? [])
    .map((e) => ({
      id: `osm-${e.type}-${e.id}`,
      lat: e.lat ?? e.center?.lat,
      lng: e.lon ?? e.center?.lon,
      kind: e.tags?.amenity,
      name: e.tags?.name ?? null,
    }))
    .filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lng));
  // Overpass answers 200 with no elements when it times out: that must not wipe a good snapshot.
  if (!features.length) throw new Error(`empty result${data.remark ? ` (${data.remark})` : ''}`);
  return { updatedAt: new Date().toISOString(), source: 'OpenStreetMap Overpass', features };
}

build()
  .then((snapshot) => {
    if (process.argv.includes('--runtime')) writeJson(FILE, snapshot);
    else fs.writeFileSync(path.join(DATA_DIR, FILE), JSON.stringify(snapshot, null, 2));
    console.log(`Cached ${snapshot.features.length} facilities`);
  })
  .catch((err) => console.warn(`Exposure cache unchanged: ${err.message}`));
