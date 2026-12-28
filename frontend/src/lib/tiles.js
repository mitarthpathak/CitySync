/**
 * Which map tiles a view of the globe needs. Plain arithmetic: no three.js, no DOM (test/tiles.test.js).
 *
 * Tiles are the usual Web Mercator squares: level z cuts the world into 2^z by 2^z of them, 256 pixels
 * each. Lengths are in globe radii with the centre of the globe at 0, so an altitude of 1 is 6,371 km.
 */

export const TILE_PX = 256
const RAD = Math.PI / 180
const SLANT_FLOOR = 0.1 // ground seen edge-on still keeps its full width, so it never counts as nothing
const SHAPES_KEPT = 6000

/** 0 up to `from`, 1 from `to` on, and gently between them. */
export function smoothstep(from, to, value) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** Direction from the centre of the globe to a place, on three-globe's axes (y is north, z is 0°E). */
export function directionOf(lat, lng) {
  const out = Math.cos(lat * RAD)
  return { x: out * Math.sin(lng * RAD), y: Math.sin(lat * RAD), z: out * Math.cos(lng * RAD) }
}

export function placeOf({ x, y, z }) {
  return { lat: Math.asin(y / Math.hypot(x, y, z)) / RAD, lng: Math.atan2(x, z) / RAD }
}

/** Latitude of the top edge of row `y`; row 0 starts at 85.05°N, where the projection ends. */
export const rowLat = (level, y) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** level))) / RAD
export const MAP_EDGE = rowLat(0, 0)
/** What a row covers: the first and the last one also stand in for the pole beyond them, where maps have nothing. */
const northOf = (level, y) => (y === 0 ? 90 : rowLat(level, y))
const southOf = (level, y) => (y === 2 ** level - 1 ? -90 : rowLat(level, y + 1))
/** Longitude of the left edge of column `x`. */
export const colLng = (level, x) => (360 * x) / 2 ** level - 180

export const keyOf = ({ level, x, y }) => `${level}/${x}/${y}`

export function tileAt(lat, lng, level) {
  const n = 2 ** level
  const index = (part) => Math.min(n - 1, Math.max(0, Math.floor(part * n)))
  return {
    level,
    x: index(((((lng + 180) % 360) + 360) % 360) / 360),
    y: index((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2),
  }
}

/** The tile `up` levels above, the one this tile is a part of. */
export const ancestorOf = ({ level, x, y }, up = 1) => ({
  level: level - up,
  x: Math.floor(x / 2 ** up),
  y: Math.floor(y / 2 ** up),
})

export const childrenOf = ({ level, x, y }) => [
  { level: level + 1, x: 2 * x, y: 2 * y },
  { level: level + 1, x: 2 * x + 1, y: 2 * y },
  { level: level + 1, x: 2 * x, y: 2 * y + 1 },
  { level: level + 1, x: 2 * x + 1, y: 2 * y + 1 },
]

/** Width of one tile pixel on the ground. */
export const texelSize = (level, lat) => (2 * Math.PI * Math.cos(lat * RAD)) / (TILE_PX * 2 ** level)

/** How wide something 1 radius wide looks from 1 radius away, in screen pixels. */
export const focalPx = (heightPx, fovDeg) => heightPx / (2 * Math.tan((fovDeg * RAD) / 2))

/** The altitude at which one pixel of this level, straight below, covers `stretch` screen pixels. */
export const altitudeFor = (level, lat, stretch, focal) => (texelSize(level, lat) * focal) / stretch

/** The first level whose pixels, straight below, cover no more than `sharpness` screen pixels. */
export const levelFor = (altitude, lat, sharpness, focal) =>
  Math.ceil(Math.log2((texelSize(0, lat) * focal) / (altitude * sharpness)))

/** A very large window would need hundreds of tiles: past `most`, let each one cover a bit more of it. */
export const sharpnessFor = (widthPx, heightPx, wanted, most) =>
  Math.max(wanted, (2 * Math.sqrt((widthPx * heightPx) / most)) / TILE_PX)

// Where a tile is and how far it reaches from its middle: the same answer every frame, so remembered.
const shapes = new Map()
function shapeOf(tile) {
  const key = keyOf(tile)
  let shape = shapes.get(key)
  if (shape) return shape
  const { level, x, y } = tile
  const [north, south] = [northOf(level, y), southOf(level, y)]
  const [west, east] = [colLng(level, x), colLng(level, x + 1)]
  const centre = directionOf((north + south) / 2, (west + east) / 2)
  let nearest = 1 // smallest dot product: the corner furthest from the middle
  for (const lat of [north, south]) {
    const corner = directionOf(lat, west) // east is its mirror image
    nearest = Math.min(nearest, corner.x * centre.x + corner.y * centre.y + corner.z * centre.z)
  }
  const reach = Math.acos(nearest)
  const lowest = north > 0 && south < 0 ? 0 : Math.min(Math.abs(north), Math.abs(south))
  shape = { ...centre, reach, chord: 2 * Math.sin(reach / 2), texel: texelSize(level, lowest) }
  if (shapes.size >= SHAPES_KEPT) shapes.clear()
  shapes.set(key, shape)
  return shape
}

/** null when the tile is out of sight, else how far off the middle it is and how large its pixels look. */
function lookAt({ camera, altitude, focal, planes }, tile) {
  const shape = shapeOf(tile)
  for (const p of planes) if (p.x * shape.x + p.y * shape.y + p.z * shape.z + p.d < -shape.chord) return null
  const r = 1 + altitude
  const angle = Math.acos(Math.min(1, (camera.x * shape.x + camera.y * shape.y + camera.z * shape.z) / r))
  const nearest = Math.max(0, angle - shape.reach)
  if (nearest > Math.acos(1 / r)) return null // below the horizon
  const half = Math.sin(nearest / 2)
  const distance = Math.sqrt(altitude * altitude + 4 * r * half * half)
  const slant = (altitude - 2 * r * half * half) / distance // 1 straight below the camera, 0 at the horizon
  return { angle, stretch: ((shape.texel * focal) / distance) * Math.sqrt(Math.max(SLANT_FLOOR, slant)) }
}

/**
 * The tiles that show this view at its natural sharpness: small ones below the camera, larger ones towards
 * the edge of the disc, where the ground is further away and seen at a slant.
 *
 *   view       { camera: {x,y,z}, altitude, focal: focalPx(), planes: [{x,y,z,d}] } (sides of the view, facing in)
 *   sharpness  how many screen pixels a tile pixel may cover before the next level takes over. 0: always,
 *              so that all of them come out at `maxLevel`
 *   exists     (tile) => false where the server has nothing: there the tile above stays part of the answer
 *
 * Each result is { level, x, y, angle }, angle being the distance from the middle of the view in radians.
 */
export function pickTiles(view, { minLevel, maxLevel, sharpness, exists = () => true }) {
  const picked = []
  const visit = (tile) => {
    const seen = lookAt(view, tile)
    if (!seen) return
    if (tile.level >= maxLevel || seen.stretch <= sharpness) {
      picked.push({ ...tile, angle: seen.angle })
      return
    }
    const children = childrenOf(tile).filter(exists)
    if (children.length < 4) picked.push({ ...tile, angle: seen.angle })
    children.forEach(visit)
  }
  const n = 2 ** minLevel
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) visit({ level: minLevel, x, y })
  return picked
}
