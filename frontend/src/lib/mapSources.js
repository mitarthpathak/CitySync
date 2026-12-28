/**
 * Where the globe's map tiles come from: free services that need no key. For each map style the sources are
 * listed best first; the next one is used when a server is down or refuses us (app/globeTiles.js checks).
 *
 *   url(tile)   address of tile { level, x, y }
 *   maxLevel    deepest level the service offers; 19 is about 30 cm per pixel. Outside cities there is often less
 *   sharpness   how many screen pixels (CSS) a tile pixel may cover. Maps with writing get more, or it is too small to read
 *   photo       no writing in it: finer tiles on a sharper screen
 *   blank       a tile that cannot exist. Where Esri has no picture it sends one that says "Map data not yet
 *               available" and calls it a success, so we fetch this one to know what that looks like
 *   labels      place names on a clear background, drawn over the layer before
 */

// Esri speaks HTTP/1.1, which a browser limits to six requests per address; both addresses are the same service.
const esri =
  (service) =>
  ({ level, x, y }) =>
    `https://${(x + y) % 2 ? 'services' : 'server'}.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/${level}/${y}/${x}`
const ANTARCTICA_CLOSE_UP = { level: 23, x: 0, y: 2 ** 23 - 1 }

const OSM = {
  // OpenStreetMap asks for exactly this address, and for its credit to be in plain sight:
  // https://operations.osmfoundation.org/policies/tiles/
  layers: [
    { url: ({ level, x, y }) => `https://tile.openstreetmap.org/${level}/${x}/${y}.png`, maxLevel: 19, sharpness: 1.4 },
  ],
  credit: { text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
}

const ESRI_STREETS = {
  layers: [{ url: esri('World_Street_Map'), maxLevel: 19, sharpness: 1.4, blank: ANTARCTICA_CLOSE_UP }],
  credit: { text: 'Esri, HERE, Garmin, USGS, © OpenStreetMap contributors' },
}

const ESRI_IMAGERY = {
  layers: [
    { url: esri('World_Imagery'), maxLevel: 19, sharpness: 1.2, photo: true, blank: ANTARCTICA_CLOSE_UP },
    {
      url: esri('Reference/World_Boundaries_and_Places'),
      maxLevel: 19,
      sharpness: 1.6,
      blank: ANTARCTICA_CLOSE_UP,
      labels: true,
    },
  ],
  credit: { text: 'Esri, Vantor, Earthstar Geographics, and the GIS User Community' },
  labelCredit: { text: 'Names: HERE, Garmin, © OpenStreetMap contributors' },
}

export const MAP_SOURCES = { normal: [OSM, ESRI_STREETS], satellite: [ESRI_IMAGERY] }
