// Açılış ve kapanış: uzaydan dünya. Görüntüler NASA'nın gündüz ve gece verisidir; bulut ve atmosfer hesaplanır.
import * as THREE from 'three/webgpu'
import { cameraPosition, color, dot, exp, float, Fn, max, mix, normalize, positionLocal, positionWorld, pow, smoothstep, texture, time, vec3 } from 'three/tsl'
import { noise, type Shot, type Stop, type Tier, type World } from '../common.ts'
import { dome, sunDir, type Mood } from '../sky.ts'

const R = 10
const place = (lat: number, lon: number, r: number): [number, number, number] => {
  const a = THREE.MathUtils.degToRad(lat), o = THREE.MathUtils.degToRad(lon + 180)
  return [-Math.cos(o) * Math.cos(a) * r, Math.sin(a) * r, Math.sin(o) * Math.cos(a) * r]
}
const shot = (lat: number, lon: number, r: number, look: [number, number, number] = [0, 0, 0]): Shot => ({ eye: place(lat, lon, r), look })
const newYork = place(40.7, -74, R)
export const earthStops: [Stop, Stop] = [
  { from: shot(24, -40, 30), rest: shot(30, -40, 21, [0, 0.9, 0]), to: { eye: place(40, -73, 10.9), look: newYork }, veil: '#c9825c', back: 0.45 },
  { from: shot(30, 95, 34), rest: shot(20, 84, 20.5), to: shot(20, 84, 20), veil: '#0d1a26', back: 0.45 },
]
// Güneş Pasifik üstünde: Amerika gündüz, Atlantik gün batımı, Avrupa ve Afrika gece.
const s = new THREE.Vector3(...place(8, -132, 1))
const sun: [number, number] = [THREE.MathUtils.radToDeg(Math.asin(s.y)), THREE.MathUtils.radToDeg(Math.atan2(s.x, -s.z))]
const mood: Mood = {
  zenith: '#010204', horizon: '#010204', glow: '#ffb27a', light: '#fff', power: 1, fill: '#000', ground: '#000', ambient: 0,
  fog: 0, thin: 0, sun, bloom: 0.5, night: 1,
}

export async function earth(t: Tier): Promise<World> {
  const scene = new THREE.Scene(), loader = new THREE.TextureLoader()
  const tag = t.level === 'low' ? '-small' : ''
  const [day, night] = await Promise.all([loader.loadAsync(`/world/day${tag}.webp`), loader.loadAsync(`/world/night${tag}.webp`)])
  day.colorSpace = THREE.SRGBColorSpace
  for (const x of [day, night]) { x.anisotropy = t.level === 'low' ? 2 : 8; x.wrapS = THREE.RepeatWrapping }
  scene.add(dome(t, { space: true, stars: 1.1, disc: 26 }))

  const m = new THREE.MeshBasicNodeMaterial({ fog: false })
  m.colorNode = Fn(() => {
    const n = normalize(positionWorld), view = normalize(cameraPosition.sub(positionWorld))
    const map = texture(day).rgb
    const lights = texture(night).r
    const facing = dot(n, sunDir)
    const lit = smoothstep(-0.06, 0.42, facing)
    const dusk = smoothstep(-0.2, 0.02, facing).mul(smoothstep(0.34, 0.04, facing))
    // Bulut: dünya üstünde kıvrılan katmanlı gürültü.
    const q = positionLocal.mul(0.8).add(vec3(time.mul(0.006), 0, 0))
    const warp = vec3(noise(q.mul(1.3)), noise(q.mul(1.3).add(9)), noise(q.mul(1.3).add(21))).sub(0.5).mul(2.6)
    const body = noise(q.mul(vec3(1.4, 2.2, 1.4)).add(warp)).mul(0.42).add(noise(q.mul(5.6).add(warp.mul(1.6))).mul(0.36)).add(noise(q.mul(19).add(warp.mul(2))).mul(0.22))
    const cloud = smoothstep(0.5, 0.74, body)
    const water = smoothstep(0.02, 0.16, map.b.sub(map.r))
    const surface = mix(map.mul(1.25), map.mul(vec3(0.5, 0.72, 1.05)), water)
    const glint = pow(max(dot(n, normalize(sunDir.add(view))), 0), 70).mul(water).mul(0.9)
    const warm = mix(vec3(1, 0.42, 0.17), vec3(1, 0.97, 0.92), smoothstep(0, 0.4, facing))
    const ground = surface.add(glint)
    const daylight = mix(ground, vec3(0.93), cloud.mul(0.88)).mul(lit).mul(warm).mul(1.75).add(vec3(1, 0.34, 0.12).mul(dusk).mul(cloud.mul(0.4).add(0.05)))
    const dark = vec3(0.004, 0.008, 0.016).add(map.mul(0.018)).add(cloud.mul(vec3(0.008, 0.012, 0.02)))
    const glowing = color('#ffb35c').mul(pow(lights, 1.35).mul(4.6)).mul(float(1).sub(cloud.mul(0.8))).mul(smoothstep(0.08, -0.14, facing))
    // Ufka doğru kalınlaşan hava.
    const rim = pow(float(1).sub(max(dot(n, view), 0)), 3.2)
    const air = mix(vec3(1, 0.4, 0.16), vec3(0.32, 0.6, 1), smoothstep(-0.02, 0.36, facing)).mul(smoothstep(-0.22, 0.25, facing)).mul(rim).mul(1.25)
    return daylight.add(dark).add(glowing).add(air).add(vec3(0.02, 0.05, 0.1).mul(rim))
  })()
  const globe = new THREE.Mesh(new THREE.SphereGeometry(R, t.level === 'low' ? 72 : 128, t.level === 'low' ? 48 : 80), m)

  // Atmosfer halkası: bakış ışınının yeryüzüne en yakın noktasındaki hava.
  const shell = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  shell.colorNode = Fn(() => {
    const dir = normalize(positionWorld.sub(cameraPosition))
    const near = cameraPosition.add(dir.mul(max(dot(cameraPosition, dir).negate(), 0)))
    const height = max(near.length().sub(R), 0)
    const facing = dot(normalize(near), sunDir)
    const sunlit = smoothstep(-0.3, 0.2, facing)
    const thin = exp(height.mul(-7)).mul(0.95).add(exp(height.mul(-2.2)).mul(0.16)).mul(smoothstep(1.55, 0.9, height))
    const forward = pow(max(dot(dir, sunDir), 0), 6).mul(2.2).add(1)
    return mix(vec3(1, 0.36, 0.13), vec3(0.3, 0.58, 1), smoothstep(-0.08, 0.34, facing)).mul(sunlit).mul(thin).mul(forward).add(vec3(0.02, 0.06, 0.1).mul(thin))
  })()
  const air = new THREE.Mesh(new THREE.SphereGeometry(R * 1.16, 96, 64), shell)
  air.renderOrder = 3
  scene.add(globe, air)
  return { scene, mood, light: null }
}
