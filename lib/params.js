'use strict';

// Query-string parsing shared by every route. Bad input is an explicit 400, never a silent
// fallback to some other place's data.

const { LAYERS } = require('./event');
const { AMER, LOCAL_RADIUS_KM } = require('./geo');

const MIN_RADIUS_KM = 1;
const MAX_RADIUS_KM = 100;

class BadRequest extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

const given = (v) => v !== undefined && v !== '';

function number(query, name, min, max) {
  const raw = query[name];
  const value = typeof raw === 'string' && !raw.trim() ? NaN : Number(raw);
  if (!Number.isFinite(value) || value < min || value > max)
    throw new BadRequest(`${name} must be a number between ${min} and ${max}`);
  return value;
}

/** { lat, lng } from the query, or Amer when neither is given. */
function parseCenter(query) {
  if (!given(query.lat) && !given(query.lng)) return { lat: AMER.lat, lng: AMER.lng };
  if (!given(query.lat) || !given(query.lng)) throw new BadRequest('lat and lng must be given together');
  return { lat: number(query, 'lat', -90, 90), lng: number(query, 'lng', -180, 180) };
}

const parseRadius = (query) =>
  given(query.radius) ? number(query, 'radius', MIN_RADIUS_KM, MAX_RADIUS_KM) : LOCAL_RADIUS_KM;

function parseScope(query) {
  const scope = String(query.scope ?? 'global').toLowerCase();
  if (!['global', 'local'].includes(scope)) throw new BadRequest('scope must be one of: global, local');
  return scope;
}

function parseLayers(query) {
  if (!given(query.layers)) return null;
  const layers = String(query.layers)
    .split(',')
    .map((l) => l.trim().toLowerCase())
    .filter(Boolean);
  if (!layers.length) return null;
  const unknown = layers.filter((l) => !LAYERS.includes(l));
  if (unknown.length) throw new BadRequest(`unknown layer(s): ${unknown.join(', ')}. Valid: ${LAYERS.join(', ')}`);
  return layers;
}

const parseMinSeverity = (query) => (given(query.minSeverity) ? number(query, 'minSeverity', 1, 5) : 1);
const parseLimit = (query) => (given(query.limit) ? Math.floor(number(query, 'limit', 1, 5000)) : Infinity);
const parseAdmin = (query) =>
  typeof query.admin === 'string' && query.admin.trim() ? query.admin.trim().slice(0, 80) : null;

module.exports = {
  BadRequest,
  parseCenter,
  parseRadius,
  parseScope,
  parseLayers,
  parseMinSeverity,
  parseLimit,
  parseAdmin,
};
