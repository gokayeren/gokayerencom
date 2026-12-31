// Manhattan: OpenStreetMap'teki gerçek bina tabanları ve yükseklikleri. 1 birim = 10 metre.
import * as THREE from 'three/webgpu'
import {
  abs, attribute, cameraPosition, color, float, floor, fract, fwidth, hash, max, mix, normalWorld, normalize, positionWorld, smoothstep, step, texture, time, vec2, vec3, sin,
} from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { accent, flakes, noise, reflection, shadowed, solid, stream, type Stop, type Tier, type World } from '../common.ts'
import { dome, haze, lights, night, skyColor, type Mood } from '../sky.ts'

export type Weather = 'clear' | 'rain'
export const cityStop: Stop = {
  from: { eye: [40, 210, 190], look: [0, 0, 20] },
  rest: { eye: [101, 7, 77], look: [22, 17, -18] },
  to: { eye: [52, 7, 40], look: [0, 26, -22] }, veil: '#b8785a', back: 0.04,
}

// Güneş yüksekliğine göre hava. Aradaki saatler karıştırılır.
type Key = Omit<Mood, 'sun' | 'thin'> & { h: number }
const keys: Key[] = [
  { h: -12, zenith: '#050b16', horizon: '#1a2c44', glow: '#35506e', light: '#8fb2dc', power: 1.3, fill: '#4d6f9c', ground: '#2a1c12', ambient: 1.1, fog: 0.0014, bloom: 0.6, night: 1 },
  { h: -3, zenith: '#122440', horizon: '#7a5262', glow: '#e0683c', light: '#d98a78', power: 1.2, fill: '#6d86b4', ground: '#3a251a', ambient: 1.3, fog: 0.0016, bloom: 0.5, night: 0.85 },
  { h: 3, zenith: '#22456f', horizon: '#c07a5c', glow: '#ff8a45', light: '#ff9a58', power: 5.4, fill: '#7f9fce', ground: '#4a3226', ambient: 1.25, fog: 0.0013, bloom: 0.42, night: 0.5 },
  { h: 14, zenith: '#2f6a98', horizon: '#d8b394', glow: '#ffc07e', light: '#ffd2a0', power: 6, fill: '#94b4d8', ground: '#5a4a3c', ambient: 2, fog: 0.001, bloom: 0.3, night: 0.08 },
  { h: 38, zenith: '#2d74b0', horizon: '#c3dbe8', glow: '#fff3dc', light: '#fff4e2', power: 5.4, fill: '#a6c6e6', ground: '#6a6258', ambient: 2.1, fog: 0.0011, bloom: 0.22, night: 0 },
]
export function cityMood(hour: number, weather: Weather): Mood {
  const h = Math.sin(((hour - 6) / 24) * Math.PI * 2) * 42
  let i = 0
  while (i < keys.length - 2 && h > keys[i + 1].h) i++
  const [a, b] = [keys[i], keys[i + 1]], k = THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1)
  const out: any = {}
  for (const key of Object.keys(a) as (keyof Key)[]) {
    const x = a[key], y = b[key]
    out[key] = typeof x === 'string' ? `#${new THREE.Color(x).lerp(new THREE.Color(y as string), k).getHexString()}` : THREE.MathUtils.lerp(x as number, y as number, k)
  }
  const mood: Mood = { ...out, thin: 0.018, sun: h < -4 ? [32, 40] : [Math.max(3.5, h), -78 + (hour - 17.75) * 14] }
  if (weather === 'rain') Object.assign(mood, { zenith: '#10192a', horizon: '#3a4658', glow: '#6a5a58', power: 0.5, ambient: 1.5, fog: 0.006, thin: 0.012, bloom: 0.75, night: 1 })
  return mood
}

