'use strict';

// How busy Jaipur's monuments probably are. Nobody publishes live visitor numbers, so this is an
// estimate from what is published: official opening hours, the season, the kind of day, the weather.
// A closed gate and the light-show timetable are published facts, and tagged as such.

const { makeEvent } = require('../lib/event');
const { AMER } = require('../lib/geo');
const { istClock, dayTypeOf, clockLabel } = require('../lib/time');
const { typicalRainMm } = require('../lib/weatherCodes');
const { MONUMENTS } = require('../config/jaipur');
const { awaitWeather } = require('./pointConditions');
const { visitors: H } = require('../lib/heuristics');

const SLOT_MS = 10 * 60 * 1000;
const to5 = (n) => Math.min(100, Math.max(0, Math.round(n / 5) * 5));
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** Straight lines between [x, y] points. */
function interpolate(points, x) {
  const i = Math.max(
    1,
    points.findIndex(([px]) => px >= x),
  );
  const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

function weatherFactor(current) {
  if (!current) return { factor: 1, why: 'weather unknown' };
  const mm = current.precipMm ?? typicalRainMm(current.weatherCode);
  if (mm >= 1) return { factor: H.weatherFactor.rain, why: 'fewer visitors in the rain' };
  if (mm >= 0.2) return { factor: H.weatherFactor.drizzle, why: 'a little rain' };
  if ((current.feelsLikeC ?? current.tempC) >= H.heatC)
    return { factor: H.weatherFactor.heat, why: 'fewer visitors in this heat' };
  if ([45, 48].includes(current.weatherCode)) return { factor: H.weatherFactor.fog, why: 'fog' };
  return { factor: 1, why: 'dry weather' };
}

/** Pure: one event per monument, plus today's light show. `current` is the weather there, or null. */
function estimateVisitors(nowMs, current = null) {
  const slot = Math.floor(nowMs / SLOT_MS) * SLOT_MS;
  const clock = istClock(slot);
  const yearEnd = clock.date >= H.yearEnd.from || clock.date <= H.yearEnd.to;
  const day = yearEnd ? 'off' : dayTypeOf(clock);
  const hour = clock.hour + clock.minute / 60;
  const weather = weatherFactor(current);

  const events = MONUMENTS.map((m) => {
    const session = m.hours.find(([from, to]) => hour >= from && hour < to);
    const next = m.hours.find(([from]) => from > hour);
    const common = {
      id: `visitors-${slug(m.name)}`,
      type: 'crowd',
      layer: 'pois',
      lat: m.lat,
      lng: m.lng,
      timestamp: slot,
      sourceUrl: m.page,
    };
    const hours = m.hours.map(([from, to]) => `${clockLabel(from)}–${clockLabel(to)}`).join(', ');
    if (!session) {
      return makeEvent({
        ...common,
        tag: 'REAL_STATIC',
        title: `${m.name}: closed now, opens ${next ? 'at' : 'tomorrow at'} ${clockLabel((next ?? m.hours[0])[0])}`,
        severity: 1,
        source: 'Incredible India (Government of India)',
        raw: {
          place: m.name,
          open: false,
          hours,
          note: 'Published opening hours; they can change for holidays and events.',
        },
      });
    }
    const shape = interpolate(H.sessionShape, (hour - session[0]) / (session[1] - session[0]));
    const busy = 100 * H.monthFactor[clock.month - 1] * H.dayFactor[day] * shape * weather.factor;
    const level =
      busy >= H.veryBusyPct
        ? 'very busy'
        : busy >= H.busyPct
          ? 'busy'
          : busy >= H.moderatePct
            ? 'moderately busy'
            : 'quiet';
    return makeEvent({
      ...common,
      tag: 'ESTIMATED',
      title: `${m.name}: probably ${level} now (estimate)`,
      severity: busy >= H.veryBusyPct ? 2 : 1,
      source: 'CitySync visitor estimate',
      raw: {
        place: m.name,
        open: true,
        level,
        closes: clockLabel(session[1]),
        hours,
        busyPct: to5(busy),
        range: `${to5(busy - H.spreadPct)}–${to5(busy + H.spreadPct)}% of its busiest hour`,
        based_on: [
          'official opening hours',
          'season and time of day',
          yearEnd ? 'year-end holidays' : { work: 'working day', saturday: 'Saturday', off: 'day off' }[day],
          weather.why,
        ],
        note: 'An estimate, not a count. Festivals that move with the calendar are not in it.',
      },
    });
  });

  for (const m of MONUMENTS.filter((x) => x.lightShow)) {
    const [last] = m.lightShow.map(([, at]) => at).sort((a, b) => b - a);
    events.push(
      makeEvent({
        id: `light-show-${slug(m.name)}`,
        type: 'event',
        layer: 'pois',
        tag: 'REAL_STATIC',
        title: `Light show at ${m.name}: ${m.lightShow.map(([language, at]) => `${clockLabel(at)} (${language})`).join(', ')}`,
        lat: m.lat,
        lng: m.lng,
        timestamp: slot,
        severity: 1,
        source: 'Incredible India (Government of India)',
        sourceUrl: m.page,
        raw: { place: m.name, over_for_today: hour > last + 1, note: 'Published timetable; confirm before you go.' },
      }),
    );
  }
  return events;
}

/** For the scheduler: the estimate with the weather Amer has right now (cached; no extra request). */
async function fetchVisitors() {
  const weather = await awaitWeather(AMER.lat, AMER.lng);
  return estimateVisitors(Date.now(), weather?.current ?? null);
}

module.exports = { fetchVisitors, estimateVisitors };
