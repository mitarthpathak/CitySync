'use strict';

// Turning an hourly forecast into "heavy rain likely 5-7 PM". Project heuristics.

const LOOKAHEAD_HOURS = 6;
const RAIN_PROB_PCT = 50; // an hour counts as "rainy" at >= this probability ...
const RAIN_MM = 0.5; // ... or >= this much forecast precipitation
const THUNDER_CODES = [95, 96, 99];

/** "5 PM" in the point's local time. */
function clock(iso, offsetSec) {
  const d = new Date(Date.parse(iso) + offsetSec * 1000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const h12 = h % 12 || 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "5–7 PM", or "11 AM–1 PM" across noon/midnight. */
function span(fromIso, toIso, offsetSec) {
  const a = clock(fromIso, offsetSec);
  const b = clock(toIso, offsetSec);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

function intensityOf(mmPerHour, thunder) {
  if (thunder) return 'thunderstorm';
  if (mmPerHour >= 7.6) return 'heavy rain';
  if (mmPerHour >= 2.5) return 'moderate rain';
  return 'light rain';
}

const isRainy = (h) => (h.precipProbPct ?? 0) >= RAIN_PROB_PCT || (h.precipMm ?? 0) >= RAIN_MM || THUNDER_CODES.includes(h.weatherCode);

/** First contiguous rainy window within the lookahead, or null. */
function rainWindow(hours, offsetSec, nowMs = Date.now()) {
  const ahead = hours.slice(0, LOOKAHEAD_HOURS);
  const start = ahead.findIndex(isRainy);
  if (start < 0) return null;
  let end = start;
  while (end + 1 < ahead.length && isRainy(ahead[end + 1])) end += 1;
  const slice = ahead.slice(start, end + 1);
  const maxProb = Math.max(...slice.map((h) => h.precipProbPct ?? 0));
  const maxMm = Math.max(...slice.map((h) => h.precipMm ?? 0));
  const thunder = slice.some((h) => THUNDER_CODES.includes(h.weatherCode));
  const endIso = new Date(Date.parse(ahead[end].at) + 3600 * 1000).toISOString();
  return {
    startsAt: ahead[start].at,
    endsAt: endIso,
    startsNow: Date.parse(ahead[start].at) <= nowMs,
    maxProbPct: maxProb,
    maxMmPerHour: Math.round(maxMm * 10) / 10,
    kind: intensityOf(maxMm, thunder),
    label: span(ahead[start].at, endIso, offsetSec),
  };
}

module.exports = { rainWindow, clock, isRainy, LOOKAHEAD_HOURS, THUNDER_CODES };
