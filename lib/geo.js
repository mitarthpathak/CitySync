'use strict';

// Amer Fort, Jaipur. Center of the "local" scope and of the simulated Amer feed.
const AMER = Object.freeze({ lat: 26.9855, lng: 75.8513 });
// Amity University Rajasthan campus, NH-11C Kant Kalwar - ~5 km north of Achrol town.
// A second fully-detailed local point (not the default), reached via the location selector.
const ACHROL = Object.freeze({ lat: 27.1764, lng: 75.9568 });
const LOCAL_RADIUS_KM = 15;

// Origins that the single-point local adapters (mappls, bhuvan) loop over, each producing
// its own set of events. Add a third here if another named local point needs the same depth.
const LOCAL_POINTS = Object.freeze([
  { id: 'amer', label: 'Amer', ...AMER },
  { id: 'achrol', label: 'Achrol / Amity University', ...ACHROL },
]);

const EARTH_RADIUS_KM = 6371;
const KM_PER_DEGREE_LAT = 111.32;

const toRad = (deg) => (deg * Math.PI) / 180;
const round = (n, places) => Number(n.toFixed(places));

/** Great-circle distance in km between two lat/lng points. */
function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** True when the event lies within `km` of `center`. */
function isWithinKm(event, center, km) {
  return haversineKm(center.lat, center.lng, event.lat, event.lng) <= km;
}

/** Random point uniformly distributed inside a disc of `maxKm` around `center`. */
function scatterAround(center, maxKm, random = Math.random) {
  const distanceKm = maxKm * Math.sqrt(random());
  const bearing = random() * 2 * Math.PI;
  const dLat = (distanceKm * Math.cos(bearing)) / KM_PER_DEGREE_LAT;
  const dLng = (distanceKm * Math.sin(bearing)) / (KM_PER_DEGREE_LAT * Math.cos(toRad(center.lat)));
  return { lat: round(center.lat + dLat, 6), lng: round(center.lng + dLng, 6) };
}

/** Ray-cast test: is (lat, lng) inside a ring of [lng, lat] pairs? */
function ringContains(ring, lat, lng) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True when (lat, lng) is inside a GeoJSON Polygon / MultiPolygon (holes respected). */
function geometryContains(geometry, lat, lng) {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.some(([outer, ...holes]) => outer && ringContains(outer, lat, lng) && !holes.some((h) => ringContains(h, lat, lng)));
}

/** Most severe first, nearest first among equals: the order a person would want to hear them in. */
function byRiskThenDistance(events, center) {
  const km = (e) => haversineKm(center.lat, center.lng, e.lat, e.lng);
  return [...events].sort((a, b) => b.severity - a.severity || km(a) - km(b));
}

module.exports = { byRiskThenDistance, AMER, ACHROL, LOCAL_POINTS, LOCAL_RADIUS_KM, haversineKm, isWithinKm, scatterAround, geometryContains };
