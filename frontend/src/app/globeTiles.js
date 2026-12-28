import * as THREE from 'three'
import { MAP_SOURCES } from '../lib/mapSources.js'
import {
  MAP_EDGE,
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
  tileAt,
} from '../lib/tiles.js'

/**
 * The globe's surface as real map tiles, sharper the closer you get, down to single buildings.
 *
 * react-globe.gl has a tile engine of its own, but it stretches every level up to 2.8 times, leaves out tiles
 * at the edge of a narrow screen, never asks again for one that failed and never frees any. Here:
 *   - each view gets the tiles that match its size on screen (lib/tiles.js picks them), the middle first;
 *   - until a tile is there, its spot keeps what it had: the coarser tile, or the finer ones when zooming out;
 *   - requests for places nobody looks at any more are cancelled, failed ones are repeated, old tiles are freed;
 *   - where a server has no closer picture we keep the last real one, and `floor` tells the camera to stop.
 *
 * Under it all lies the globe's own picture (public/textures), which is what shows without a connection.
 */

const MIN_LEVEL = 2
const MOST_IN_VIEW = 130 // tiles of one layer; only a very large window gets there
const LOADS = 12 // at the same time
const UPLOADS = 6 // finished pictures handed to the graphics card per frame, so a burst does not stutter
const FADE_MS = 200
const HEAD_START = 3 // levels. One tile this far up stands in for up to 64 missing ones, so it is fetched first
const NAMES_REACH = 2 // levels. Names from further up would be letters as large as the screen: rather none
const FLAT_LEVEL = 10 // from here on a tile is small enough to be drawn flat; wider ones are cut up to follow the curve
const SLANT_LEVEL = 9 // up to here a view is wide enough to see the ground at a slant near the rim
const RETRY_MS = 3000 // then twice as long each time, up to 16 times
const REOPEN_MS = 30_000 // how often to try again while no server answers
const PROBE_TIMEOUT_MS = 8000
const MODE_SWAP_MS = 2500 // after switching styles the old map stays at most this long under the new one
const MAX_STRETCH = 1.5 // screen pixels per tile pixel at the closest: beyond that it only gets blurry
const PLAIN_FLOOR = 0.6 // without a server: close enough to tell all markers apart. The globe's own picture has no more to show
const POLE_LEVEL = 7 // over a pole there is only the colour of the map's edge, so no closer than for this level
const KEPT = { roomy: 320, tight: 200 } // tiles in memory per layer, a quarter of a megabyte each
const PROBES = [
  { level: 2, x: 1, y: 1 },
  { level: 2, x: 2, y: 1 },
]

const sameBytes = async (a, b) => {
  if (a.size !== b.size) return false
  const [p, q] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map((buffer) => new Uint8Array(buffer))
  return p.every((byte, i) => byte === q[i])
}

async function fetchPicture(url, signal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.blob()
}

async function decode(picture) {
  const image = new Image()
  image.src = URL.createObjectURL(picture)
  try {
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(image.src)
  }
}

/** A refusal can look like a success: OpenStreetMap sends "Access blocked" as a picture. Two different places
 *  with the very same picture are not a map. */
async function serves({ layers: [{ url }] }) {
  try {
    const [a, b] = await Promise.all(
      PROBES.map((tile) => fetchPicture(url(tile), AbortSignal.timeout(PROBE_TIMEOUT_MS))),
    )
    return !(await sameBytes(a, b))
  } catch {
    return false
  }
}

