# CitySync

**Know your city in a heartbeat.** Earthquakes, weather, air quality, official alerts, river forecasts and news from open data, on one 3D globe and as an "area pulse" for any place on Earth.

**[Open the live app](https://city-sync-alpha.vercel.app)** · [Help build it](#contributing) · [Backend reference](docs/reference.md)

[![CI](https://github.com/mitarthpathak/CitySync/actions/workflows/ci.yml/badge.svg)](https://github.com/mitarthpathak/CitySync/actions/workflows/ci.yml) [![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![The world view: a globe with live signals and a list of what matters now](docs/screenshots/world.jpg)

| My area | On a phone |
| --- | --- |
| ![Amer, Jaipur with an area pulse of 71](docs/screenshots/area.jpg) | <img src="docs/screenshots/phone.jpg" alt="The same area on a phone" width="220"> |

- **The world:** hundreds of live signals on a globe you can zoom down to street level, and the few that matter now.
- **Any place:** a score from 0 to 100 with the reasons behind it, official alerts, the next 48 hours and what to do.
- **Jaipur in detail:** wards, spots known for waterlogging, traffic and visitor estimates, buses.
- **Honest data:** every value says how real it is: live, static, media-reported or estimated. A gap stays a gap. Simulated data exists only in the offline demo.

The pulse is our own estimate, not an official warning.

## Run it

You need Node.js 20.19 or newer. No API key and no account.

```bash
git clone https://github.com/mitarthpathak/CitySync.git
cd CitySync
npm install
npm --prefix frontend install
npm run build
npm start
```

Open http://localhost:3000.

To work on the code, start the API and, in a second terminal, the web app with instant reload on http://localhost:5173:

```bash
npm start
```

```bash
npm --prefix frontend run dev
```

Without internet, `npm run start:mock` serves [demo data](#offline-demo) instead.

Tests need no network:

```bash
npm test
npm --prefix frontend test
```

## Settings

Every setting is optional. To change one, copy `.env.example` to `.env` or set it in the shell. Optional keys add sources. Behind a reverse proxy set `TRUST_PROXY=1`, or all visitors share one rate limit. Cloudflare, and so Render, needs no setting: it names the visitor in a header. There are notes on [hosting on a free plan](docs/reference.md#hosting), too.

## Offline demo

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

## How it works

```mermaid
flowchart LR
  S[Open data sources] --> A[One adapter per source<br/>own timer, own failures]
  A --> C[(Cache in memory)]
  C --> E[One event stream]
  C --> P[Area pulse, alerts,<br/>possible links]
  E --> W[Web app:<br/>globe and My area]
  P --> W
```

The backend is Node.js and Express in this folder, the web app is React and three.js in [`frontend/`](frontend/README.md). A request never waits for an outside service, and one failing source never stops the others. [Backend reference](docs/reference.md): endpoints, event schema, all sources, estimates, layout.

## Contributing

Pick a [good first issue](https://github.com/mitarthpathak/CitySync/labels/good%20first%20issue) and read [CONTRIBUTING.md](CONTRIBUTING.md). The [developer guide](docs/development.md) explains the code. You know Jaipur but not JavaScript? [Tell us which roads flood](https://github.com/mitarthpathak/CitySync/issues/16).

If CitySync is useful to you, a star helps others find it.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [privately](SECURITY.md).

## License

[MIT License](LICENSE). Bundled data and pictures keep [their own terms](THIRD_PARTY_NOTICES.md).
