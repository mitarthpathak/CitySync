'use strict';

// Global compound hotspots: places where serious signals from INDEPENDENT families (say, an
// official flood alert and a river forecast) land close together. One loud feed can never make a
// hotspot on its own, however many markers it has. Pure function; simulated events never count.

const { haversineKm } = require('./geo');
const { nearestPlace } = require('./gazetteer');
const { hotspots: H, pulse: P } = require('./heuristics');

// Layers derived from the same underlying measurement share a family, so that weather and its own
// climatology don't "corroborate" each other.
const FAMILY = {
  alerts: 'Official alert',
  earthquakes: 'Earthquake',
  weather: 'Weather',
  climate: 'Weather',
  anomaly: 'Weather',
  rain_forecast: 'Weather',
  air_quality: 'Air quality',
  aqi_station: 'Air quality',
  flood_forecast: 'River forecast',
  news: 'Media mentions',
  traffic: 'Traffic',
};

const strength = (e) => (e.severity / 5) * (P.trust[e.tag] ?? 0);

function findHotspots(events) {
  const signals = events.filter((e) => !e.isSimulated && FAMILY[e.layer] && e.severity >= H.minSeverity);

  const candidates = signals
    .map((anchor) => {
      const best = new Map(); // family -> strongest event near the anchor
      for (const e of signals) {
        if (Math.abs(e.lat - anchor.lat) > H.radiusKm / 111) continue; // cheap reject before the trig
        if (haversineKm(anchor.lat, anchor.lng, e.lat, e.lng) > H.radiusKm) continue;
        const family = FAMILY[e.layer];
        if (!best.has(family) || strength(e) > strength(best.get(family))) best.set(family, e);
      }
      const score = Math.round(100 * (1 - [...best.values()].reduce((left, e) => left * (1 - strength(e) * 0.6), 1)));
      return { anchor, best, score };
    })
    .filter((c) => c.best.size >= H.minFamilies);

  candidates.sort((a, b) => b.best.size - a.best.size || b.score - a.score || (a.anchor.id < b.anchor.id ? -1 : 1));
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= H.max) break;
    if (picked.some((p) => haversineKm(p.anchor.lat, p.anchor.lng, c.anchor.lat, c.anchor.lng) < H.radiusKm * 1.5))
      continue;
    picked.push(c);
  }

  return picked.map(({ anchor, best, score }) => {
    const members = [...best.entries()].sort((a, b) => strength(b[1]) - strength(a[1]));
    const city = members.map(([, e]) => e).find((e) => e.raw.city);
    const near = nearestPlace(anchor.lat, anchor.lng);
    // A city far away can be across a border, so its country is only claimed close by.
    const place = city
      ? { name: city.raw.city, country: city.raw.country }
      : { name: near.name, country: near.km < 120 ? near.country : null };
    return {
      id: `hotspot-${anchor.id}`,
      place: place.name,
      country: place.country,
      lat: anchor.lat,
      lng: anchor.lng,
      score,
      signals: members.map(([family, e]) => ({
        family,
        title: e.title,
        severity: e.severity,
        tag: e.tag,
        eventId: e.id,
      })),
    };
  });
}

module.exports = { findHotspots };
