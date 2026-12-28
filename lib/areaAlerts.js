'use strict';

// Which official alerts matter for a point? Three honest answers:
//   covering   the point is inside the warning's own polygon (WMO), or the alert was issued for
//              the state the point is in (SACHET publishes no polygons)
//   regional   issued within a few hundred km, coverage of this point unknown
// Alerts with a polygon that does NOT contain the point are left out entirely.

const { haversineKm } = require('./geo');
const { alertCovers } = require('./alertAreas');
const { insights: H } = require('./heuristics');

const same = (a, b) => Boolean(a && b) && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * @param {object[]} events  all events (alerts sit at state centroids, far outside a 15 km radius)
 * @param {{lat:number,lng:number}} center
 * @param {string|null} admin  state / province name of the point, when the client knows it
 */
function alertsForPoint(events, center, admin = null) {
  const covering = [];
  const regional = [];
  for (const e of events) {
    if (e.type !== 'alert' || e.isSimulated) continue;
    const distanceKm = Math.round(haversineKm(center.lat, center.lng, e.lat, e.lng));
    const covers = alertCovers(e.id, center);
    if (covers === true) covering.push({ event: e, distanceKm, basis: 'inside the warned area' });
    else if (covers === false) continue;
    else if (same(e.raw.state, admin))
      covering.push({ event: e, distanceKm, basis: `issued for ${e.raw.state}: check the listed districts` });
    else if (admin && e.raw.state)
      continue; // both states known, and they differ
    else if (distanceKm <= H.regionalAlertKm)
      regional.push({ event: e, distanceKm, basis: `${distanceKm} km away, coverage not confirmed` });
  }
  const order = (a, b) => b.event.severity - a.event.severity || a.distanceKm - b.distanceKm;
  return { covering: covering.sort(order), regional: regional.sort(order) };
}

module.exports = { alertsForPoint };
