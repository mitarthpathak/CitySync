'use strict';

// Everything the Local view needs to know about one point, composed from the caches in one go:
// pulse, possible links, brief, conditions and the official alerts that apply. No network here.

const { getEvents, applyScope } = require('./normalize');
const { alertsForPoint } = require('./areaAlerts');
const { computePulse } = require('./pulse');
const { buildInsights } = require('./insights');
const { composeBrief } = require('./brief');
const { getPointConditions } = require('../adapters/pointConditions');

const alertRow = ({ event, distanceKm, basis }) => ({ event, distanceKm, basis });

async function buildArea({ center, radiusKm, admin = null }) {
  const all = await getEvents('global');
  const events = applyScope(all, 'local', center, radiusKm);
  const conditions = getPointConditions(center.lat, center.lng);
  const alerts = alertsForPoint(all, center, admin);
  const input = { events, conditions, alerts, center };

  return {
    center,
    radiusKm,
    pulse: computePulse(input),
    brief: composeBrief(input),
    insights: buildInsights(input),
    alerts: { covering: alerts.covering.slice(0, 5).map(alertRow), regional: alerts.regional.slice(0, 5).map(alertRow) },
    conditions: {
      weather: { current: conditions.weather.data?.current ?? null, fetchedAt: conditions.weather.fetchedAt, error: conditions.weather.error, pending: conditions.weather.pending },
      air: { current: conditions.air.data?.current ?? null, fetchedAt: conditions.air.fetchedAt, error: conditions.air.error, pending: conditions.air.pending },
      utcOffsetSeconds: (conditions.weather.data ?? conditions.air.data)?.utcOffsetSeconds ?? null,
      hours: mergeHours(conditions.weather.data?.hours ?? [], conditions.air.data?.hours ?? []),
    },
    pending: conditions.weather.pending || conditions.air.pending,
  };
}

/** One row per hour across both services; either side may be missing. */
function mergeHours(weather, air) {
  const rows = new Map();
  for (const h of weather) rows.set(h.at, { at: h.at, tempC: h.tempC, precipProbPct: h.precipProbPct, precipMm: h.precipMm, aqi: null });
  for (const h of air) rows.set(h.at, { ...(rows.get(h.at) ?? { at: h.at, tempC: null, precipProbPct: null, precipMm: null }), aqi: h.aqi });
  return [...rows.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

module.exports = { buildArea, mergeHours };
