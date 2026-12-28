'use strict';

// WMO weather interpretation codes: the vocabulary Open-Meteo answers in, and the one every other
// weather source is translated into. Plus the few formulas needed to fill in what those leave out.

/** Code -> label + base severity. */
function describeWeatherCode(code) {
  if (code === 0) return { label: 'Clear sky', severity: 2 };
  if (code === 1) return { label: 'Mainly clear', severity: 2 };
  if (code === 2) return { label: 'Partly cloudy', severity: 2 };
  if (code === 3) return { label: 'Overcast', severity: 2 };
  if (code === 45 || code === 48) return { label: 'Fog', severity: 2 };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', severity: 3 };
  if (code >= 61 && code <= 67) return { label: 'Rain', severity: 3 };
  if (code >= 71 && code <= 77) return { label: 'Snow', severity: 3 };
  if (code >= 80 && code <= 82) return { label: 'Rain showers', severity: 3 };
  if (code === 85 || code === 86) return { label: 'Snow showers', severity: 3 };
  if (code === 95) return { label: 'Thunderstorm', severity: 4 };
  if (code === 96 || code === 99) return { label: 'Thunderstorm with hail', severity: 4 };
  return { label: 'Unknown conditions', severity: 2 };
}

const labelOf = (code) => (Number.isFinite(code) ? describeWeatherCode(code).label : null);

function severityFromTemperature(tempC) {
  if (tempC >= 40) return 4; // extreme heat
  if (tempC >= 35) return 3; // heat
  return 1;
}

// mm per hour in the middle of each intensity class (light < 2.5, moderate < 7.6, heavy above),
// for sources that report "light rain" without an amount.
const TYPICAL_MM = {
  51: 0.2,
  53: 0.4,
  55: 0.8,
  56: 0.2,
  57: 0.8,
  61: 1.2,
  63: 4.5,
  65: 10,
  66: 1.2,
  67: 10,
  80: 1.2,
  81: 4.5,
  82: 10,
  95: 8,
  96: 10,
  99: 15,
};
const typicalRainMm = (code) => TYPICAL_MM[code] ?? 0;

const vapour = (tempC) => Math.exp((17.625 * tempC) / (243.04 + tempC)); // Magnus formula
const humidityPct = (tempC, dewPointC) => Math.min(100, Math.round((100 * vapour(dewPointC)) / vapour(tempC)));

/** "Feels like" in the shade (Steadman, as used by the Australian Bureau of Meteorology). */
function apparentTempC(tempC, humidity, windKmh) {
  if (![tempC, humidity, windKmh].every(Number.isFinite)) return null;
  const pressure = (humidity / 100) * 6.105 * Math.exp((17.27 * tempC) / (237.7 + tempC));
  return Math.round((tempC + 0.33 * pressure - 0.7 * (windKmh / 3.6) - 4) * 10) / 10;
}

module.exports = { describeWeatherCode, labelOf, severityFromTemperature, typicalRainMm, humidityPct, apparentTempC };
