'use strict';

const { fetchJson, withBackup } = require('../lib/http');
const { makeEvent } = require('../lib/event');
const { openMeteoTimeToIso } = require('../lib/time');
const { AMER } = require('../lib/geo');
const { bandFromAqi } = require('../lib/aqi');
const { fetchBackupAirNow, SOURCE, SOURCE_URL } = require('./silam');

const URL =
  'https://air-quality-api.open-meteo.com/v1/air-quality' +
  `?latitude=${AMER.lat}&longitude=${AMER.lng}` +
  '&current=us_aqi,pm2_5,pm10&timezone=auto';

/** Real current air quality at Amer (Open-Meteo, or FMI's SILAM when that is down). One event. */
const fetchAirQuality = async () => [await withBackup(fromOpenMeteo, fromBackup)];

const fromBackup = async () =>
  amerEvent({ ...(await fetchBackupAirNow(AMER.lat, AMER.lng)), source: SOURCE, sourceUrl: SOURCE_URL });

async function fromOpenMeteo() {
  const data = await fetchJson(URL);
  const current = data?.current;
  if (!current || typeof current.us_aqi !== 'number') {
    // Open-Meteo returns null us_aqi when the model has no value; do not invent one.
    throw new Error('unexpected payload: missing current us_aqi');
  }

  return amerEvent({
    at: openMeteoTimeToIso(current.time, data.utc_offset_seconds),
    aqi: current.us_aqi,
    pm25: current.pm2_5 ?? null,
    pm10: current.pm10 ?? null,
    source: 'Open-Meteo AQ',
    sourceUrl: URL,
  });
}

function amerEvent({ at, aqi, pm25, pm10, source, sourceUrl }) {
  const { label, severity } = bandFromAqi(aqi);
  return makeEvent({
    id: `aq-amer-${at}`,
    type: 'air_quality',
    title: `Amer air quality: AQI ${aqi} (${label})${pm25 === null ? '' : `, PM2.5 ${pm25} µg/m³`}`,
    lat: AMER.lat,
    lng: AMER.lng,
    timestamp: at,
    severity,
    source,
    sourceUrl,
    raw: { us_aqi: aqi, pm2_5: pm25, pm10 },
  });
}

module.exports = { fetchAirQuality };
