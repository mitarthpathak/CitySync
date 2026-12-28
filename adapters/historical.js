'use strict';

const { fetchJson } = require('../lib/http');
const { makeEvent } = require('../lib/event');

// Seasonal baseline for Jaipur: this calendar date's mean temperature over the last few years
// (ERA5, Open-Meteo archive). A reference line, not an observation - it lives on its own layer
// and has type "climate" so nothing mistakes it for the current weather.
const POINT = { lat: 26.9124, lng: 75.7873 };
const YEARS = 3;

async function fetchHistorical() {
  const now = new Date();
  // 29 Feb does not exist in the comparison years.
  const date = now.toISOString().slice(5, 10).replace('02-29', '02-28');
  const years = Array.from({ length: YEARS }, (_, i) => now.getUTCFullYear() - 1 - i);

  const rows = [];
  for (const year of years) {
    const day = `${year}-${date}`;
    const data = await fetchJson(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${POINT.lat}&longitude=${POINT.lng}` +
        `&start_date=${day}&end_date=${day}&daily=temperature_2m_mean,precipitation_sum&timezone=Asia%2FKolkata`,
    );
    rows.push({ year, temp: data.daily?.temperature_2m_mean?.[0], rain: data.daily?.precipitation_sum?.[0] });
  }
  const valid = rows.filter((r) => Number.isFinite(r.temp));
  if (!valid.length) throw new Error('archive returned no usable baseline');
  const average = valid.reduce((sum, r) => sum + r.temp, 0) / valid.length;
  const label = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  return [
    makeEvent({
      id: `historical-jaipur-${now.toISOString().slice(0, 10)}`,
      type: 'climate',
      layer: 'historical_baseline',
      tag: 'REAL_STATIC',
      sourceUrl: 'https://open-meteo.com/en/docs/historical-weather-api',
      title: `Jaipur seasonal baseline: ${average.toFixed(1)}°C mean on ${label}`,
      ...POINT,
      timestamp: `${now.toISOString().slice(0, 10)}T00:00:00Z`,
      severity: 1,
      source: 'Open-Meteo Archive',
      raw: {
        comparison_date: date,
        yearly_values: valid.map((r) => `${r.year}: ${r.temp}°C, ${r.rain ?? 0} mm rain`),
        baseline_temp_c: Number(average.toFixed(1)),
        note: 'Historical reference, not a live observation.',
      },
    }),
  ];
}

module.exports = { fetchHistorical };