/** Bina kaydını tek bir ağa çevirir: duvarlar metre ölçekli, çatılar düz ya da sivri. */
function massing(raw: Int16Array) {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], info: number[] = []
  const V = 1 / 40, M = 1 / 4
  let seed = 0
  for (let i = 0; i < raw.length;) {
    const [n, min, top, peak, canyon, far] = raw.subarray(i, i + 6)
    const ring: THREE.Vector2[] = []
    for (let j = 0; j < n; j++) ring.push(new THREE.Vector2(raw[i + 6 + j * 2] * V, raw[i + 7 + j * 2] * V))
    i += 6 + n * 2
    seed++
    const eave = (top - peak) * V, y0 = min * V, y1 = top * V
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, roof: number) => {
      pos.push(x, y, z); nor.push(nx, ny, nz); uvs.push(u, v); info.push(seed + (far ? 0.5 : 0), canyon, top * M, roof)
    }
    let run = 0
    const cx = ring.reduce((a, p) => a + p.x, 0) / n, cz = ring.reduce((a, p) => a + p.y, 0) / n
    for (let j = 0; j < n; j++) {
      const a = ring[j], b = ring[(j + 1) % n], len = a.distanceTo(b)
      if (len < 1e-3) continue
      const nx = -(b.y - a.y) / len, nz = (b.x - a.x) / len
      const u0 = run, u1 = (run += len * 10)
      if (eave > y0) {
        const c: [THREE.Vector2, number, number][] = [[a, y0, u0], [b, y1, u1], [b, y0, u1], [a, y0, u0], [a, y1, u0], [b, y1, u1]]
        for (const [p, y, u] of c) { const h = y === y1 ? eave : y; put(p.x, h, p.y, nx, 0, nz, u, h * 10, 0) }
      }
      if (peak > 0) {
        const slope = Math.hypot(1, peak * V), ny = 1 / slope
        put(a.x, eave, a.y, nx * 0.7, ny, nz * 0.7, 0, 0, 1); put(cx, y1, cz, nx * 0.7, ny, nz * 0.7, 0, 0, 1); put(b.x, eave, b.y, nx * 0.7, ny, nz * 0.7, 0, 0, 1)
      }
    }
    if (!peak) for (const f of THREE.ShapeUtils.triangulateShape(ring, [])) {
      const [a, b, c] = f.map((k) => ring[k])
      const up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0
      for (const p of up ? [a, b, c] : [a, c, b]) put(p.x, y1, p.y, 0, 1, 0, p.x * 10, p.y * 10, 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('info', new THREE.Float32BufferAttribute(info, 4))
  return geo
}

function facade(t: Tier, wet: boolean) {
  const m = solid(t, { roughness: 0.75 })
  const info = attribute('info', 'vec4') as any
  const at = attribute('uv', 'vec2') as any
  // Numara yüzey boyunca aynıdır; çeyrek pay, ara değer hesabındaki küçük sapmanın komşu numaraya düşmesini önler.
  const id = floor(info.x.add(0.25)), roof = step(0.5, info.w)
  const r1 = hash(id), r2 = hash(id.add(4001)), r3 = hash(id.add(9001))
  const tall = smoothstep(70, 170, info.z)
  // Yüksek ve yeni kuleler cam, alçak ve eski yapılar taş ya da tuğla.
  const glass = step(float(0.8).sub(tall.mul(0.5)), r1)
  const size = vec2(mix(r2.mul(1.4).add(2.6), float(1.6), glass), mix(float(3.7), float(4.1), glass))
  const cell: any = at.div(size), unit: any = floor(cell), f: any = fract(cell)
  const w: any = fwidth(cell)
  const sharp = smoothstep(0.55, 0.12, max(w.x, w.y))
  const gap: any = mix(vec2(0.24, 0.24), vec2(0.05, 0.1), glass)
  const edge = (v: any, g: any, s: any) => smoothstep(g.sub(s), g.add(s), v).mul(smoothstep(g.sub(s), g.add(s), float(1).sub(v)))
  const open = edge(f.x, gap.x, w.x.mul(0.6).add(0.01)).mul(edge(f.y, gap.y, w.y.mul(0.6).add(0.01)))
  const window = mix(float(1).sub(gap.x.mul(2)).mul(float(1).sub(gap.y.mul(2))), open, sharp).mul(float(1).sub(roof))
  const stone = mix(mix(color('#8d5a45'), color('#c2b096'), step(0.3, r2)), mix(color('#6f7a80'), color('#a99a88'), r3), step(0.62, r2))
  const grime = noise(positionWorld.mul(vec3(0.9, 0.35, 0.9))).mul(0.35).add(0.78)
  const wall = mix(stone.mul(grime), mix(color('#27323b'), color('#55636b'), r3), glass)
  const top = mix(color('#4b4a49'), color('#8a8781'), r3).mul(noise(positionWorld.mul(1.7)).mul(0.5).add(0.7))
  // Sokak dibi, çevredeki yapıların yüksekliğine göre daha az gökyüzü görür.
  const depth = mix(smoothstep(-6, float(6).add(info.y.mul(0.9)), positionWorld.y.mul(10)).mul(0.72).add(0.28), float(1), roof)
  const pane = color('#0b141b')
  m.colorNode = mix(mix(wall, pane, window), top, roof).mul(depth)
  if (t.level !== 'low') m.roughnessNode = mix(mix(float(0.82), float(0.2), window.mul(glass.mul(0.6).add(0.4))), float(wet ? 0.35 : 0.92), roof)

  const view = normalize(positionWorld.sub(cameraPosition))
  const tilt = hash(unit.x.add(unit.y.mul(131)).add(id.mul(17))).sub(0.5).mul(0.03).mul(sharp)
  const mirror = view.reflect(normalize(normalWorld.add(vec3(tilt, tilt.mul(0.6), tilt.negate()))))
  const sheen = float(1).sub(abs(view.dot(normalWorld))).pow(3).mul(0.6).add(0.06)
  const env = skyColor(normalize(vec3(mirror.x, max(mirror.y, 0.04), mirror.z))).mul(sheen).mul(window).mul(glass.mul(0.75).add(0.25)).mul(depth)
  const seed = hash(unit.x.add(unit.y.mul(613)).add(id.mul(71)))
  const share = r3.pow(2).mul(0.24).add(0.035).add(hash(unit.y.add(id.mul(37))).pow(4).mul(0.4))
  const lamp = mix(share, step(float(1).sub(share), seed), sharp)
  const warm = mix(color('#ffb469'), color('#dfeaff'), step(0.78, hash(seed.mul(9173)).add(glass.mul(0.12))))
  const dim = mix(float(0.75), fract(seed.mul(57)).pow(2).mul(1.5).add(0.25), sharp)
  m.emissiveNode = env.add(warm.mul(lamp).mul(dim).mul(window).mul(night).mul(1.5))
  return m
}

/** Kara, sokak, park ve su aynı düzlemdedir; ayrımı haritadan okunan maske yapar. */
function ground(t: Tier, near: THREE.Texture, wide: THREE.Texture, wet: boolean) {
  const m = new THREE.MeshLambertNodeMaterial()
  const at = positionWorld.xz
  const uvNear = at.div(260).add(0.5), uvWide = at.add(vec2(0, 100)).div(1200).add(0.5)
  const flip = (u: any) => vec2(u.x, float(1).sub(u.y))
  const close = step(max(abs(at.x), abs(at.y)), 128)
  const map = texture(near, flip(uvNear))
  const land = mix(smoothstep(0.35, 0.65, texture(wide, flip(uvWide)).r), smoothstep(0.4, 0.6, map.r), close)
  const road = smoothstep(0.25, 0.7, map.g).mul(close), park = smoothstep(0.3, 0.7, map.b).mul(close).mul(float(1).sub(road))
  const r = reflection(t, { scale: 0.9, rough: wet ? 0.05 : 0.085 })
  const grit = noise(positionWorld.mul(3)).mul(0.4).add(0.8)
  const soil = mix(mix(color('#5a5650'), color('#26282b'), road), color('#3d5230'), park).mul(grit)
  m.colorNode = mix(color('#0a1a24').mul(0.6), soil.mul(wet ? 0.5 : 1), land)
  // Sokak lambalarının zemindeki ışığı.
  const pools = noise(vec3(at.mul(1.4), 3)).mul(0.9).add(0.35)
  const street = color('#ff9d4d').mul(road).mul(pools).mul(night).mul(0.34)
  const gloss = mix(r.fresnel.mul(0.9).add(0.07), wet ? r.fresnel.mul(0.6).add(road.mul(0.3)).add(0.05) : float(0), land)
  m.emissiveNode = r.image.mul(gloss).add(r.glint.mul(float(1).sub(land)).mul(2.6)).add(street.mul(land))
  // Haritanın ayrıntılı bölümü dışındaki mahallelerin uzak ışıkları.
  const towns = noise(vec3(at.mul(0.9), 7)).pow(4).mul(noise(vec3(at.mul(0.13), 2)).pow(2)).mul(float(1).sub(close)).mul(land)
  m.emissiveNode = (m.emissiveNode as any).add(color('#ffab5e').mul(towns).mul(night).mul(1.6))
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), m)
  mesh.receiveShadow = true
  if (r.target) mesh.add(r.target)
  return mesh
}

