# Changelog

What changed in each [release](https://github.com/mitarthpathak/CitySync/releases). Versions follow [semantic versioning](https://semver.org/).
Add new changes under an `## Unreleased` heading; [releasing.md](docs/releasing.md) explains the rest.

## Unreleased

- Return every layer for an empty `layers` parameter instead of an empty event list.
- Keep grouped WMO alert markers near the date line when their polygons sit on opposite sides.
- Reject whitespace-only coordinates in local queries.

- Explain why the live signal deck is empty in offline demo mode.

## 1.0.0

The first formal release.

- Live earthquakes, weather, air quality, official alerts, river forecasts and news in one event stream.
- A 3D globe and an "area pulse" for any place, with the reasons behind the score.
- Local detail for Jaipur: wards, waterlogging risk, traffic and visitor estimates, and transit access.
- Every value is marked as live, static, media-reported or estimated.
- An offline demo mode, and backup sources when a service does not answer.
- Desktop and phone layouts.

Known limits: the pulse, links and thresholds are our own estimates, not official warnings.
