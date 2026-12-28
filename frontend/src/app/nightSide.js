import * as THREE from 'three'
import { subsolarPoint } from '../lib/sky.js'
import { smoothstep } from '../lib/tiles.js'

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalWorld;
void main() {
  vUv = uv;
  vNormalWorld = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

// light: 1 where the sun is up, 0 once it is ~12 degrees below the horizon (the end of dusk).
const FRAGMENT = /* glsl */ `
uniform sampler2D lights;
uniform vec3 sun;
uniform float shade;
uniform float glow;
varying vec2 vUv;
varying vec3 vNormalWorld;
void main() {
  float height = dot(normalize(vNormalWorld), sun);
  float night = 1.0 - smoothstep(-0.2, 0.06, height);
  float city = texture2D(lights, vUv).r * glow * night;
  float dusk = smoothstep(-0.16, -0.02, height) * (1.0 - smoothstep(-0.02, 0.12, height));
  vec3 color = vec3(0.001, 0.003, 0.013) + mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.8, 0.45), city) * city * 1.5 + vec3(0.55, 0.2, 0.06) * dusk * 0.4;
  float alpha = max(night * shade, min(1.0, city * 1.8));
  gl_FragColor = vec4(color, max(alpha, dusk * 0.16));
  #include <colorspace_fragment>
}`

/**
 * The half of the planet where it is night at this moment, with its city lights: a shell just over
 * the map, under the event markers. The sun's position is computed (lib/sky.js), so the line between
 * day and night is where it really is. The lights are taken from NASA's Black Marble composite, not live.
 *
 * It belongs to the satellite photo only: over the street map it just greys out the labels. It stays
 * hidden until setView({ visible: true }), and the photo of the lights is not downloaded before that.
 *
 * toWorld(lat, lng) -> { x, y, z } comes from the globe, so both agree on where a place is.
 */
export function createNightSide({ radius, toWorld, texture }) {
  let lights = null
  const uniforms = {
    lights: { value: null },
    sun: { value: new THREE.Vector3(1, 0, 0) },
    shade: { value: 0.8 },
    glow: { value: 1 },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.0012, 96, 64), material)
  mesh.rotation.y = -Math.PI / 2 // three-globe turns its own sphere the same way
  mesh.renderOrder = -1 // before the event sprites, which are transparent too
  mesh.raycast = () => {} // clicks belong to the globe and its markers
  mesh.visible = false
  const follow = () => {
    const { lat, lng } = subsolarPoint()
    const p = toWorld(lat, lng)
    uniforms.sun.value.set(p.x, p.y, p.z).normalize()
  }
  follow()
  return {
    mesh,
    follow,
    /**
     * Closer in, the photo of the lights is coarse and the map matters more, so the night thins out. Near the
     * ground it is gone: whoever looks for a street at midnight wants to see the street.
     */
    setView({ altitude, visible }) {
      const presence = smoothstep(0.1, 0.45, altitude)
      mesh.visible = visible && presence > 0
      if (!visible) return
      if (!lights) {
        lights = new THREE.TextureLoader().load(texture)
        lights.anisotropy = 4
        uniforms.lights.value = lights
      }
      const far = Math.min(1, Math.max(0, (altitude - 0.25) / 1.1))
      uniforms.shade.value = 0.9 * (0.55 + 0.45 * far) * presence
      uniforms.glow.value = (0.35 + 0.65 * far) * presence
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
      lights?.dispose()
    },
  }
}
