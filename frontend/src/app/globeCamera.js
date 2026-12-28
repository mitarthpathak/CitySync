import * as THREE from 'three'
import { smoothstep } from '../lib/tiles.js'

/**
 * Moves the camera like a map's, from space down to a street.
 *
 * globe.gl's own zoom moves the camera by a share of its distance to the CENTRE of the globe, which is fine
 * from space and useless near the ground: at 6 km up, one notch of the wheel is hundreds of metres too far. Here
 * every step changes the height above the ground by the same share, and the place under the cursor, or
 * between two fingers, stays where it is. Close up, a drag holds on to the ground the same way. From further
 * out turning the globe is still globe.gl's job (OrbitControls): there a swipe should carry it a good way round.
 */

const WHEEL = 0.0035 // per pixel of wheel travel: one notch (100 px) brings the ground 30% closer
const TOUCHPAD_PINCH = 5 // a pinch on a touchpad arrives as a wheel event with ctrl held and far smaller numbers
const WHEEL_MOST = 300 // pixels taken from one event, so a wild flick does not fall out of the sky
const LINE_PX = 33 // Firefox may count the wheel in lines, three to a notch
const TAP = { zoom: 0.35, apart: 24, within: 320, slop: 8 } // double click or double tap: px between them, ms, px a finger may slip
const EASE_MS = 90
const LISTEN_MS = 1500 // after a zoom: news that there is no closer picture here still lifts the camera back up
const HOLD_BELOW = 0.3 // altitude (globe radii) from which a drag holds the ground
const FAR_SPIN = 0.3 // globe.gl's drag speed, times the altitude
const COAST_MS = 220 // a flicked map glides on, losing two thirds of its speed in this time
const TRAIL_MS = 80 // the last stretch of a drag, which decides how fast it was let go
const NEAR_SHARE = 0.05 // of the height: how close to the camera drawing starts
const EDGE_SLANT = 0.25 // near the rim of the globe a pixel is hundreds of kilometres: no holding on to a place there
const POLE = Math.sin((89.5 * Math.PI) / 180) // straight above a pole there is no "north up"

/**
 *   lowest()   the altitude (globe radii) where the last real picture of the place below ends
 *   highest    the furthest out
 *   reduced()  true: no easing, no gliding on
 */
