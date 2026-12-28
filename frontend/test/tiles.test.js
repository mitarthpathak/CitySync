import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  altitudeFor,
  ancestorOf,
  childrenOf,
  colLng,
  directionOf,
  focalPx,
  keyOf,
  levelFor,
  pickTiles,
  placeOf,
  rowLat,
  sharpnessFor,
  texelSize,
  tileAt,
} from '../src/lib/tiles.js'
import { MAP_SOURCES } from '../src/lib/mapSources.js'

const JAIPUR = [26.9124, 75.7873]
const DESKTOP = { width: 1440, height: 860 }
const PHONE = { width: 412, height: 860 }
const FOV = 50 // globe.gl's camera
const RANGE = { minLevel: 2, maxLevel: 19 }

/** The camera straight above a place: `view` is what globeTiles.js hands to pickTiles, `seen` are places all over the screen. */
function look([lat, lng], km, { width, height }) {
  const altitude = km / 6371
  const camera = new THREE.PerspectiveCamera(FOV, width / height, altitude / 20, 10)
  const { x, y, z } = directionOf(lat, lng)
  camera.position.set(x, y, z).multiplyScalar(1 + altitude)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const { planes } = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  const view = {
    camera: camera.position,
    altitude,
    focal: focalPx(height, FOV),
    planes: planes.slice(0, 4).map(({ normal, constant }) => ({ x: normal.x, y: normal.y, z: normal.z, d: constant })),
  }
  const seen = []
  for (let i = -0.98; i < 1; i += 0.098) {
    for (let j = -0.98; j < 1; j += 0.098) {
      const ray = new THREE.Vector3(i, j, 0.5).unproject(camera).sub(camera.position).normalize()
      const along = -ray.dot(camera.position)
      const behind = camera.position.lengthSq() - 1
      const inside = along * along - behind
      if (inside > 0) seen.push(placeOf(ray.multiplyScalar(behind / (along + Math.sqrt(inside))).add(camera.position)))
    }
  }
  return { view, seen }
}

/** Which of the picked tiles this place lies on. */
function under({ lat, lng }, picked) {
  const spot = tileAt(lat, lng, RANGE.maxLevel)
  const keys = Array.from({ length: RANGE.maxLevel - RANGE.minLevel + 1 }, (_, up) => keyOf(ancestorOf(spot, up)))
  return picked.filter((tile) => keys.includes(keyOf(tile)))
}

test('a tile, the place it shows, its parts and what it is a part of', () => {
  assert.deepEqual(tileAt(...JAIPUR, 4), { level: 4, x: 11, y: 6 })
  assert.deepEqual(tileAt(89, 540, 3), { level: 3, x: 0, y: 0 }, 'beyond the edge of the map: the nearest tile')
  for (const [lat, lng] of [JAIPUR, [0, 0], [-33.87, 151.21], [64.15, -21.94]]) {
    const back = placeOf(directionOf(lat, lng))
    assert.ok(Math.abs(back.lat - lat) < 1e-9 && Math.abs(back.lng - lng) < 1e-9)
    for (const level of [2, 9, 18]) {
      const tile = tileAt(lat, lng, level)
      assert.ok(rowLat(level, tile.y) >= lat && lat >= rowLat(level, tile.y + 1), `row of ${keyOf(tile)}`)
      assert.ok(colLng(level, tile.x) <= lng && lng < colLng(level, tile.x + 1), `column of ${keyOf(tile)}`)
      assert.ok(childrenOf(tile).some((child) => keyOf(child) === keyOf(tileAt(lat, lng, level + 1))))
      childrenOf(tile).forEach((child) => assert.equal(keyOf(ancestorOf(child)), keyOf(tile)))
    }
  }
})

test('every spot on the screen lies on exactly one tile: at any height, across the date line, over the poles', () => {
  for (const screen of [DESKTOP, PHONE]) {
    for (const place of [JAIPUR, [-54, 179.9], [88, 20], [-84.9, -170]]) {
      for (const km of [20_000, 5000, 600, 30, 0.5]) {
        const { view, seen } = look(place, km, screen)
        const picked = pickTiles(view, { ...RANGE, sharpness: 1.4 })
        assert.ok(seen.length > 40)
        for (const spot of seen)
          assert.equal(under(spot, picked).length, 1, `${spot.lat},${spot.lng} from ${km} km over ${place}`)
      }
    }
  }
})

