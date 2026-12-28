'use strict';

// Possible links between independent signals around a point. Always worded as "may be linked":
// co-occurrence, never a confirmed cause. Every insight names its evidence, so a reader can check
// it. Pure function over data the server already holds; simulated events are never used.

const { rainWindow, chanceNote } = require('./rain');
const { byRiskThenDistance } = require('./geo');
const { utcOffsetOf } = require('./time');
const { formatPopulation } = require('./areaPopulation');
const { fromNow } = require('../adapters/pointConditions');
const { insights: H, aqi: AQI } = require('./heuristics');

const hotspotName = (e) =>
  (e.raw.place ?? e.title.replace(/^Possible waterlogging risk:\s*/i, '')).replace(/, Jaipur$/, '');
const listOf = (names) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
const evidence = (label, tag, event = null) => ({ label, tag, eventId: event?.id ?? null });

/** People and facilities inside the radius, from the ward datasets (Jaipur only; null elsewhere). */
function exposureOf(events) {
  const people = events.filter((e) => e.source === 'WorldPop');
  const facilities = events.filter((e) => e.layer === 'exposure' && e.source !== 'WorldPop');
  if (!people.length && !facilities.length) return null;
  const sum = (list, field) => list.reduce((n, e) => n + (e.raw[field] ?? 0), 0);
  return {
    population: sum(people, 'population'),
    hospitals: sum(facilities, 'hospital'),
    schools: sum(facilities, 'school'),
  };
}

/**
 * @returns {{ id, title, body, confidence: 1|2|3, evidence: { label, tag, eventId }[] }[]} strongest first
 */