export function createGlobeCamera({ globe, lowest, highest, reduced }) {
  const camera = globe.camera()
  const controls = globe.controls()
  const canvas = globe.renderer().domElement
  const radius = globe.getGlobeRadius()
  const turn = new THREE.Quaternion()
  const fingers = new Map() // pointer id -> { x, y }; a pressed mouse button counts as one
  let held = null // { ground, reach, trail }: what the fingers have hold of
  let press = null // { x, y }: a press that is still a tap
  let tapped = null // { x, y, at }: the last tap
  let goal = null // the altitude we are easing towards
  let hold = null // { ground, x, y }: keep this place under this point of the screen meanwhile
  let floor = 0 // lowest() when we last looked
  let until = 0
  let frame = 0
  let last = 0

  // ---- where things are ----------------------------------------------------------

  const altitudeNow = () => camera.position.length() / radius - 1
  /** After a drag from a city out into the country we may already be too low: then closer does nothing, but we are not thrown up either. */
  const within = (altitude) => {
    floor = lowest()
    return Math.min(highest, Math.max(Math.min(floor, altitudeNow()), altitude))
  }

  /** A point of the page in screen units: -1 to 1 across, and up. */
  const screenPoint = (clientX, clientY) => {
    const box = canvas.getBoundingClientRect()
    return { x: ((clientX - box.left) / box.width) * 2 - 1, y: 1 - ((clientY - box.top) / box.height) * 2 }
  }

  /** The place seen at a point of the screen, as a direction from the centre; null beside the globe or at its rim. */
  function groundAt({ x, y }) {
    const ray = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize()
    const along = -ray.dot(camera.position)
    const behind = camera.position.lengthSq() - radius * radius
    const inside = along * along - behind
    if (along <= 0 || inside <= 0) return null
    const slant = Math.sqrt(inside) / radius
    if (slant < EDGE_SLANT) return null
    return ray
      .multiplyScalar(behind / (along + Math.sqrt(inside)))
      .add(camera.position)
      .normalize()
  }

  // ---- moving the camera ------------------------------------------------------------

  function place(direction, altitude) {
    if (Math.abs(direction.y) > POLE) {
      const flat = Math.sqrt(1 - POLE * POLE) / Math.max(1e-9, Math.hypot(direction.x, direction.z))
      direction.set(direction.x * flat, Math.sign(direction.y) * POLE, direction.z * flat)
    }
    camera.position.copy(direction).multiplyScalar(radius * (1 + altitude))
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
  }

  /** To this altitude, turned so that `keep.ground` is seen at the point `keep` of the screen. */
  function move(altitude, keep) {
    place(camera.position.clone().normalize(), altitude)
    // North stays up, which undoes a little of each turn: a few rounds and it fits.
    for (let round = 0; keep && round < 5; round++) {
      const under = groundAt(keep)
      if (!under || under.distanceTo(keep.ground) < 1e-9) break
      place(camera.position.clone().normalize().applyQuaternion(turn.setFromUnitVectors(under, keep.ground)), altitude)
    }
    controls.dispatchEvent({ type: 'change' }) // globe.gl passes it on: onZoom, and what is hidden behind the globe
  }

  /** Time since the last step. The clock of a frame can lie a little before the event that asked for it. */
  function passed(now) {
    const ms = Math.min(64, Math.max(0, now - last))
    last = Math.max(last, now)
    return ms
  }

  function ease(now) {
    const share = reduced() ? 1 : 1 - Math.exp(-passed(now) / EASE_MS)
    const low = lowest()
    if (low > floor) {
      floor = low
      goal = Math.max(goal, low)
    }
    const altitude = altitudeNow()
    const off = Math.abs(Math.log(goal / altitude))
    if (off > 1e-6) move(off < 0.002 ? goal : altitude * (goal / altitude) ** share, hold)
    if (off <= 1e-6 && now > until) stop()
    else frame = requestAnimationFrame(ease)
  }

  function easeTo(altitude) {
    goal = altitude
    until = performance.now() + LISTEN_MS
    if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(ease)
    }
  }

  /** Glide on after a flick. `trail`: where the middle of the fingers was, [{ x, y, time }]. */
  function coast(trail, now) {
    const to = trail.at(-1)
    if (reduced() || now - to.time > TRAIL_MS) return // it had come to rest before it was let go
    const from = trail.findLast(({ time }) => to.time - time >= TRAIL_MS / 2) ?? trail[0]
    const ms = Math.max(1, to.time - from.time)
    const speed = { x: (to.x - from.x) / ms, y: (to.y - from.y) / ms }
    last = performance.now()
    const glide = (time) => {
      const step = passed(time)
      const slower = Math.exp(-step / COAST_MS)
      speed.x *= slower
      speed.y *= slower
      const ground = groundAt({ x: 0, y: 0 })
      if (ground) move(altitudeNow(), { x: speed.x * step, y: speed.y * step, ground })
      if (Math.hypot(speed.x, speed.y) * canvas.clientHeight < 0.01) stop()
      else frame = requestAnimationFrame(glide)
    }
    frame = requestAnimationFrame(glide)
  }

  function stop() {
    cancelAnimationFrame(frame)
    frame = 0
    goal = null
    hold = null
  }

  /** The visitor moves the globe now: end the slow spin, what is left of a swipe, and a flight, all where they are. */
  function take() {
    const here = camera.position.clone()
    controls.autoRotate = false
    controls.enableDamping = false // now update() does what is left of a swipe in one go, and forgets it
    controls.update()
    controls.enableDamping = true
    camera.position.copy(here)
    globe.pointOfView(globe.pointOfView(), 0)
    move(altitudeNow())
  }

  /** `factor` < 1 goes closer. With a point of the page, the place under it stays under it. */
  function zoomBy(factor, clientX, clientY) {
    if (goal === null) {
      stop()
      take()
    }
    const point = clientX === undefined ? null : screenPoint(clientX, clientY)
    const ground = point && groundAt(point)
    hold = ground && { ...point, ground }
    easeTo(within((goal ?? altitudeNow()) * factor))
  }

  // ---- wheel, mouse and fingers --------------------------------------------------------

  const onWheel = (event) => {
    event.preventDefault()
    const unit = event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? canvas.clientHeight : 1
    const travel = event.deltaY * unit * (event.ctrlKey ? TOUCHPAD_PINCH : 1)
    zoomBy(Math.exp(Math.min(WHEEL_MOST, Math.max(-WHEEL_MOST, travel)) * WHEEL), event.clientX, event.clientY)
  }

  const between = () => {
    const [a, b = a] = fingers.values()
    return { ...screenPoint((a.x + b.x) / 2, (a.y + b.y) / 2), spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
  }
  /** Take hold of the ground with the fingers that are down now: one drags it, two zoom as well. */
  const grab = ({ timeStamp: time }) => {
    if (!fingers.size || (fingers.size === 1 && controls.enableRotate)) {
      held = null
      return
    }
    const { x, y, spread } = between()
    held = { ground: groundAt({ x, y }), reach: altitudeNow() * spread, trail: [{ x, y, time }] } // height times spread stays the same
  }

  const onDown = (event) => {
    stop()
    take()
    if (event.pointerType === 'mouse' && event.button !== 0) return
    press = event.isPrimary ? { x: event.clientX, y: event.clientY } : null
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    grab(event)
  }
  const onMove = (event) => {
    const finger = fingers.get(event.pointerId)
    if (!finger) return
    finger.x = event.clientX
    finger.y = event.clientY
    if (!held) return
    const at = between()
    held.trail.push({ x: at.x, y: at.y, time: event.timeStamp })
    move(
      fingers.size > 1 ? within(held.reach / at.spread) : altitudeNow(),
      held.ground && { ...at, ground: held.ground },
    )
  }
  const onUp = (event) => {
    if (!fingers.has(event.pointerId)) return
    const pinched = fingers.size > 1
    const trail = held?.trail
    const tap =
      press &&
      event.isPrimary &&
      event.type === 'pointerup' &&
      !pinched &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) < TAP.slop
    press = null
    fingers.delete(event.pointerId)
    grab(event) // with the finger that is left, if any
    if (pinched) easeTo(altitudeNow())
    else if (tap) onTap(event)
    else if (trail) coast(trail, event.timeStamp)
  }
  /** Two taps in one place. Not every phone reports a double tap as a double click, so we count ourselves. */
  const onTap = ({ clientX: x, clientY: y, timeStamp: time }) => {
    const again = tapped && time - tapped.time < TAP.within && Math.hypot(x - tapped.x, y - tapped.y) < TAP.apart
    tapped = again ? null : { x, y, time }
    if (again) zoomBy(TAP.zoom, x, y)
  }

  const listeners = { wheel: onWheel, pointerdown: onDown, pointermove: onMove, pointerup: onUp, pointercancel: onUp }
  Object.entries(listeners).forEach(([type, listener]) => canvas.addEventListener(type, listener, { passive: false }))

  controls.enablePan = false
  controls.enableZoom = false
  controls.touches = { ...controls.touches, TWO: null } // two fingers are ours
  controls.minDistance = radius
  controls.maxDistance = radius * (1 + highest)

  return {
    zoomBy,
    stop,

    /** Call whenever the height changes (onZoom). */
    settle(altitude) {
      const grip = Math.tan((camera.fov * Math.PI) / 360) / Math.PI // times the altitude: exactly as fast as the pointer
      controls.rotateSpeed = altitude * (grip + (FAR_SPIN - grip) * smoothstep(HOLD_BELOW, 1.2, altitude))
      controls.enableRotate = altitude >= HOLD_BELOW
      camera.near = altitude * radius * NEAR_SHARE
      camera.updateProjectionMatrix()
    },

    dispose() {
      stop()
      Object.entries(listeners).forEach(([type, listener]) => canvas.removeEventListener(type, listener))
    },
  }
}
