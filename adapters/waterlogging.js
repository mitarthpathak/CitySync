'use strict';

const fs = require('fs');
const path = require('path');
const { fetchJson, withBackup } = require('../lib/http');
const { makeEvent } = require('../lib/event');
const { wardAt } = require('../lib/wards');
const { typicalRainMm } = require('../lib/weatherCodes');
const { fetchBackupWeather } = require('./weatherBackup');
const { waterlogging: H } = require('../lib/heuristics');

const places = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'places.json'), 'utf8'));
const HOUR_MS = 3600 * 1000;

const EVIDENCE = {
  citywide:
    'https://timesofindia.indiatimes.com/city/jaipur/heavy-rain-cools-jaipur-floods-roads-and-disrupts-traffic/articleshow/132720127.cms',
  jagatpura:
    'https://timesofindia.indiatimes.com/city/jaipur/open-choked-drain-worsens-waterlogging-near-jagatpura-mall/amp_articleshow/131123757.cms',
  mansarovar:
    'https://www.livehindustan.com/rajasthan/jaipur/jaipur-rain-road-collapse-10-feet-deep-sinkhole-car-fell-mansarovar-gopalpura-bypass-201783352541455.html',
};
function evidenceFor(name) {
  const lower = name.toLowerCase();
  if (lower.includes('jagatpura')) return EVIDENCE.jagatpura;
  return lower.includes('mansarovar') || lower.includes('gopalpura') ? EVIDENCE.mansarovar : EVIDENCE.citywide;
}

// A monsoon shower can soak one side of the city and miss the other, so every spot is judged by the
// rain in its own cell of the weather model (about 11 km wide).
const cellOf = (p) => `${p.lat.toFixed(1)},${p.lng.toFixed(1)}`;
const CELLS = [...new Set(places.map(cellOf))];

/** Hourly rain per cell: Map cell -> [{ at, mm, probPct }]. Each value covers the hour before `at`. */
const fetchRain = () => withBackup(fetchModelRain, fetchBackupRain);

async function fetchModelRain() {
  const points = CELLS.map((c) => c.split(','));
  const data = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${points.map(([lat]) => lat)}&longitude=${points.map(([, lng]) => lng)}` +
      `&hourly=precipitation,precipitation_probability&past_hours=${H.memoryHours}&forecast_hours=${H.nextHours + 1}&timeformat=unixtime&timezone=GMT`,
  );
  const list = Array.isArray(data) ? data : [data];
  if (list.length !== CELLS.length || !list.every((d) => Array.isArray(d.hourly?.time)))
    throw new Error('unexpected payload: missing hourly rain');
  const rain = list.map(({ hourly: h }) =>
    h.time.map((t, i) => ({
      at: t * 1000,
      mm: h.precipitation?.[i] ?? 0,
      probPct: h.precipitation_probability?.[i] ?? null,
    })),
  );
  return { source: 'Open-Meteo', rainOf: new Map(CELLS.map((c, i) => [c, rain[i]])) };
}

/**
 * One series for the whole city, from the airport's reports and the DWD forecast. Those often say
 * "light rain" without an amount; the middle of that class is used.
 */
async function fetchBackupRain() {
  const { hours, sources } = await fetchBackupWeather(26.9, 75.8);
  const rain = hours.map((h) => ({
    at: Date.parse(h.at),
    mm: h.precipMm ?? typicalRainMm(h.weatherCode),
    probPct: h.precipProbPct,
  }));
  return {
    source: [...new Set([sources.past, sources.ahead])].filter(Boolean).join(' + '),
    rainOf: new Map(CELLS.map((c) => [c, rain])),
  };
}

/** Water on the ground (fading) and expected (weighted by its probability), in mm. */
function waterLoad(hours, nowMs) {
  let onGround = 0;
  let fallen = 0;
  let expected = 0;
  let probPct = null;
  for (const h of hours) {
    const age = (nowMs - h.at) / HOUR_MS;
    if (age >= 0 && age <= H.memoryHours) {
      fallen += h.mm;
      onGround += h.mm * 0.5 ** (age / H.halfLifeHours);
    } else if (age < 0 && age > -H.nextHours) {
      expected += h.mm * ((h.probPct ?? 100) / 100);
      if (h.probPct !== null) probPct = Math.max(probPct ?? 0, h.probPct);
    }
  }
  const score = Math.min(100, Math.round((100 * (onGround + expected)) / H.fullMm));
  return { onGround, fallen, expected, probPct, score };
}

const severityOf = (score) => (score >= H.highScore ? 4 : score >= H.mediumScore ? 3 : score >= H.lowScore ? 2 : 1);
const mm = (n) => Number(n.toFixed(1));

/** One event per media-reported trouble spot, rated by the rain there. */
async function fetchWaterlogging(nowMs = Date.now()) {
  const { source, rainOf } = await fetchRain();
  return places.map((p) => {
    const load = waterLoad(rainOf.get(cellOf(p)), nowMs);
    const severity = severityOf(load.score);
    return makeEvent({
      id: `waterlogging-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      type: 'waterlogging',
      layer: 'waterlogging_risk',
      tag: 'MEDIA_REPORTED',
      sourceUrl: evidenceFor(p.name),
      ward_id: wardAt(p.lat, p.lng)?.properties.ward_id ?? null,
      title: severity === 1 ? `Waterlogging-prone, dry now: ${p.name}` : `Possible waterlogging risk: ${p.name}`,
      lat: p.lat,
      lng: p.lng,
      timestamp: Math.floor(nowMs / HOUR_MS) * HOUR_MS,
      severity,
      source: `Compiled Jaipur news reports + ${source}`,
      raw: {
        place: p.name,
        risk_score: load.score,
        next_3h_rain_mm: mm(load.expected),
        next_3h_rain_probability_pct: load.probPct,
        last_48h_rain_mm: mm(load.fallen),
        still_on_ground_mm: mm(load.onGround),
        confidence: p.confidence,
        disclaimer: 'Project heuristic; media-reported hotspot, not an official registry.',
      },
    });
  });
}

module.exports = { fetchWaterlogging, waterLoad, severityOf };
