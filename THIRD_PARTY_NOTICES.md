# Third-party notices

CitySync's own code is under the [MIT License](LICENSE). The data and pictures below belong to others and keep their own terms.

## Stored in this repository

| Files | Source | Terms |
| --- | --- | --- |
| `data/jaipur-exposure.json`, `data/places.json`, `data/access-destinations.json` | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), through Overpass and Nominatim | Open Database License (ODbL) 1.0 |
| `data/jaipur-ward-population.json`, `data/alert-area-population.json` | [WorldPop](https://www.worldpop.org) | CC BY 4.0 |
| `scripts/jaipur-wards-2024.kml`, `frontend/public/data/jaipur-wards.geojson` | [OpenCity.in, Jaipur Municipal Corporation wards map](https://data.opencity.in/dataset/jaipur-municipal-corporation-wards-map) | The build script calls it public domain. **To confirm** |
| `data/jctsl-ptal.json`, `frontend/public/data/jctsl-routes.geojson` | [JCTSL-PTAL by SoniAnmol](https://github.com/SoniAnmol/JCTSL-PTAL) | **To confirm** |
| `earth-plain.webp` in `frontend/public/textures/` | Drawn from [Natural Earth](https://www.naturalearthdata.com/) | Public domain |
| `city-lights*.webp` in the same folder | NASA Black Marble | [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) |
| `earth-blue-marble*.jpg`, `earth-day.jpg`, `earth-topology.png` in the same folder | Origin not recorded; the names suggest NASA Blue Marble | **To confirm** |

"To confirm" means that nobody has checked the terms yet. Settle these before a release.

## Loaded while the app runs

Map tiles come from OpenStreetMap and Esri, and live data from the services listed in `lib/sources.js`. Their credit must stay
visible in the app. Some, such as Open-Meteo's free service, have their own limits on commercial use.

## Packages

The npm packages are not stored here. Most are MIT, ISC, BSD or Apache 2.0. Two need attention: **react-leaflet** is under the
Hippocratic License 2.1, which limits what the software may be used for, and `@vercel/analytics` is under MPL 2.0.