function buildInsights({ events, conditions, alerts, center }) {
  const real = events.filter((e) => !e.isSimulated);
  const onLayer = (layer) => real.filter((e) => e.layer === layer);
  const weather = conditions.weather.data;
  const now = weather?.current;
  const from = weather?.sources ?? { now: 'Open-Meteo', past: 'Open-Meteo', ahead: 'Open-Meteo' };
  const aqi = conditions.air.data?.current?.aqi;
  const exposure = exposureOf(real);
  const out = [];

  // Rain ahead x places that have flooded before
  const rain = weather ? rainWindow(fromNow(weather.hours), utcOffsetOf(conditions, center)) : null;
  const waterlogging = byRiskThenDistance(onLayer('waterlogging_risk'), center);
  if (rain && waterlogging.length) {
    const names = waterlogging.slice(0, 3).map(hotspotName);
    out.push({
      id: 'rain-waterlogging',
      title: `${rain.kind[0].toUpperCase()}${rain.kind.slice(1)} may flood known trouble spots`,
      body: `${rain.startsNow ? 'Rain is falling now' : `Rain is forecast ${rain.label}`}${chanceNote(rain)}, and ${listOf(names)} ${names.length > 1 ? 'have' : 'has'} been reported waterlogged before. Allow extra time or avoid ${names.length > 1 ? 'them' : 'it'}.`,
      confidence: rain.maxProbPct >= 70 ? 3 : 2,
      evidence: [
        evidence(`Hourly forecast: ${from.ahead}`, 'ESTIMATED'),
        ...waterlogging.slice(0, 3).map((e) => evidence(hotspotName(e), e.tag, e)),
      ],
    });
  }

  // Dirty air x still air
  if (aqi > AQI.sensitive && Number.isFinite(now?.windKmh) && now.windKmh < H.calmWindKmh) {
    out.push({
      id: 'air-stagnation',
      title: 'Still air may be trapping pollution',
      body: `AQI is ${Math.round(aqi)} while wind is only ${Math.round(now.windKmh)} km/h. Light wind slows dispersal, so levels may stay high until it picks up.`,
      confidence: aqi > AQI.unhealthy ? 3 : 2,
      evidence: [
        evidence(`Modelled AQI ${Math.round(aqi)}`, 'ESTIMATED'),
        evidence(`Wind ${Math.round(now.windKmh)} km/h`, 'REAL_LIVE'),
      ],
    });
  }

  // Dirty air x congestion
  const jam = onLayer('traffic')
    .filter((e) => e.severity >= 4)
    .sort((a, b) => b.severity - a.severity)[0];
  if (jam && aqi > AQI.sensitive) {
    out.push({
      id: 'air-traffic',
      title: 'Congestion and poor air overlap',
      body: `${jam.title} coincides with AQI ${Math.round(aqi)}. Traffic may be adding to local exposure along that road.`,
      confidence: 2,
      evidence: [evidence(jam.title, jam.tag, jam), evidence(`Modelled AQI ${Math.round(aqi)}`, 'ESTIMATED')],
    });
  }

  // Bad air x who breathes it
  if (aqi > AQI.unhealthy && exposure?.population) {
    const parts = [
      exposure.schools && `${exposure.schools} schools`,
      exposure.hospitals && `${exposure.hospitals} hospitals`,
    ].filter(Boolean);
    out.push({
      id: 'air-exposure',
      title: `About ${formatPopulation(exposure.population)} people are breathing unhealthy air`,
      body: `Wards inside this radius hold roughly ${formatPopulation(exposure.population)} residents${parts.length ? ` and ${listOf(parts)}` : ''}, under a modelled AQI of ${Math.round(aqi)}.`,
      confidence: 2,
      evidence: [
        evidence(`Modelled AQI ${Math.round(aqi)}`, 'ESTIMATED'),
        evidence('WorldPop 2020 ward population', 'REAL_STATIC'),
        evidence('OpenStreetMap facilities', 'REAL_STATIC'),
      ],
    });
  }

  // An official alert that the local forecast agrees with
  const kindsSeen = new Set();
  if (rain) {
    kindsSeen.add('rain');
    if (rain.kind === 'thunderstorm') kindsSeen.add('thunderstorm');
    if (rain.maxMmPerHour >= 7.6) kindsSeen.add('flood');
  }
  if ([45, 48].includes(now?.weatherCode)) kindsSeen.add('fog');
  if ((now?.gustKmh ?? 0) > 45) kindsSeen.add('wind');
  if ((now?.feelsLikeC ?? 0) > 36) kindsSeen.add('heat');
  if ((now?.feelsLikeC ?? 20) < 3) kindsSeen.add('cold');
  const confirmed = alerts.covering.find((a) => kindsSeen.has(a.event.raw.hazard_kind));
  if (confirmed) {
    out.push({
      id: 'alert-corroborated',
      title: 'Official alert and local data agree',
      body: `"${confirmed.event.title}" matches the weather data for this point.`,
      confidence: 3,
      evidence: [
        evidence(confirmed.event.title, confirmed.event.tag, confirmed.event),
        evidence(`Weather here: ${from.now}`, 'ESTIMATED'),
      ],
    });
  }

  // Last 24 h vs. the seasonal norm
  const baseline = onLayer('historical_baseline')[0];
  if (baseline && weather) {
    const past = weather.hours.filter((h) => Date.parse(h.at) <= Date.now() && Number.isFinite(h.tempC));
    const mean = past.reduce((n, h) => n + h.tempC, 0) / (past.length || 1);
    const gap = mean - baseline.raw.baseline_temp_c;
    if (past.length >= 20 && Math.abs(gap) >= H.baselineGapC) {
      out.push({
        id: 'seasonal-departure',
        title: `${Math.abs(gap).toFixed(1)}°C ${gap > 0 ? 'warmer' : 'colder'} than usual for the date`,
        body: `The last 24 hours averaged ${mean.toFixed(1)}°C against ${baseline.raw.baseline_temp_c}°C on this date in recent years.`,
        confidence: 2,
        evidence: [evidence(`Last 24 h: ${from.past}`, 'REAL_LIVE'), evidence(baseline.title, baseline.tag, baseline)],
      });
    }
  }

  // Ground station vs. model
  const gap = onLayer('aqi_station')
    .filter((e) => e.raw.confidence === 'low')
    .sort((a, b) => b.raw.model_gap - a.raw.model_gap)[0];
  if (gap) {
    out.push({
      id: 'station-model-gap',
      title: 'Ground sensor and model disagree',
      body: `${gap.raw.station} measures AQI ${gap.raw.measured_aqi}; the model says ${gap.raw.modelled_aqi}. A local source, or a sensor fault, may explain the gap.`,
      confidence: 1,
      evidence: [evidence(gap.title, gap.tag, gap), evidence(`Modelled AQI ${gap.raw.modelled_aqi}`, 'ESTIMATED')],
    });
  }

  return out.sort((a, b) => b.confidence - a.confidence);
}

module.exports = { buildInsights, exposureOf };