test('the closer, the sharper, without a flood of tiles', () => {
  const sharpness = 1.2
  let before = 0
  for (const km of [12_000, 3000, 700, 150, 30, 6, 1, 0.25]) {
    const { view } = look(JAIPUR, km, DESKTOP)
    const picked = pickTiles(view, { ...RANGE, sharpness })
    const [below] = under({ lat: JAIPUR[0], lng: JAIPUR[1] }, picked)
    const stretch = (texelSize(below.level, JAIPUR[0]) * view.focal) / view.altitude // screen pixels per picture pixel
    assert.ok(stretch <= sharpness && stretch > sharpness / 3, `${stretch} at ${km} km`)
    assert.ok(below.level > before, `level ${below.level} at ${km} km`)
    assert.ok(picked.length <= 90, `${picked.length} tiles at ${km} km`)
    before = below.level
  }
  // A huge screen gets larger pixels instead of hundreds of tiles; an ordinary one is left alone.
  assert.equal(sharpnessFor(DESKTOP.width, DESKTOP.height, sharpness, 130), sharpness)
  const wall = { width: 5120, height: 2880 }
  const coarser = sharpnessFor(wall.width, wall.height, sharpness, 130)
  assert.ok(coarser > sharpness)
  for (const km of [12_000, 700, 6])
    assert.ok(pickTiles(look(JAIPUR, km, wall).view, { ...RANGE, sharpness: coarser }).length <= 200)
})

test('where the server has no closer picture the last real one stays, and the camera stops there', () => {
  const { view, seen } = look(JAIPUR, 2, DESKTOP)
  const picked = pickTiles(view, {
    ...RANGE,
    sharpness: 1.2,
    exists: ({ level, x }) => level <= 13 || (level === 14 && x % 2 === 0),
  })
  assert.ok(picked.every(({ level }) => level === 13 || level === 14))
  for (const spot of seen)
    assert.ok(
      under(spot, picked).some(({ level }) => level === 13),
      'the coarser tile fills the gaps between the finer ones',
    )

  const focal = focalPx(DESKTOP.height, FOV)
  for (const [level, lat] of [
    [13, 0],
    [17, 26.9],
    [19, -51],
  ]) {
    const end = altitudeFor(level, lat, 1.5, focal)
    assert.equal(levelFor(end * 1.001, lat, 1.5, focal), level)
    assert.equal(levelFor(end * 0.999, lat, 1.5, focal), level + 1)
  }
})

test('names come out at one level for the whole view, or words would be cut at the seams', () => {
  const picked = pickTiles(look(JAIPUR, 40, PHONE).view, { minLevel: 2, maxLevel: 11, sharpness: 0 })
  assert.ok(picked.length > 1 && picked.every(({ level }) => level === 11))
})

test('map sources: no key, credited, and the right address for a tile', () => {
  const tile = { level: 12, x: 2910, y: 1723 }
  const [openStreetMap, streets] = MAP_SOURCES.normal
  const [imagery] = MAP_SOURCES.satellite
  assert.equal(openStreetMap.layers[0].url(tile), 'https://tile.openstreetmap.org/12/2910/1723.png') // their rules ask for exactly this
  assert.match(openStreetMap.credit.text, /OpenStreetMap contributors/)
  assert.equal(openStreetMap.credit.href, 'https://www.openstreetmap.org/copyright')
  for (const [source, service] of [
    [streets, 'World_Street_Map'],
    [imagery, 'World_Imagery'],
  ]) {
    // Esri: row before column
    assert.match(
      source.layers[0].url(tile),
      new RegExp(
        `^https://(server|services)\\.arcgisonline\\.com/ArcGIS/rest/services/${service}/MapServer/tile/12/1723/2910$`,
      ),
    )
  }
  for (const { layers, credit, labelCredit } of Object.values(MAP_SOURCES).flat()) {
    assert.ok(credit.text)
    assert.equal(
      Boolean(labelCredit?.text),
      layers.some(({ labels }) => labels),
    )
    for (const { url, blank, maxLevel } of layers) {
      const address = new URL(url(tile))
      assert.equal(address.protocol, 'https:')
      assert.equal(address.search, '')
      if (blank) assert.ok(blank.level > maxLevel, 'never a tile we would show')
    }
  }
})
