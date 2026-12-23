'use strict';

// Warning polygons by event id. An alert is ONE marker on the globe, but the question a person
// actually asks is "am I inside the warned area?" - this keeps the geometry server-side to
// answer it, without shipping megabytes of polygons to every client.

const { geometryContains } = require('./geo');

let areas = new Map(); // event id -> { bbox: [w, s, e, n], geometry }

function bboxOf(geometry) {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of geometry.coordinates) {
    for (const [x, y] of polygon[0]) {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  }
  return [w, s, e, n];
}

/** Replace the whole set (one refresh = one complete picture). entries: [eventId, MultiPolygon][] */
function setAlertAreas(entries) {
  areas = new Map(entries.map(([id, geometry]) => [id, { bbox: bboxOf(geometry), geometry }]));
}

/** true / false when the alert has a polygon, null when its area is unknown. */
function alertCovers(eventId, { lat, lng }) {
  const area = areas.get(eventId);
  if (!area) return null;
  const [w, s, e, n] = area.bbox;
  return lng >= w && lng <= e && lat >= s && lat <= n && geometryContains(area.geometry, lat, lng);
}

module.exports = { setAlertAreas, alertCovers };
