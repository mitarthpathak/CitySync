# CitySync

Live civic signals (earthquakes, weather, air quality, official alerts, river forecasts, news) fused into one event stream, shown on a 3D globe and as an "area pulse" for any place on Earth. Every datum says how real it is: live, static, media-reported or estimated. Simulated data exists only in the offline demo.

This folder is the Node.js + Express backend (plain JavaScript, CommonJS). The web app is in `frontend/`. No API key or account is needed; optional keys add sources (see `.env.example`).

## Run

Development, with Node 20.19 or newer:

```bash
npm install
npm start                  # API on http://localhost:3000
```

```bash
cd frontend
npm install
npm run dev                # app on http://localhost:5173
```

One process for everything (the server also serves the built app):

```bash
npm install
npm --prefix frontend install
npm run build
npm start                  # app and API on http://localhost:3000
```

Tests need no network:

```bash
npm test
npm --prefix frontend test
```

Every setting is optional. To change one, copy `.env.example` to `.env` or set it in the shell. Behind a reverse proxy set `TRUST_PROXY=1`, or all visitors share one rate limit. Cloudflare, and so Render, needs no setting: it names the visitor in a header.

### Hosting on a free plan

A free Render service sleeps after 15 minutes without visitors, takes about a minute to start again, and has lost its caches by then. The app says "Waking the server…" meanwhile and fills in as the sources answer. To avoid the wait, use a paid plan, or have an uptime monitor open `/health` every 10 minutes. One service that never sleeps uses up to 744 of the 750 free hours in a month.

## Offline / demo mode

```bash
# any OS, any shell
npm run start:mock

# macOS / Linux / Git Bash
USE_MOCK=true npm start

# Windows PowerShell
$env:USE_MOCK="true"; npm start

# Windows cmd
set USE_MOCK=true && npm start
```

Or put `USE_MOCK=true` in `.env`. In this mode the server serves `events.json`, the bundled datasets and the estimates, and makes no network calls. The startup log confirms it: `[mode] USE_MOCK=true - events.json + bundled datasets, no network calls`. The app shows "Demo data" at the top.

This is the only place where simulated data exists. A live server never loads `events.json`.

## Endpoints

Everything answers from an in-memory cache that a background scheduler keeps fresh. A request never waits for an upstream call. The one thing a request can start is a background weather fetch for a point nobody has asked about yet (`/api/brief`, `/api/local`): the answer comes back at once with `pending: true`, and a new-points budget protects the upstream quota.

| endpoint | returns |
| --- | --- |
| `GET /events` | JSON array of events, newest first |
| `GET /events.geojson` | the same, as a GeoJSON FeatureCollection |
| `GET /api/local` | everything about one area: pulse, brief, possible links, alerts, 49 h outlook |
| `GET /api/globe` | areas where independent serious signals coincide |
| `GET /api/brief` | one-line "now, next, what to do" for a point |
| `GET /api/stream` | Server-Sent Events: tells clients which sources just changed |
| `GET /api/sources` | the source registry with status and attribution (never a key) |
| `GET /api/wards` | Jaipur ward polygons |
| `GET /health` | per-source status report |

Bad input gets a `400` that names the problem, an unknown path a JSON `404`, too many requests a `429` with `Retry-After`. Responses are compressed and carry an `ETag`, so polling an unchanged answer costs a bodyless `304`.

### `GET /events?scope=global|local&layers=a,b,c`

| parameter | meaning |
| --- | --- |
| `scope` | `global` (default) or `local` |
| `lat`, `lng` | centre of the local scope; both or neither. Default: Amer (26.9855, 75.8513) |
| `radius` | local radius in km, 1 to 100. Default 15 |
| `layers` | keep only these layers (see the schema below) |
| `minSeverity` | 1 to 5 |
| `limit` | at most this many events |

### `GET /api/local?lat=..&lng=..&radius=..&admin=..`