function tileGeometry({ level, x, y }, centre, radius) {
  const cuts = 2 ** Math.max(0, Math.ceil((FLAT_LEVEL - level) / 2)) // keeps the flat pieces within a third of a pixel of the curve
  const rows = Array.from({ length: cuts + 1 }, (_, i) => ({ lat: rowLat(level, y + i / cuts), v: i / cuts }))
  // Maps end at 85 degrees. Their last line of pixels goes on to the pole: sea in the north, ice in the south.
  if (y === 0) rows.unshift({ lat: 90, v: 0 })
  if (y === 2 ** level - 1) rows.push({ lat: -90, v: 1 })
  const points = rows.length * (cuts + 1)
  const position = new Float32Array(points * 3)
  const normal = new Float32Array(points * 3)
  const uv = new Float32Array(points * 2)
  const index = []
  let i = 0
  rows.forEach(({ lat, v }, row) => {
    for (let col = 0; col <= cuts; col++, i++) {
      const d = directionOf(lat, colLng(level, x + col / cuts))
      // Measured from the tile's own middle: this far from the centre of the globe, the graphics card's
      // numbers are half a metre apart, and streets would tremble.
      position.set([(d.x - centre.x) * radius, (d.y - centre.y) * radius, (d.z - centre.z) * radius], i * 3)
      normal.set([d.x, d.y, d.z], i * 3)
      uv.set([col / cuts, v], i * 2)
      if (row < rows.length - 1 && col < cuts) index.push(i, i + cuts + 1, i + 1, i + 1, i + cuts + 1, i + cuts + 2)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

/** One set of tiles from one service: the map itself, or the names over it. */
function createLayer(
  { url, maxLevel, sharpness, photo = false, blank, labels = false },
  { radius, renderer, kept, reduced, changed },
) {
  const group = new THREE.Group()
  const tiles = new Map() // key -> entry; an entry has a mesh once its picture is on the graphics card
  const loading = new Set()
  let arrived = [] // downloaded and decoded, waiting for their turn
  let onScreen = new Set()
  let queue = []
  let blankPicture = null
  let closed = false

  const entryOf = (tile) => {
    const key = keyOf(tile)
    if (!tiles.has(key))
      tiles.set(key, { key, tile, state: 'waiting', mesh: null, tries: 0, retryAt: 0, shownAt: null, usedAt: 0 })
    return tiles.get(key)
  }

  const isBlank = async (picture) => {
    if (!blank) return false
    blankPicture ??= fetchPicture(url(blank)).catch(() => (blankPicture = null))
    const sample = await blankPicture
    return Boolean(sample) && sameBytes(sample, picture)
  }

  async function load(entry) {
    const stop = new AbortController()
    entry.state = 'loading'
    entry.stop = stop
    loading.add(entry)
    try {
      const picture = await fetchPicture(url(entry.tile), stop.signal)
      if (await isBlank(picture)) entry.state = 'empty'
      else {
        entry.image = await decode(picture)
        stop.signal.throwIfAborted()
        entry.state = 'arrived'
        arrived.push(entry)
      }
    } catch {
      if (stop.signal.aborted) {
        // nobody is looking there any more
        if (tiles.get(entry.key) === entry) tiles.delete(entry.key)
      } else {
        const wait = RETRY_MS * 2 ** Math.min(entry.tries++, 4)
        entry.state = 'failed'
        entry.retryAt = performance.now() + wait
        if (!closed) setTimeout(changed, wait)
      }
    } finally {
      loading.delete(entry)
      changed()
    }
  }

  function materialise(entry) {
    const { tile, image } = entry
    const texture = new THREE.Texture(image)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.flipY = false // the geometry counts rows from the top, like the picture
    if (tile.level < SLANT_LEVEL && !labels) texture.anisotropy = 4
    else {
      texture.generateMipmaps = false
      texture.minFilter = THREE.LinearFilter
    }
    texture.needsUpdate = true
    renderer.initTexture(texture)

    const centre = directionOf(
      (rowLat(tile.level, tile.y) + rowLat(tile.level, tile.y + 1)) / 2,
      colLng(tile.level, tile.x + 0.5),
    )
    // Drawn from coarse to fine without looking at depth: the globe underneath hides what is behind it.
    const Material = labels ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial
    const mesh = new THREE.Mesh(
      tileGeometry(tile, centre, radius),
      new Material({ map: texture, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
    )
    mesh.position.set(centre.x * radius, centre.y * radius, centre.z * radius)
    mesh.renderOrder = tile.level
    mesh.frustumCulled = false // pickTiles only names tiles that are in view
    mesh.visible = false
    mesh.raycast = () => {} // clicks belong to the globe and its markers
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    group.add(mesh)
    mesh.updateMatrixWorld(true)
    entry.mesh = mesh
    entry.image = null
    entry.state = 'ready'
  }

  function free(entry) {
    entry.stop?.abort()
    if (entry.mesh) {
      group.remove(entry.mesh)
      entry.mesh.geometry.dispose()
      entry.mesh.material.map.dispose()
      entry.mesh.material.dispose()
      entry.mesh = null
    }
    onScreen.delete(entry)
    tiles.delete(entry.key)
  }

  /** Free what was not looked at for longest, and forget places we only ever heard of. */
  function tidy(useful) {
    const ready = [...tiles.values()].filter((entry) => entry.mesh)
    if (ready.length > kept) {
      ready
        .filter((entry) => !useful.has(entry.key))
        .sort((a, b) => a.usedAt - b.usedAt)
        .slice(0, ready.length - Math.round(kept * 0.85))
        .forEach(free)
    }
    if (tiles.size > kept * 12)
      for (const entry of [...tiles.values()])
        if (!entry.mesh && !loading.has(entry) && !useful.has(entry.key)) tiles.delete(entry.key)
  }

  return {
    group,
    loading,
    load,
    get queue() {
      return queue
    },

    /** Decide what to show and what to fetch for this view. Returns whether the view is complete and still changing. */
    update(view, { now, width, height, opacity }) {
      group.visible = true
      arrived.splice(0, UPLOADS).forEach((entry) => {
        if (tiles.get(entry.key) === entry) materialise(entry)
      })

      const find = (tile) => tiles.get(keyOf(tile))
      const exists = (tile) => find(tile)?.state !== 'empty'
      // The square root is a compromise: twice as fine a screen gets twice as many tiles, not four times.
      const fine = sharpnessFor(
        width,
        height,
        photo && !navigator.connection?.saveData ? sharpness / Math.sqrt(renderer.getPixelRatio()) : sharpness,
        MOST_IN_VIEW,
      )
      // Names that run across two tiles only fit together if both are of the same level.
      const level =
        labels &&
        Math.min(maxLevel, Math.max(MIN_LEVEL, levelFor(view.altitude, placeOf(view.camera).lat, fine, view.focal)))
      const wanted = pickTiles(
        view,
        labels
          ? { minLevel: MIN_LEVEL, maxLevel: level, sharpness: 0, exists }
          : { minLevel: MIN_LEVEL, maxLevel, sharpness: fine, exists },
      )
      const useful = new Set()
      const show = new Set()
      const asked = new Map()
      const ask = (entry, priority) => {
        useful.add(entry.key)
        if (entry.state === 'waiting' || (entry.state === 'failed' && now >= entry.retryAt))
          asked.set(entry, Math.min(priority, asked.get(entry) ?? Infinity))
      }
      let missing = 0

      for (const tile of wanted) {
        const entry = entryOf(tile)
        useful.add(entry.key)
        let above = null // the closest coarser tile we have
        for (let up = 1; tile.level - up >= MIN_LEVEL && !(labels && up > NAMES_REACH); up++) {
          const key = keyOf(ancestorOf(tile, up))
          useful.add(key)
          const ancestor = tiles.get(key)
          if (ancestor) ancestor.usedAt = now
          if (!above && ancestor?.mesh) above = ancestor
        }
        if (entry.mesh) {
          show.add(entry)
          entry.shownAt ??= now
          if (labels || reduced || now - entry.shownAt >= FADE_MS) continue // covers its spot
        } else {
          missing++
          ask(entry, tile.angle)
          if (!labels && tile.level - MIN_LEVEL >= HEAD_START && (!above || tile.level - above.tile.level > HEAD_START))
            ask(entryOf(ancestorOf(tile, HEAD_START)), -1)
        }
        const finer = childrenOf(tile)
          .map(find)
          .filter((child) => child?.mesh)
        finer.forEach((child) => show.add(child))
        if (above && !(labels && finer.length)) show.add(above)
      }
      // Names must not be written twice: a coarser tile that still has to help out replaces those within it.
      if (labels) {
        for (const entry of [...show]) {
          for (let up = 1; up <= NAMES_REACH + 1; up++)
            if (show.has(find(ancestorOf(entry.tile, up)))) {
              show.delete(entry)
              break
            }
        }
      }

      let fading = false
      for (const entry of onScreen) if (!show.has(entry)) entry.mesh.visible = false
      for (const entry of show) {
        entry.shownAt ??= now
        entry.usedAt = now
        const grown = labels || reduced ? 1 : Math.min(1, (now - entry.shownAt) / FADE_MS)
        if (grown < 1) fading = true
        entry.mesh.visible = true
        entry.mesh.material.opacity = grown * opacity
      }
      onScreen = show

      for (const entry of loading) if (!useful.has(entry.key)) entry.stop.abort()
      queue = [...asked].map(([entry, priority]) => ({ entry, priority: labels ? priority + 1 : priority }))
      tidy(useful)
      return { complete: missing === 0, busy: fading || arrived.length > 0 }
    },

    /** The closest level with a real picture of this place, as far as we know. */
    deepest(lat, lng) {
      for (let level = MIN_LEVEL + 1; level <= maxLevel; level++)
        if (tiles.get(keyOf(tileAt(lat, lng, level)))?.state === 'empty') return level - 1
      return maxLevel
    },

    /** Out of use, and out of memory: the browser still has the files if they are needed again. */
    hide() {
      if (!group.visible) return
      group.visible = false
      loading.forEach((entry) => entry.stop.abort())
      queue = []
      arrived = []
      for (const entry of [...tiles.values()]) if (entry.state !== 'empty' && !loading.has(entry)) free(entry)
    },

    dispose() {
      closed = true
      arrived = []
      ;[...tiles.values()].forEach(free)
      group.removeFromParent()
    },
  }
}

/**
 *   scene, renderer, radius   of the globe
 *   reduced                   no fading (prefers-reduced-motion)
 *   onSource(mode, source)    called when a style's tiles start to work, or with null when no server answers
 *
 * Call update() once per frame; it does nothing while neither the view nor the tiles change.
 */
export function createGlobeTiles({ scene, renderer, radius, reduced = false, onSource }) {
  const kept = window.matchMedia?.('(pointer: coarse)').matches ? KEPT.tight : KEPT.roomy
  const stacks = new Map() // mode -> { mode, source: undefined until we know, null while none works, layers, asking, timer }
  let active = null
  let leaving = null // the previous style, still on screen until the new one is complete
  let leaveBy = 0
  let changed = true
  let last = null
  let closed = false
  const matrix = new THREE.Matrix4()
  const frustum = new THREE.Frustum()

  /** Find a source that works for this style, now or later. */
  async function open(stack) {
    if (closed || stack.source || stack.asking) return
    stack.asking = true
    clearTimeout(stack.timer)
    let source = null
    for (const candidate of MAP_SOURCES[stack.mode])
      if (await serves(candidate)) {
        source = candidate
        break
      }
    stack.asking = false
    if (closed) return
    stack.source = source
    if (source) {
      stack.layers = source.layers.map((layer) =>
        createLayer(layer, {
          radius,
          renderer,
          kept,
          reduced,
          changed: () => {
            changed = true
          },
        }),
      )
      stack.layers.forEach((layer) => scene.add(layer.group))
      changed = true
    } else stack.timer = setTimeout(() => open(stack), REOPEN_MS)
    onSource?.(stack.mode, source)
  }
  const reopen = () => stacks.forEach(open)
  window.addEventListener('online', reopen)

  // Groups are drawn in this order, all of them before the night side, the ripples and the markers.
  const raise = (stack, order) =>
    stack.layers.forEach((layer, i) => {
      layer.group.renderOrder = order + i
    })

  function setMode(mode) {
    if (active?.mode === mode) return
    if (leaving?.mode !== mode) leaving?.layers.forEach((layer) => layer.hide()) // else: switched back at once
    leaving = active
    if (leaving) {
      raise(leaving, -20)
      leaving.layers.forEach((layer) => layer.loading.forEach((entry) => entry.stop.abort()))
      leaveBy = performance.now() + MODE_SWAP_MS
    }
    if (!stacks.has(mode)) {
      stacks.set(mode, { mode, layers: [] })
      open(stacks.get(mode))
    }
    active = stacks.get(mode)
    changed = true
  }

  function viewOf(camera, height) {
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const at = camera.position
    return {
      camera: { x: at.x / radius, y: at.y / radius, z: at.z / radius },
      altitude: at.length() / radius - 1,
      focal: focalPx(height, camera.fov),
      planes: frustum.planes
        .slice(0, 4)
        .map(({ normal: { x, y, z }, constant }) => ({ x, y, z, d: constant / radius })),
    }
  }

  return {
    setMode,

    /** `names`: how visible the place names are, 0 to 1. */
    update(camera, { width, height, names = 1 }) {
      const now = performance.now()
      const { x, y, z } = camera.position
      const still =
        last &&
        last.x === x &&
        last.y === y &&
        last.z === z &&
        last.width === width &&
        last.height === height &&
        last.names === names
      if (still && !changed) return
      last = { x, y, z, width, height, names }
      changed = false
      if (leaving && (now > leaveBy || !leaving.layers.length)) {
        leaving.layers.forEach((layer) => layer.hide())
        leaving = null
      }
      if (leaving) changed = true
      if (!active?.layers.length) return

      raise(active, -10)
      const view = viewOf(camera, height)
      let complete = true
      active.layers.forEach((layer, i) => {
        const isNames = active.source.layers[i].labels
        if (isNames && names <= 0) {
          layer.hide()
          return
        }
        const state = layer.update(view, { now, width, height, opacity: isNames ? names : 1 })
        if (!isNames && !state.complete) complete = false
        if (state.busy) changed = true
      })
      if (complete && leaving) leaveBy = Math.min(leaveBy, now + FADE_MS)

      let free = LOADS - active.layers.reduce((sum, layer) => sum + layer.loading.size, 0)
      const queue = active.layers.flatMap((layer) =>
        layer.group.visible ? layer.queue.map((item) => ({ ...item, layer })) : [],
      )
      for (const { layer, entry } of queue.sort((a, b) => a.priority - b.priority)) {
        if (free-- <= 0) break
        layer.load(entry)
      }
    },

    /** The lowest altitude that still shows something real at this place. */
    floor(lat, lng, height, fov) {
      if (active?.source === null) return PLAIN_FLOOR
      const focal = focalPx(height, fov)
      if (Math.abs(lat) > MAP_EDGE) return altitudeFor(POLE_LEVEL, 0, MAX_STRETCH, focal)
      return active?.layers.length ? altitudeFor(active.layers[0].deepest(lat, lng), lat, MAX_STRETCH, focal) : 0
    },

    dispose() {
      closed = true
      window.removeEventListener('online', reopen)
      stacks.forEach((stack) => {
        clearTimeout(stack.timer)
        stack.layers.forEach((layer) => layer.dispose())
      })
      stacks.clear()
    },
  }
}
