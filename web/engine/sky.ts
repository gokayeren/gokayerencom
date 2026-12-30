import * as THREE from 'three/webgpu'
import {
  cameraPosition, color, float, fog, Fn, hash, max, mix, mx_noise_float, normalize, output, positionWorld,
  positionLocal, pow, select, smoothstep, time, uniform, vec2, vec3, vec4, fwidth, abs, fract, min, normalWorld, step, floor,
} from 'three/tsl'

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
type Key = { h: number; zenith: string; horizon: string; glow: string; light: string; power: number; fill: number }
// Güneş yüksekliğine göre renkler. Geceleyin aynı yön ışığı aya dönüşür.
const keys: Key[] = [
  { h: -18, zenith: '#04090f', horizon: '#0d222c', glow: '#16323c', light: '#9fc4d8', power: 2.6, fill: 0.3 },
  { h: -7, zenith: '#07131d', horizon: '#24424c', glow: '#6b4c4a', light: '#a9c6d4', power: 2.2, fill: 0.4 },
  { h: 1, zenith: '#12303f', horizon: '#8a5a4c', glow: '#ff7a3d', light: '#ff8a4c', power: 4.2, fill: 1.5 },
  { h: 10, zenith: '#1b5f7d', horizon: '#b4917a', glow: '#ff9a4a', light: '#ffb878', power: 8, fill: 1.5 },
  { h: 32, zenith: '#2f6f92', horizon: '#bcd3d6', glow: '#fff0d2', light: '#fff1dc', power: 5, fill: 1.8 },
]

const zenith = uniform(new THREE.Color())
const horizon = uniform(new THREE.Color())
const glow = uniform(new THREE.Color())
const sunDir = uniform(new THREE.Vector3(0, 1, 0))
const night = uniform(0)
export const mist = uniform(1)

const skyColor = Fn(([dir]: any[]) => {
  const up = max(dir.y, 0)
  const toward = max(dir.dot(sunDir), 0)
  const base = mix(horizon, zenith, pow(up, 0.34))
  const low = float(1).sub(up).pow(5)
  return base.add(glow.mul(pow(toward, 6).mul(0.32).mul(low.add(0.25)))).add(glow.mul(pow(toward, 90)).mul(0.6))
})

/** Yükseklikle seyrelen sis; rengi bakış yönündeki gökyüzünden gelir. */
export const fogNode = (lite: boolean) => Fn(() => {
  const ray = positionWorld.sub(cameraPosition)
  const dist = ray.length()
  const mid = max(positionWorld.y.add(cameraPosition.y).mul(0.5), 0)
  const drift = lite ? float(0) : mx_noise_float(vec3(positionWorld.x.mul(0.018).add(time.mul(0.05)), positionWorld.y.mul(0.05), positionWorld.z.mul(0.018)))
  const density = mid.mul(-0.03).exp().mul(drift.mul(0.35).add(1)).mul(0.0036).mul(mist)
  const amount = float(1).sub(dist.mul(density).negate().exp())
  const dir = normalize(ray)
  const tint = skyColor(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z)))
  return fog(tint, amount)
})()

export class Sky {
  readonly group = new THREE.Group()
  readonly light = new THREE.DirectionalLight('#fff', 3)
  readonly fill = new THREE.HemisphereLight('#fff', '#1a1713', 1)
  private a = new THREE.Color()
  private b = new THREE.Color()

  constructor(shadow: number) {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
    material.colorNode = Fn(() => {
      const dir = normalize(positionLocal)
      const toward = max(dir.dot(sunDir), 0)
      const disc = smoothstep(0.99962, 0.9998, toward)
      const veil = mx_noise_float(vec3(dir.xz.div(max(dir.y, 0.06)).mul(1.1).add(vec2(time.mul(0.006), 0)), 1.5)).mul(0.5).add(0.5)
      const cloud = smoothstep(0.52, 0.95, veil).mul(smoothstep(0.03, 0.3, dir.y)).mul(0.32)
      const grid = floor(dir.mul(170))
      const seed = hash(grid.x.add(grid.y.mul(341)).add(grid.z.mul(1723)).add(90000))
      const inside = fract(dir.mul(170)).sub(0.5).length()
      const star = step(0.9965, seed).mul(smoothstep(0.32, 0.05, inside)).mul(night).mul(smoothstep(0.04, 0.35, dir.y))
      const c = skyColor(dir).add(vec3(star.mul(1.4))).add(mix(glow, vec3(1), night).mul(disc).mul(mix(float(9), float(2.4), night)))
      const lit = mix(c, mix(horizon, glow, 0.35).mul(1.12), cloud)
      return lit
    })()
    const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), material)
    dome.frustumCulled = false
    dome.renderOrder = 1
    this.group.add(dome, this.light, this.light.target, this.fill)
    if (shadow) {
      this.light.castShadow = true
      this.light.shadow.mapSize.set(shadow, shadow)
      const cam = this.light.shadow.camera
      cam.left = cam.bottom = -62; cam.right = cam.top = 62; cam.near = 10; cam.far = 320
      this.light.shadow.bias = -0.0006
      this.light.shadow.normalBias = 0.35
    }
  }

  /** @param h güneş yüksekliği (derece) @param azimuth yön (derece) */
  set(h: number, azimuth: number, focus: THREE.Vector3) {
    let i = 0
    while (i < keys.length - 2 && h > keys[i + 1].h) i++
    const [k, n] = [keys[i], keys[i + 1]]
    const t = Math.min(1, Math.max(0, (h - k.h) / (n.h - k.h)))
    const pick = (key: 'zenith' | 'horizon' | 'glow' | 'light', out: THREE.Color) => out.copy(this.a.set(k[key])).lerp(this.b.set(n[key]), t)
    pick('zenith', zenith.value); pick('horizon', horizon.value); pick('glow', glow.value); pick('light', this.light.color)
    night.value = 1 - Math.min(1, Math.max(0, (h + 9) / 8))
    // Güneş battıktan sonra ay yükselir; geçişte ışık şiddeti sıfıra iner, gölge yön değiştirirken görünmez.
    const moon = h < -4
    const e = THREE.MathUtils.degToRad(moon ? Math.min(34, (-4 - h) * 4 + 10) : Math.max(h, 1.5))
    const a = THREE.MathUtils.degToRad(moon ? azimuth + 40 : azimuth)
    sunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))
    this.light.intensity = lerp(k.power, n.power, t) * Math.min(1, Math.abs(h + 4) / 2.5)
    this.light.target.position.copy(focus)
    this.light.position.copy(focus).addScaledVector(sunDir.value, 160)
    this.fill.intensity = lerp(k.fill, n.fill, t) * 1.5
    // Gölgeler gökyüzünün serin rengini alır; sıcak güneşle ayrışır.
    this.fill.color.set('#7fa9d0')
    this.fill.groundColor.copy(horizon.value).multiplyScalar(0.25)
  }
  follow(eye: THREE.Vector3) { this.group.children[0].position.copy(eye) }
}
export { skyColor, sunDir, glow, color }
