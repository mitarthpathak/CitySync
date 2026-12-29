# Developer guide

## Where things are

The [backend reference](reference.md#layout) lists every backend module, and the [frontend README](../frontend/README.md) explains the web app.

| To change | Open |
| --- | --- |
| A data source | `adapters/`, registered in `lib/sources.js` |
| The area score and its thresholds | `lib/pulse.js` and `lib/heuristics.js` |
| "Possible link" cards | `lib/insights.js` |
| The one-line summary | `lib/brief.js` |
| Which alerts cover a place | `lib/areaAlerts.js` |
| The globe | `frontend/src/app/GlobeView.jsx` |
| Phone screens | `frontend/src/mobile/` |

## Commands

| Command | Use |
| --- | --- |
| `npm run start:mock` | Run the API with demo data and no network |
| `npm run format` | Fix the formatting |
| `npm run lint` | Find likely mistakes with ESLint |
| `npm test` | Run the backend tests |
| `npm --prefix frontend test` | Run the web app's tests |
| `node --test test/analysis.test.js` | Run one test file |
| `npm run check` | Run everything CI runs |

## Things that surprise people

- **There are two packages**, the backend in the root and the web app in `frontend/`. Install both.
- **The backend uses `require` and semicolons; the web app uses `import` and none.** Prettier handles the semicolons.
- **Tests must not use the network.** Give an adapter a saved answer instead.
- **A request never waits for an outside service.** Answers come from the cache, which a scheduler fills.
- **[CONTRACT.md](CONTRACT.md)** describes the original split of the work. [reference.md](reference.md) is the current one.