/** Brooklyn Köprüsü: gerçek ayak noktaları arasında iki taş kule, tabliye ve ana halatlar. */
function bridge(t: Tier) {
  const g = new THREE.Group()
  const a = new THREE.Vector3(66.5, 3.6, -1.1), b = new THREE.Vector3(137.5, 3.6, 74.8), len = a.distanceTo(b)
  const stone: THREE.BufferGeometry[] = [], iron: THREE.BufferGeometry[] = []
  const box = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => list.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
  box(iron, len, 0.35, 2.6, len / 2, 0, 0)
  const towers = [len * 0.27, len * 0.74]
  for (const x of towers) {
    for (const z of [-1.7, 0, 1.7]) box(stone, 1.3, 12.2, 0.7, x, 1.8, z)
    box(stone, 1.5, 1.5, 4.3, x, 7.4, 0); box(stone, 1.7, 0.35, 4.6, x, 8.3, 0); box(stone, 1.6, 0.9, 4.3, x, -0.4, 0)
  }
  const cable = (x: number) => {
    const [p, q] = towers
    if (x < p) return 8 * (x / p) ** 1.5 + 0.2
    if (x > q) return 8 * ((len - x) / (len - q)) ** 1.5 + 0.2
    return 0.7 + 7.5 * (((x - (p + q) / 2) / ((q - p) / 2)) ** 2)
  }
  for (const z of [-1.3, 1.3]) {
    const pts = Array.from({ length: 41 }, (_, i) => new THREE.Vector3((i / 40) * len, cable((i / 40) * len), z))
    iron.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.07, 4))
    for (let x = 2; x < len - 1; x += 1.6) box(iron, 0.035, cable(x), 0.035, x, cable(x) / 2, z)
  }
  g.add(shadowed(new THREE.Mesh(mergeGeometries(stone)!, solid(t, { color: '#9a8570', roughness: 0.9 }))))
  const im = solid(t, { color: '#4a4540', roughness: 0.6 })
  g.add(shadowed(new THREE.Mesh(mergeGeometries(iron.map((x) => { const c = x.index ? x.toNonIndexed() : x; return c }))!, im)))
  g.position.copy(a)
  g.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
  return { group: g, a, b }
}

