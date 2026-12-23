'use strict';

const fs = require('fs');
const path = require('path');
const { geometryContains } = require('./geo');

const WARDS_FILE = path.join(__dirname, '..', 'frontend', 'public', 'data', 'jaipur-wards.geojson');
const wards = JSON.parse(fs.readFileSync(WARDS_FILE, 'utf8'));
const byId = new Map(wards.features.map((f) => [f.properties.ward_id, f]));

/** The ward feature containing a point, or null outside every ward. */
const wardAt = (lat, lng) => wards.features.find((f) => geometryContains(f.geometry, lat, lng)) ?? null;
const getWard = (id) => byId.get(String(id)) ?? null;

module.exports = { wards, wardAt, getWard };
