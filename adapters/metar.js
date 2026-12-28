'use strict';

// Airport weather reports (METAR) from the US National Weather Service's Aviation Weather Center:
// keyless, worldwide, measured on the ground and renewed every 30-60 minutes. The backup for "what
// is it like right now" when Open-Meteo doesn't answer.
// Their rules: at most 100 requests a minute, name the client, ask for many stations in one go.
// https://aviationweather.gov/data/api/

const { fetchText } = require('../lib/http');
const { haversineKm } = require('../lib/geo');
const { labelOf, humidityPct, apparentTempC } = require('../lib/weatherCodes');

const API = 'https://aviationweather.gov/api/data/metar';
const USER_AGENT = 'Mozilla/5.0 (compatible; civic data dashboard)';
const KMH_PER_KNOT = 1.852;
const FOG_BELOW_MILES = 0.62; // 1 km, the definition of fog
const MAX_AGE_HOURS = 3; // an older report no longer says what it is like now
const SEARCH_KM = 60;

const SKY = { CAVOK: 0, CLR: 0, SKC: 0, NSC: 0, NCD: 0, FEW: 1, SCT: 2, BKN: 3, OVC: 3, OVX: 45 };
// What is falling -> WMO code when light / moderate / heavy. Hail and ice pellets without a
// thunderstorm have no code of their own here and take the nearest one.
const FALLING = {
  DZ: [51, 53, 55],
  RA: [61, 63, 65],
  SHRA: [80, 81, 82],
  FZDZ: [56, 57, 57],
  FZRA: [66, 67, 67],
  UP: [61, 61, 61],
  SN: [71, 73, 75],
  SHSN: [85, 86, 86],
  SG: [77, 77, 77],
  PL: [77, 77, 77],
  GR: [82, 82, 82],
  GS: [81, 81, 81],
};
const IN_THE_AIR = {
  BR: 'Mist',
  HZ: 'Haze',
  FU: 'Smoke',
  DU: 'Dust',
  SA: 'Sand in the air',
  DS: 'Dust storm',
  SS: 'Sandstorm',
  VA: 'Volcanic ash',
};

/** "-SHRA BR" + cloud cover + visibility -> { weatherCode, label }. */
function decodeWeather(wxString, cover, visibilityMiles) {
  const sky = SKY[cover] ?? null;
  let air = null;
  let fog = null;
  let falling = null;
  for (const group of String(wxString ?? '').split(/\s+/)) {
    const match = /^(-|\+|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:[A-Z]{2})*)$/.exec(group);
    if (!match || match[1] === 'VC') continue; // VC: in the vicinity, not here
    const [, sign, how = '', rest] = match;
    const what = rest.match(/../g) ?? [];
    if (how === 'TS') {
      const code = what.includes('GR') || what.includes('GS') ? 96 : 95;
      return { weatherCode: code, label: labelOf(code) };
    }
    for (const w of what) {
      const codes = how === 'BL' || how === 'DR' ? null : (FALLING[how + w] ?? FALLING[w]); // blown about isn't falling
      if (codes) falling ??= codes[sign === '-' ? 0 : sign === '+' ? 2 : 1];
      else if (w === 'FG') fog ??= ['MI', 'BC', 'PR'].includes(how) ? 'Fog patches' : 'Fog';
      else if (IN_THE_AIR[w]) air ??= IN_THE_AIR[w];
    }
  }
  if (falling !== null) return { weatherCode: falling, label: labelOf(falling) };
  const dense = fog === 'Fog' || (Number(visibilityMiles) > 0 && Number(visibilityMiles) < FOG_BELOW_MILES);
  if (dense) return { weatherCode: 45, label: fog === 'Fog' ? fog : (air ?? 'Fog') };
  return { weatherCode: sky, label: fog ?? air ?? labelOf(sky) };
}

/** "New York/La Guardia Arpt, NY, US" -> "New York/La Guardia Airport". */
function stationName(name, id) {
  const short = String(name ?? id)
    .split(',')[0]
    .replace(/\b(Arpt|Fld)\b/, 'Airport')
    .replace(/\bIntl\b/, 'International')
    .trim();
  return /airport|airfield|air base|afb/i.test(short) ? short : `${short} Airport`;
}

/** One API row -> an observation in the shape of pointConditions' `current`, or null if unusable. */
function parseReport(row) {
  const at = Number(row?.obsTime) * 1000;
  if (!at || ![at, row.temp, row.lat, row.lon].every(Number.isFinite)) return null;
  const windKmh = Number.isFinite(row.wspd) ? Math.round(row.wspd * KMH_PER_KNOT * 10) / 10 : null;
  const humidity = Number.isFinite(row.dewp) ? humidityPct(row.temp, row.dewp) : null;
  return {
    station: row.icaoId,
    name: stationName(row.name, row.icaoId),
    lat: row.lat,
    lng: row.lon,
    at: new Date(at).toISOString(),
    tempC: row.temp,
    feelsLikeC: apparentTempC(row.temp, humidity, windKmh),
    humidityPct: humidity,
    windKmh,
    gustKmh: Number.isFinite(row.wgst) ? Math.round(row.wgst * KMH_PER_KNOT * 10) / 10 : null,
    precipMm: null, // a METAR says how hard it rains, not how much
    ...decodeWeather(row.wxString, row.cover, row.visib),
  };
}

async function fetchReports(query) {
  const body = await fetchText(`${API}?${query}&format=json`, {
    timeoutMs: 12000,
    accept: 'application/json',
    userAgent: USER_AGENT,
  });
  const rows = body ? JSON.parse(body) : []; // 204, no body: nobody there has reported
  if (!Array.isArray(rows)) throw new Error('unexpected payload: not a list of reports');
  return rows.map(parseReport).filter(Boolean);
}

/**
 * The latest report of every station a query finds, if it is recent enough: Map ICAO id -> report.
 * Without `hours` the service only looks back about an hour and a half, and drops a station that
 * reports late.
 */
async function fetchLatest(query, nowMs) {
  const latest = new Map();
  for (const r of await fetchReports(`${query}&hours=${MAX_AGE_HOURS}`)) {
    const recent = nowMs - Date.parse(r.at) < MAX_AGE_HOURS * 3600 * 1000;
    if (recent && !(latest.get(r.station)?.at >= r.at)) latest.set(r.station, r);
  }
  return latest;
}

/** Current reports of the given stations, in one request: ICAO id -> report. */
const fetchStations = (ids, nowMs = Date.now()) => fetchLatest(`ids=${ids.join(',')}`, nowMs);

/** The nearest station with a current report, and its last 24 hours: { now, past, km }, or null. */
async function fetchNearestStation(lat, lng, nowMs = Date.now()) {
  const dLat = SEARCH_KM / 111;
  const dLng = Math.min(10, dLat / Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  const box = [
    Math.max(-90, lat - dLat),
    Math.max(-180, lng - dLng),
    Math.min(90, lat + dLat),
    Math.min(180, lng + dLng),
  ];
  const [now] = [...(await fetchLatest(`bbox=${box.map((n) => n.toFixed(2)).join(',')}`, nowMs)).values()]
    .map((r) => ({ ...r, km: Math.round(haversineKm(lat, lng, r.lat, r.lng)) }))
    .filter((r) => r.km <= SEARCH_KM)
    .sort((a, b) => a.km - b.km);
  if (!now) return null;
  const past = await fetchReports(`ids=${now.station}&hours=24`).catch(() => []); // nice to have
  return { now, past, km: now.km };
}

module.exports = { fetchStations, fetchNearestStation, parseReport, decodeWeather };