export async function city(t: Tier, hour: number, weather: Weather = 'clear'): Promise<World> {
  const scene = new THREE.Scene(), loader = new THREE.TextureLoader(), wet = weather === 'rain'
  const bin = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(u); return new Int16Array(await r.arrayBuffer()) }
  const [raw, ways, near, wide] = await Promise.all([bin('/world/city.bin'), bin('/world/roads.bin'), loader.loadAsync('/world/ground.webp'), loader.loadAsync('/world/coast.webp')])
  near.anisotropy = 8
  const mood = cityMood(hour, weather)
  const buildings = shadowed(new THREE.Mesh(massing(raw), facade(t, wet)))
  const span = bridge(t)
  scene.fogNode = haze()
  scene.add(dome(t, { clouds: wet ? 0.75 : 0.5, stars: mood.night > 0.9 && !wet ? 0.5 : 0 }), ground(t, near, wide, wet), buildings, span.group)
  const light = lights(scene, mood, t.shadow, 125, [0, 0, 0])

  // Trafik: gerçek yolların iki yönünde akan farlar.
  const front: number[][] = [[], []], back: number[][] = [[], []]
  const lane = (x1: number, z1: number, x2: number, z2: number, y: number) => {
    const l = Math.hypot(x2 - x1, z2 - z1), ox = -(z2 - z1) / l * 0.32, oz = (x2 - x1) / l * 0.32
    front[0].push(x1 + ox, y, z1 + oz); front[1].push(x2 + ox, y, z2 + oz)
    back[0].push(x2 - ox, y, z2 - oz); back[1].push(x1 - ox, y, z1 - oz)
  }
  for (let i = 0; i < ways.length; i += 4) lane(ways[i] / 40, ways[i + 1] / 40, ways[i + 2] / 40, ways[i + 3] / 40, 0.12)
  for (let i = 0; i < 24; i++) lane(span.a.x, span.a.z, span.b.x, span.b.z, span.a.y + 0.35)
  const cars = Math.round(16000 * Math.max(0.25, t.grains))
  const gain = mood.night * 1.5 + 0.12
  scene.add(
    stream(cars, front[0], front[1], { size: 0.2, tint: color('#ffe2b8'), hot: color('#ffffff'), speed: 1.3, spread: 0.06, gain }),
    stream(cars, back[0], back[1], { size: 0.17, tint: color('#ff3a1f'), hot: color(accent), speed: 1.3, spread: 0.06, gain }),
  )
  // Kule tepelerindeki uçak uyarı ışıkları gerçek yüksekliklerdedir.
  const tips: number[] = []
  for (let i = 0; i < raw.length; i += 6 + raw[i] * 2) if (raw[i + 2] > 760) { const n = raw[i]; let x = 0, z = 0; for (let j = 0; j < n; j++) { x += raw[i + 6 + j * 2]; z += raw[i + 7 + j * 2] } tips.push(x / n / 40, raw[i + 2] / 40 + 0.15, z / n / 40) }
  scene.add(stream(tips.length / 3, tips, tips, { size: 0.42, tint: color('#ff2a14').mul(sin(time.mul(2.2)).mul(0.5).add(0.6)), speed: 0.0001, spread: 0, gain: gain * 1.2 }))
  if (wet) {
    const rain = flakes(Math.round(26000 * Math.max(0.3, t.grains)), { box: [46, 34, 46], drift: [2, -34, 1], size: 0.05, tint: color('#9fb6cc').mul(0.5), sway: 0 })
    ;(rain.material as any).scaleNode = vec2(0.018, 0.9)
    scene.add(rain)
  }
  return { scene, mood, light, rays: !wet }
}
