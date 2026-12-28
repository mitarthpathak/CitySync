'use strict';

// Area pulse: one 0-100 number and a word (Calm / Active / Alert) for a point, with the working
// shown. Pure function; every weight lives in lib/heuristics.js. Simulated events are never
// scored: they are counted and reported separately, so demo data can't raise an alarm.

const { pulse: H } = require('./heuristics');
const { typicalRainMm } = require('./weatherCodes');
const { bandFromAqi } = require('./aqi');

const THUNDER = [95, 96, 99];
const above = (table, value) => (Number.isFinite(value) ? (table.find(([limit]) => value > limit)?.[1] ?? 0) : 0);
const below = (table, value) => (Number.isFinite(value) ? (table.find(([limit]) => value < limit)?.[1] ?? 0) : 0);

const SIGNALS = [
  ['earthquakes', 'Earthquake'],
  ['flood_forecast', 'River forecast'],
  ['waterlogging_risk', 'Waterlogging risk'],
  ['traffic', 'Traffic'],
  ['anomaly', 'Unusual temperature'],
];

/** The strongest event on a layer, or null. */
const worst = (events, layer) =>
  events.filter((e) => e.layer === layer).reduce((best, e) => (!best || e.severity > best.severity ? e : best), null);

/**
 * @param {object[]} events      events inside the radius
 * @param {object}   conditions  { weather: { data }, air: { data } } from getPointConditions
 * @param {object}   alerts      { covering, regional } from alertsForPoint
 */
function computePulse({ events, conditions, alerts }) {
  const real = events.filter((e) => !e.isSimulated);
  const factors = [];
  const add = (id, label, strength, tag, detail, eventId = null) => {
    const points = strength * (H.trust[tag] ?? 0);
    if (points > 0) factors.push({ id, label, strength: points, tag, detail, eventId });
  };

  const [covering] = alerts.covering;
  const [regional] = alerts.regional;
  if (covering)
    add(
      'alert',
      'Official alert',
      H.alert[covering.event.severity] ?? 0,
      covering.event.tag,
      `${covering.event.title} (${covering.basis})`,
      covering.event.id,
    );
  if (regional)
    add(
      'regional_alert',
      'Alert in the wider region',
      H.regionalAlert[regional.event.severity] ?? 0,
      regional.event.tag,
      `${regional.event.title} (${regional.basis})`,
      regional.event.id,
    );

  // Air: a ground station beats the model when there is one.
  const station = worst(real, 'aqi_station');
  const model = conditions.air.data?.current;
  const modelEvent = worst(real, 'air_quality');
  const aqi = station?.raw.measured_aqi ?? model?.aqi ?? modelEvent?.raw.us_aqi;
  add(
    'air',
    'Air quality',
    above(H.aqi, aqi),
    'REAL_LIVE',
    Number.isFinite(aqi)
      ? `AQI ${Math.round(aqi)}, ${bandFromAqi(aqi).label.toLowerCase()}${station ? ' (ground station)' : ' (model)'}`
      : '',
    station?.id ?? (model ? null : modelEvent?.id),
  );

  const now = conditions.weather.data?.current;
  if (now) {
    const feels = now.feelsLikeC ?? now.tempC;
    add('heat', 'Heat', above(H.feelsHot, feels), 'REAL_LIVE', `Feels like ${Math.round(feels)}°C`);
    add('cold', 'Cold', below(H.feelsCold, feels), 'REAL_LIVE', `Feels like ${Math.round(feels)}°C`);
    add(
      'wind',
      'Wind gusts',
      above(H.gustKmh, now.gustKmh),
      'REAL_LIVE',
      `Gusts to ${Math.round(now.gustKmh ?? 0)} km/h`,
    );
    if (THUNDER.includes(now.weatherCode)) add('storm', 'Thunderstorm', H.thunder, 'REAL_LIVE', now.label);
    // An airport report says how hard it rains but not how much: use the middle of that class.
    else
      add(
        'rain',
        'Rain',
        above(H.rainMmPerHour, now.precipMm ?? typicalRainMm(now.weatherCode)),
        'REAL_LIVE',
        now.precipMm === null ? `${now.label} now` : `${now.precipMm} mm/h now`,
      );
  }

  for (const [layer, label] of SIGNALS) {
    const e = worst(real, layer);
    if (e) add(layer, label, H.signal[e.severity] ?? 0, e.tag, e.title, e.id);
  }
  const news = worst(real, 'news');
  if (news) add('news', 'Media mentions', H.news[Math.min(3, news.severity)] ?? 0, news.tag, news.title, news.id);

  const score = Math.round(100 * (1 - factors.reduce((left, f) => left * (1 - f.strength), 1)));
  const level = score >= H.levels.alert ? 'Alert' : score >= H.levels.active ? 'Active' : 'Calm';
  return {
    score,
    level,
    contributors: factors
      .sort((a, b) => b.strength - a.strength)
      .map(({ strength, ...f }) => ({ ...f, points: Math.round(strength * 100) })),
    simulatedIgnored: events.length - real.length,
    // Without weather, air and any live event there is nothing to be calm ABOUT: say so.
    hasData: Boolean(now || Number.isFinite(aqi) || real.some((e) => e.tag === 'REAL_LIVE')),
    method: `Each factor has a strength (points) set by its severity and by how far its source can be trusted. They combine so one serious problem is enough and several small ones add up. Under ${H.levels.active} is Calm, ${H.levels.alert} and over is Alert. A project heuristic, not an official index.`,
  };
}

module.exports = { computePulse };
