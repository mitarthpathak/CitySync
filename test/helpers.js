'use strict';

const { makeEvent } = require('../lib/event');

const JAIPUR = { lat: 26.9124, lng: 75.7873 };
let n = 0;
/** A valid event with sensible defaults. */
const event = (over = {}) => {
  n += 1;
  return makeEvent({
    id: `e${n}`,
    type: 'weather',
    title: `event ${n}`,
    ...JAIPUR,
    timestamp: new Date().toISOString(),
    severity: 1,
    source: 'test',
    isSimulated: false,
    raw: {},
    ...over,
  });
};

const HOUR = 3600 * 1000;
/** 49 hourly rows around `nowMs`; `patch(k)` overrides the row k hours from now. */
const hoursAround = (nowMs, patch = () => ({})) => {
  const base = Math.floor(nowMs / HOUR) * HOUR;
  return Array.from({ length: 49 }, (_, i) => {
    const k = i - 24;
    return {
      at: new Date(base + k * HOUR).toISOString(),
      tempC: 20,
      feelsLikeC: 20,
      precipProbPct: 0,
      precipMm: 0,
      windKmh: 10,
      weatherCode: 0,
      label: 'Clear sky',
      ...patch(k),
    };
  });
};

const conditions = ({ weather, aqi, hours } = {}) => ({
  weather: {
    data:
      weather || hours
        ? {
            utcOffsetSeconds: 0,
            current: weather
              ? {
                  tempC: 20,
                  feelsLikeC: 20,
                  windKmh: 12,
                  gustKmh: 15,
                  precipMm: 0,
                  weatherCode: 0,
                  label: 'Clear sky',
                  ...weather,
                }
              : null,
            hours: hours ?? [],
          }
        : null,
    fetchedAt: null,
    error: null,
    pending: false,
  },
  air: {
    data: aqi === undefined ? null : { utcOffsetSeconds: 0, current: { aqi }, hours: [] },
    fetchedAt: null,
    error: null,
    pending: false,
  },
});
const noAlerts = { covering: [], regional: [] };

module.exports = { JAIPUR, event, hoursAround, conditions, noAlerts, HOUR };
