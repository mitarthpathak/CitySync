'use strict';

// "Now + next hours" brief: one plain line on what is happening around a point right now,
// what the next hours look like, and what to do about it ("power outage in X now; heavy
// rain likely 5-7 PM -> finish power-dependent work before 5 PM").
// Pure composition over data the server already holds. Thresholds are project heuristics, not
// official warnings. Real signals always win over simulated ones (mock mode), which stay marked in
// the text; so do estimates.

const { rainWindow, chanceNote, clock, isRainy, LOOKAHEAD_HOURS, THUNDER_CODES } = require('./rain');
const { byRiskThenDistance, haversineKm } = require('./geo');
const { utcOffsetOf } = require('./time');
const { fromNow } = require('../adapters/pointConditions');
const { aqi: AQI } = require('./heuristics');

const HEAT_C = 40;

const simNote = (e) => (e.isSimulated ? ' (simulated)' : '');
const shortPlace = (e) =>
  (e.raw.place ?? e.title.replace(/^Possible waterlogging risk:\s*/i, '')).replace(/, Jaipur$/, '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Real before simulated, then most severe. */
const byTrustThenSeverity = (a, b) => Number(a.isSimulated) - Number(b.isSimulated) || b.severity - a.severity;

function composeBrief({ events, conditions, alerts, center, nowMs = Date.now() }) {
  const { weather, air } = conditions;
  const offset = utcOffsetOf(conditions, center);
  const hours = weather.data ? fromNow(weather.data.hours, nowMs) : [];

  // ---- Now ----
  const now = [];
  const cur = weather.data?.current;
  if (!cur && weather.error)
    now.push({ kind: 'gap', text: 'Weather data is unavailable right now', severity: 1, tag: null });
  if (cur)
    now.push({
      kind: 'weather',
      text: `${cur.label ?? 'Weather'}, ${Math.round(cur.tempC)}°C`,
      severity: THUNDER_CODES.includes(cur.weatherCode) ? 4 : 2,
      tag: 'REAL_LIVE',
    });

  const localAlerts = events.filter((e) => e.type === 'alert' && e.severity >= 3).sort(byTrustThenSeverity);
  const alert = alerts.covering[0]?.event ?? localAlerts[0];
  if (alert)
    now.push({ kind: 'alert', text: `${alert.title}${simNote(alert)}`, severity: alert.severity, tag: alert.tag });

  const civic = events.filter((e) => e.type === 'civic').sort(byTrustThenSeverity);
  const outage = civic.find((e) => e.raw.category === 'power');
  const otherCivic = civic.find((e) => e.raw.category !== 'power');
  if (outage)
    now.push({
      kind: 'power',
      text: `${outage.title}${simNote(outage)}`,
      severity: Math.max(3, outage.severity),
      tag: outage.tag,
      zone: outage.raw.zone ?? null,
    });
  if (otherCivic)
    now.push({
      kind: 'civic',
      text: `${otherCivic.title}${simNote(otherCivic)}`,
      severity: otherCivic.severity,
      tag: otherCivic.tag,
    });

  // The model at this exact point first; a nearby reading only when that is missing.
  const aqiEvent = events
    .filter((e) => e.type === 'air_quality' && Number.isFinite(e.raw.us_aqi))
    .sort(byTrustThenSeverity)[0];
  const aqi = air.data?.current
    ? { value: air.data.current.aqi, note: '', tag: 'REAL_LIVE' }
    : aqiEvent && { value: aqiEvent.raw.us_aqi, note: simNote(aqiEvent), tag: aqiEvent.tag };
  const unhealthyAir = aqi && aqi.value > AQI.unhealthy;
  if (unhealthyAir)
    now.push({ kind: 'air', text: `AQI ${Math.round(aqi.value)}, unhealthy${aqi.note}`, severity: 4, tag: aqi.tag });
  else if (aqi)
    now.push({
      kind: 'air',
      text: `AQI ${Math.round(aqi.value)}${aqi.note}`,
      severity: aqi.value > AQI.sensitive ? 3 : 1,
      tag: aqi.tag,
    });

  const jam = events.filter((e) => e.type === 'traffic' && e.severity >= 4).sort(byTrustThenSeverity)[0];
  if (jam) now.push({ kind: 'traffic', text: `${jam.title}${simNote(jam)}`, severity: jam.severity, tag: jam.tag });

  // Estimates are context, not incidents: the nearest road and monument, when there is something to say.
  const nearest = (type) =>
    events
      .filter((e) => e.type === type && e.tag === 'ESTIMATED' && e.severity >= 2)
      .map((e) => ({ e, km: haversineKm(center.lat, center.lng, e.lat, e.lng) }))
      .sort((a, b) => a.km - b.km)[0]?.e;
  const slowRoad = !jam && nearest('traffic');
  const crowded = nearest('crowd');
  if (slowRoad) now.push({ kind: 'traffic', text: slowRoad.title, severity: 2, tag: slowRoad.tag });
  if (crowded) now.push({ kind: 'crowd', text: crowded.title, severity: 2, tag: crowded.tag });

  // Demo items never come ahead of real ones.
  const isDemo = (i) => Number(i.tag === 'SIMULATED');
  now.sort((a, b) => isDemo(a) - isDemo(b));

  // ---- Next ----
  const next = [];
  const rain = hours.length ? rainWindow(hours, offset, nowMs) : null;
  const inOneHour = hours.find((h) => Date.parse(h.at) >= nowMs + 30 * 60 * 1000);
  if (inOneHour && Number.isFinite(inOneHour.tempC)) {
    next.push({
      kind: 'hour',
      at: inOneHour.at,
      text: `${clock(inOneHour.at, offset)}: ${inOneHour.label ?? 'Forecast'}, ${Math.round(inOneHour.tempC)}°C${Number.isFinite(inOneHour.precipProbPct) ? `, ${inOneHour.precipProbPct}% rain chance` : ''}`,
      severity: isRainy(inOneHour) ? 3 : 1,
      tag: 'ESTIMATED',
    });
  }
  if (rain) {
    next.push({
      kind: 'rain',
      text: rain.startsNow
        ? `${cap(rain.kind)} likely until ${clock(rain.endsAt, offset)}${chanceNote(rain)}`
        : `${cap(rain.kind)} likely ${rain.label}${chanceNote(rain)}`,
      severity: rain.kind === 'thunderstorm' || rain.kind === 'heavy rain' ? 4 : 3,
      tag: 'ESTIMATED',
      window: rain,
    });
  } else if (hours.length > 1) {
    // one row is the running hour, not a forecast
    next.push({
      kind: 'rain',
      text: `No rain expected in the next ${LOOKAHEAD_HOURS} hours`,
      severity: 1,
      tag: 'ESTIMATED',
    });
  }
  const peak = hours
    .slice(0, LOOKAHEAD_HOURS)
    .reduce((best, h) => (Number.isFinite(h.tempC) && (!best || h.tempC > best.tempC) ? h : best), null);
  const hot = peak && peak.tempC >= HEAT_C;
  if (hot)
    next.push({
      kind: 'heat',
      text: `Heat peaks at ${Math.round(peak.tempC)}°C around ${clock(peak.at, offset)}`,
      severity: 4,
      tag: 'ESTIMATED',
    });

  // ---- Do ----
  const actions = [];
  const hotspots = byRiskThenDistance(
    events.filter((e) => e.layer === 'waterlogging_risk'),
    center,
  ).map(shortPlace);
  if (rain && !rain.startsNow) {
    const before = clock(rain.startsAt, offset);
    if (outage)
      actions.push(
        `${outage.raw.zone ?? 'Outage area'}: finish power-dependent work and charge devices before ${before}${simNote(outage)}`,
      );
    else actions.push(`Finish outdoor work before ${before}`);
  }
  if (rain && hotspots.length)
    actions.push(
      `Avoid ${hotspots.slice(0, 2).join(' and ')} during ${rain.startsNow ? `rain (until ${clock(rain.endsAt, offset)})` : rain.label}: waterlogging-prone`,
    );
  if (hot) actions.push(`Avoid outdoor exertion around ${clock(peak.at, offset)}`);
  if (unhealthyAir) actions.push(`Limit time outdoors; sensitive groups wear a mask${aqi.note}`);
  if (jam) actions.push(`Expect delays: ${jam.raw.road ?? jam.title}${simNote(jam)}`);

  // ---- One line ----
  // Current weather always leads (it sets the scene), then the two most severe incidents.
  const incidents = now
    .filter((i) => i.kind !== 'weather' && i.kind !== 'gap')
    .sort((a, b) => isDemo(a) - isDemo(b) || b.severity - a.severity)
    .slice(0, 2);
  const topNow = [...now.filter((i) => i.kind === 'weather' || i.kind === 'gap'), ...incidents].map((i) => i.text);
  const nextLead =
    next.find((i) => i.kind === 'rain' && i.window) ??
    next.find((i) => i.kind === 'heat') ??
    next.find((i) => i.kind === 'hour');
  const parts = [];
  if (topNow.length) parts.push(`Now: ${topNow.join('; ')}.`);
  if (nextLead) parts.push(`Next: ${nextLead.text}.`);
  if (actions[0]) parts.push(`${actions[0]}.`);
  const line = parts.join(' ') || (weather.pending ? 'Building the brief…' : 'Nothing notable nearby right now.');

  return {
    generatedAt: new Date(nowMs).toISOString(),
    center,
    line,
    now,
    next,
    actions,
    forecast: {
      fetchedAt: weather.fetchedAt,
      pending: weather.pending,
      error: weather.error,
      source: weather.data?.sources?.ahead ?? null,
    },
    disclaimer: `Forecasts and estimates come from models, not from official warnings.${events.some((e) => e.isSimulated) ? ' Items marked simulated are demo data.' : ''}`,
  };
}

module.exports = { composeBrief };