In the envelope of `docs/CONTRACT.md`, tagged `ESTIMATED` because the pulse and the links are computed here. `admin` is the state or region name; official alerts that only name a state use it.

- **pulse**: 0 to 100 with a level and the factors behind it. Each factor has a strength set by its severity and by how far its source can be trusted; they combine so one serious problem is enough and several small ones add up. Events of the offline demo are never scored, and `hasData: false` says when there is nothing to judge by.
- **insights**: "possible link" cards, e.g. rain forecast over a spot reported waterlogged before. Always worded as possible, with the evidence attached.
- **alerts**: `covering` (the point is inside the warning's area) and `regional` (nearby, coverage unknown).
- **conditions**: current weather and air, plus 24 h back and 24 h ahead. `weather.sources` names where the current, past and coming hours come from. A value a source doesn't have is `null`, never 0.

The pulse, links and thresholds are project heuristics (`lib/pulse.js`, `lib/insights.js`, `lib/heuristics.js`), not official warnings.

### `GET /health`

```json
{
  "status": "ok", "mode": "live", "uptimeSec": 262, "count": 1173, "liveSources": 12, "waitingSources": 0,
  "feeds":   { "usgs": "live", "weather": "live", "gdelt": "down", "trafficEstimate": "live", "gee": "disabled", "...": "..." },
  "layers":  { "earthquakes": 245, "alerts": 353, "air_quality": 50, "...": 0 },
  "sources": {
    "sachet": { "label": "NDMA SACHET official alerts", "layer": "alerts", "status": "live", "stale": false,
                "count": 28, "lastSuccess": "2026-09-24T20:59:53Z", "lastError": null, "refreshMs": 900000,
                "nextRefreshAt": "...", "detail": { "rssItems": 99, "active": 63, "expired": 34 } }
  }
}
```

`feeds` keeps its original shape (key → status). `sources` is the detailed report. `liveSources` counts the sources that are live right now; bundled datasets and our own estimates don't count. `waitingSources` counts those that have not answered yet since the server started.

| status     | meaning |
| ---------- | ------- |
| `waiting`  | no answer yet since the server started |
| `live`     | last refresh succeeded. `stale: true` = the latest refresh failed but the last good data (younger than max(1 h, 2 × refresh interval)) is still served |
| `down`     | it keeps failing, and shows nothing until it answers again |
| `disabled` | switched off, no key, or a planned stub (`connectors/`) |
| `mock`     | offline demo only: its slice of `events.json`, tagged SIMULATED |

### `GET /api/stream`

Server-Sent Events that say *that* something changed, not what. A client then re-reads the endpoints it uses.

| event | data | when |
| --- | --- | --- |
| `hello` | `{ boot, version, heartbeatMs }` | on connecting |
| `update` | `{ boot, version, sources, at }` | the data of a source really changed (changes within a second arrive as one) |
| `ping` | `{ boot, version }` | every `heartbeatMs` (20 s) |

`boot` changes when the server restarts, `version` when data changes. So a client that reconnects knows at once whether it missed anything, and one that hears no ping for a while knows that the connection is dead.

### `GET /api/brief?lat=..&lng=..`

A one-line "now + next hours + what to do" summary for a point (defaults to Amer), e.g.
`Now: Mist, 17°C; AQI 172, unhealthy. Next: 3:30 AM: Fog, 17°C. Limit time outdoors; sensitive groups wear a mask.`
The response also carries the structured `now`, `next` and `actions` items. The forecast is cached per ~5 km cell. For a point that isn't cached yet the first answer has `forecast.pending: true`; ask again after a few seconds. Rain windows and heat/AQI thresholds are project heuristics, not official warnings.

## Event schema

Every source normalizes into this shape. The list of types and layers lives in `lib/event.js`.

```js
{
  id: string,
  type: "earthquake" | "weather" | "air_quality" | "traffic" | "crowd" | "civic" | "event"
      | "news" | "alert" | "climate" | "anomaly" | "waterlogging" | "exposure" | "flood"
      | "rain_forecast" | "route" | "transit",
  title: string,
  lat: number, lng: number,
  timestamp: string,   // ISO 8601
  severity: number,    // 1 (info) .. 5 (critical)
  source: string,
  isSimulated: boolean,
  raw: object,         // source-specific extras
  layer: "earthquakes" | "weather" | "air_quality" | "news" | "alerts" | "climate" | "anomaly" | "simulated"
       | "waterlogging_risk" | "aqi_station" | "exposure" | "historical_baseline" | "traffic"
       | "industrial_context" | "pois" | "flood_forecast" | "rain_forecast" | "transit" | "access_routes",
  tag: "REAL_LIVE" | "REAL_STATIC" | "MEDIA_REPORTED" | "ESTIMATED" | "SIMULATED",
  sourceUrl: string | null,
  ward_id: string | null   // Jaipur ward, where known
}
```

`layer`/`tag` default from `type` for older data (`lib/event.js` `withDefaults`). Anything `isSimulated` is always tagged `SIMULATED`, whatever else it claims.

## Sources

| key | source | layer / tag | refresh | severity rule |
| --- | --- | --- | --- | --- |
| usgs | USGS all-day GeoJSON | earthquakes / REAL_LIVE | 1 min | magnitude: <3 → 2, 3–4 → 3, 4–5 → 4, ≥5 → 5 |
| weather | Open-Meteo forecast, Amer; backup: nearest airport report, then the DWD forecast | weather / REAL_LIVE | 15 min | max of weather code and heat (≥35 °C 3, ≥40 °C 4) |
| aq | Open-Meteo Air Quality, Amer; backup: FMI's SILAM model | air_quality / REAL_LIVE | 30 min | US AQI ≤50 1, ≤100 2, ≤150 3, ≤200 4, else 5 |
| cityWeather | Open-Meteo forecast, **49-city world grid in ONE request** (`config/world-cities.js`); backup: airport reports, also one request | weather / REAL_LIVE | 30 min | same as `weather` |
| cityAq | Open-Meteo Air Quality, same grid, ONE request; backup: FMI's SILAM model, one request per city | air_quality / REAL_LIVE | 60 min | same as `aq` |
| gdelt | GDELT DOC 2.0 artlist, configurable queries (`lib/config.js` / `GDELT_QUERIES`) | news / MEDIA_REPORTED | 15 min | article volume + recency only, **capped at 3** |
| sachet | NDMA SACHET RSS + CAP 1.2 XML (India) | alerts / REAL_LIVE | 15 min | CAP Extreme → 5, anything else issued → 4 |
| wmoAlerts | WMO Severe Weather Information Centre | alerts / REAL_LIVE | 20 min | the issuing authority's own level |
| gdacs | GDACS global disaster alerts | alerts / REAL_LIVE | 30 min | GDACS alert colour |
| flood | Open-Meteo Flood (GloFAS), points in `config/river-points.js` | flood_forecast / ESTIMATED | 6 h | forecast peak against the recent mean; peaks under 50 m³/s ignored, peaks over 10 days out capped at 3 |
| trafficEstimate | our estimate for nine main roads of Jaipur, see below; steps aside while `tomtom` has data | traffic / ESTIMATED | 10 min | never above 2 |
| visitors | seven monuments of Jaipur: official opening hours, plus our estimate of how busy they are, see below | pois / REAL_STATIC and ESTIMATED | 10 min | never above 2 |
| waterlogging | Jaipur spots reported waterlogged before, rated by the rain there: what fell in the last 48 h (half counts after 8 h) plus the next 3 h, against 20 mm | waterlogging_risk / MEDIA_REPORTED | 20 min | hardly any water → 1, else 2 to 4 by the score |
| exposure, worldpop, jctslPtal, historical, context | static Jaipur imports (OSM, WorldPop, JCTSL-PTAL, ERA5) | REAL_STATIC | 24 h | context, not hazards |
| waqi, tomtom, mappls, bhuvan, gee | **need a key** (see `.env.example`) | — | disabled without one | see each adapter |
| nasaPower | NASA POWER daily point API (T2M, T2M_MAX, PRECTOTCORR), same grid | climate / REAL_STATIC | 24 h | max ≥35 °C 3, ≥40 °C 4; rain ≥20 mm 2, ≥50 3, ≥100 4 |
| anomaly | Open-Meteo archive (ERA5): latest archived day vs same ±3-day window over the previous 10 years | anomaly / REAL_STATIC | 24 h | only if \|Δ\| ≥ 3 °C and \|z\| ≥ 1.75; z ≥ 2.5 → 3, ≥ 3.5 → 4 |
| mosdac, iudx | **planned stubs** in `connectors/`, no network code | — | disabled | — |

Open-Meteo's free tier allows 10,000 calls a day and bills a multi-point request **per point**, which is why the city grid refreshes every 30 and 60 minutes. The limit counts per address, and a hosting provider shares its addresses between many customers, so it can be used up by others. Then keyless backups take over (`adapters/weatherBackup.js`, `adapters/silam.js`), and the app names them:

- **Weather, now and the past day:** the nearest airport's own reports (METAR), measured, from the US [Aviation Weather Center](https://aviationweather.gov/data/api/)
- **Weather, the hours ahead:** the forecast of the German weather service [DWD](https://www.dwd.de/), through [Bright Sky](https://brightsky.dev/). Outside Germany it rarely has a rain probability, so the app says "Rain", "Snow" or "Dry" instead of a percentage
- **Air quality:** the [SILAM](https://silam.fmi.fi/) model of the Finnish Meteorological Institute (FMI, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), hourly on a 20 km grid. The US AQI is worked out from it (`lib/aqi.js`)

Both air-quality sources are models, and they can be a whole AQI band apart. Checked against measured PM2.5 in 8 cities (OpenAQ, 11 to 20 December 2026), SILAM's daily mean was in the right band 53 times out of 73, Open-Meteo's 39 times; in Delhi and Mumbai Open-Meteo was 42% too low. A `WAQI_TOKEN` adds measurements, and the area pulse then uses those.

A host that answers "too many requests" is left alone until its limit restarts, one hour at most. If every source fails, the app says that the value is unavailable; it never invents one. River forecasts, news and the comparisons with earlier years have no backup.

### The estimates

Nobody publishes live traffic without a key, or live visitor numbers at all. In their place stand estimates: worked out in the open from published figures, always tagged `ESTIMATED` and shown as a range, never above severity 2, so they cannot raise an alarm. All numbers are in `lib/heuristics.js`, roads and monuments in `config/jaipur.js`.

- **Traffic:** the published rush-hour levels for Jaipur ([TomTom Traffic Index 2025](https://www.tomtom.com/traffic-index/city/jaipur/): 59% more travel time on average, 74% in the morning rush, 95% in the evening), spread over the day, adjusted for weekends and holidays by kind of road, and for the rain or fog there is right now ([FHWA](https://ops.fhwa.dot.gov/weather/roadimpact.htm)). The shape between those published points is our assumption. With a `TOMTOM_KEY`, measurements replace it.
- **Visitors:** the [official opening hours](https://www.incredibleindia.gov.in/en/rajasthan/jaipur), the season, the kind of day and the weather. The seasons are anchored to published visitor counts of Amer Fort; the rest is our assumption. "Closed now" is a published fact, not an estimate.
- Neither knows about accidents, processions or festivals that move with the calendar. There is no estimate for civic complaints such as power cuts: nothing published would support one.

Honesty rules the adapters follow:

- **GDELT**: artlist has no coordinates (only the *publisher's* country). An article is placed only when its headline names a place in `lib/gazetteer.js` (city > region > country; ambiguous names like Georgia or Punjab excluded); otherwise it is **dropped**, never guessed. Articles are clustered per (topic, place) into one "Media mentions" event. Requests go through one serialized queue spaced `GDELT_MIN_GAP_MS` (10 s) apart; on a 429 the cycle stops and the next resumes where it stopped; each query's last result is reused for up to 6 h.
- **SACHET**: polygon files are not public (403), so alerts are placed at the centroid of the state named in the alert (area text, sender, issuing office) or at the issuing IMD office; unplaceable alerts are dropped. Expired, cancelled and non-`Actual` alerts are dropped. Alerts are grouped per (place, hazard) so one state doesn't stack 40 markers.
- **Anomalies** compare reanalysis with reanalysis (same dataset) on purpose; comparing a live forecast with reanalysis would mostly measure model bias.

## Failure handling

- Every source is an independent adapter on its own timer (`lib/normalize.js`). `Promise.allSettled` + per-source try/catch: a failing, slow or hanging source never blocks or sinks the others, and the server never exits because of one.
- At startup every source is `waiting` until it has answered. The app says that it is loading, and shows each source as it arrives.
- A failed refresh keeps serving the last good data for a grace period (flagged `stale`), then shows nothing. A gap stays a gap: it is never filled with made-up data.
- A failed source is tried again after 30 s, then after twice as long each time, up to 1 h or its own refresh interval if that is longer. A source without a backup whose upstream said when to come back is asked then.

## Mock file

`events.json` lives in the project root. Whatever it says, its events are always served as `isSimulated: true`, tag `SIMULATED`, with a `(mock)` source suffix. Slices are matched by `type`: `earthquake` → usgs, `weather` → weather, `air_quality` → aq, `news` → gdelt, `alert` → sachet, `climate` → nasaPower, `anomaly` → anomaly, traffic, crowds and civic complaints → `demo`, a source that exists only in this mode.

## Layout

```
server.js              Express app: middleware, /events, /health, and the built frontend
routes/                /api/local, /api/globe, /api/stream
config/                world cities, river points, Jaipur's roads and monuments
adapters/              one independent module per source
  pointConditions.js   weather + air for any point, on demand
  weatherBackup.js     weather when Open-Meteo doesn't answer: metar.js + brightSky.js
  silam.js             air quality when Open-Meteo doesn't answer
  trafficEstimate.js  visitors.js   the estimates
connectors/            sources that need a registered account (GEE, MOSDAC, Bhuvan, IUDX)
lib/
  normalize.js         background scheduler, per-source cache + status, scope and layers
  sources.js           source registry (key, layer, refresh interval, demo slice)
  event.js             schema: validation, builder, layer/tag defaults
  area.js              puts one area together from the modules below
  pulse.js             the 0-100 score and its factors
  insights.js          "possible link" rules
  brief.js  rain.js    the now / next / do line, rain windows
  areaAlerts.js        which official alerts cover a point
  hotspots.js          where independent serious signals coincide
  heuristics.js        every threshold and weight used by the above
  aqi.js               the US Air Quality Index: its bands, and the index from concentrations
  pointCache.js        per-cell cache with a budget for new points
  params.js            query validation     rateLimit.js  per-client limit
  hazards.js  gazetteer.js  weatherCodes.js  mock.js  http.js  geo.js  time.js  config.js
scripts/               rebuild the static Jaipur data
test/                  node:test suites, no network
events.json            data for the offline demo
```

## Frontend

The web app lives in `frontend/` (Vite + React), a separate project with its own `package.json`. See `frontend/README.md`.

## Contributing

Pick a [good first issue](https://github.com/mitarthpathak/CitySync/labels/good%20first%20issue) and read [CONTRIBUTING.md](CONTRIBUTING.md). The [developer guide](docs/development.md) explains the code.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [privately](SECURITY.md).

## License

[MIT License](LICENSE). Bundled data and pictures keep [their own terms](THIRD_PARTY_NOTICES.md).
