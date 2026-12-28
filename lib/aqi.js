'use strict';

// The US Air Quality Index: what the numbers mean, and how to get one from concentrations.

function bandFromAqi(aqi) {
  if (aqi <= 50) return { label: 'Good', severity: 1 };
  if (aqi <= 100) return { label: 'Moderate', severity: 2 };
  if (aqi <= 150) return { label: 'Unhealthy for sensitive groups', severity: 3 };
  if (aqi <= 200) return { label: 'Unhealthy', severity: 4 };
  return { label: aqi <= 300 ? 'Very unhealthy' : 'Hazardous', severity: 5 };
}

// Upper end of each band: 40 CFR 58, Appendix G, Table 2, as revised in May 2024. A concentration is
// first cut to `step`. These three pollutants decide the index nearly everywhere.
const INDEX_UP_TO = [50, 100, 150, 200, 300, 500];
const POLLUTANTS = {
  pm25: { step: 0.1, upTo: [9, 35.4, 55.4, 125.4, 225.4, 325.4] }, // µg/m³, mean of 24 hours
  pm10: { step: 1, upTo: [54, 154, 254, 354, 424, 604] }, // µg/m³, mean of 24 hours
  o3: { step: 0.001, upTo: [0.054, 0.07, 0.085, 0.105, 0.2] }, // ppm, mean of 8 hours
};

function subIndex({ step, upTo }, concentration) {
  // Counted in whole steps: with decimals, a half could round either way.
  const c = Math.floor(concentration / step + 1e-6);
  const ends = upTo.map((end) => Math.round(end / step));
  const i = ends.findIndex((end) => c <= end);
  if (i < 0) return INDEX_UP_TO[ends.length - 1]; // off the scale
  const [from, indexFrom] = i ? [ends[i - 1] + 1, INDEX_UP_TO[i - 1] + 1] : [0, 0];
  return indexFrom + ((c - from) / (ends[i] - from)) * (INDEX_UP_TO[i] - indexFrom);
}

/** The worst pollutant sets the index. Null without fine dust, which sets it most of the time. */
function usAqi(means) {
  if (!Number.isFinite(means.pm25)) return null;
  return Math.round(
    Math.max(
      ...Object.entries(POLLUTANTS)
        .filter(([key]) => Number.isFinite(means[key]))
        .map(([key, p]) => subIndex(p, means[key])),
    ),
  );
}

module.exports = { bandFromAqi, usAqi };
