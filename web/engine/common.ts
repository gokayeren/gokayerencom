// Bütün sahnelerin paylaştığı parçalar: kalite seviyeleri, gürültü dokusu, parçacıklar ve yansıtan zemin.
import * as THREE from 'three/webgpu'
import {
  attribute, cameraPosition, color, exp, float, fract, hash, instanceIndex, max, mix, mod, normalize, positionWorld, pow, reflector,
  sin, smoothstep, texture3D, time, uniform, uv, vec2, vec3,
} from 'three/tsl'
import { glow, skyColor, sunDir } from './sky.ts'

export type Level = 'low' | 'medium' | 'high'
export type Tier = {
  level: Level
  /** Gölge haritasının kenarı */ shadow: number
  /** Parçacık çarpanı */ grains: number
  /** Yansıma çözünürlüğü; 0 ise yalnızca gökyüzü yansır */ mirror: number
  /** Işık sonrası aşama: parlama, köşe gölgesi, ışık huzmesi */ post: boolean
  rich: boolean
  dpr: number
  /** Ekran çözünürlüğü düşükse en az bu oranda çizilir */ over: number
  /** En çok kaç piksel çizilir; 4K ekranda kendi çözünürlüğü */ pixels: number
}
export const tiers: Record<Level, Tier> = {
  low: { level: 'low', shadow: 1024, grains: 0.12, mirror: 0, post: false, rich: false, dpr: 1.75, over: 1, pixels: 2.2e6 },
  medium: { level: 'medium', shadow: 1024, grains: 0.4, mirror: 0.35, post: true, rich: false, dpr: 2, over: 1, pixels: 3.7e6 },
  high: { level: 'high', shadow: 2048, grains: 1, mirror: 0.5, post: true, rich: true, dpr: 2, over: 1.25, pixels: 3840 * 2160 },
}

declare const __FILES__: Record<string, string>
/** Dosyanın içeriğine bağlı adresi. */
export const file = (path: string) => `${path}?v=${__FILES__[path]}`

type MapOptions = { color?: boolean; sharp: number; /** Her iki yönde yinelenir */ tile?: boolean }
/** Hazır doku: aynı dosya sahneler arasında paylaşılır. */
const shelf = new Map<string, Promise<THREE.Texture>>()
export const load = (path: string, o: MapOptions) => {
  if (!shelf.has(path)) { const job = fetchMap(path, o); shelf.set(path, job); job.catch(() => shelf.delete(path)) }
  return shelf.get(path)!
}
const fetchMap = async (path: string, o: MapOptions) => {
  // Görüntü ayrı bir iş parçacığında çözülür; büyük harita sayfayı kilitlemez.
  const image = await new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(file(path))
  const t = new THREE.Texture(image as any)
  t.flipY = false
  t.wrapS = THREE.RepeatWrapping
  if (o.tile) t.wrapT = THREE.RepeatWrapping
  t.anisotropy = o.sharp
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  if (o.color) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

/** Ekran için çizim oranı. */
export const sizeFor = (t: Tier, w: number, h: number) => Math.min(Math.max(devicePixelRatio, t.over), t.dpr, Math.sqrt(t.pixels / Math.max(1, w * h)))

export const accent = '#ff7a3d', cool = '#8fd6cf'
/** Bu sayfayı sunan makinenin anlık yükü; kabin ışıkları bundan beslenir. */
export const cpuLoad = uniform(0.15)
/** İmlecin dünyadaki doğrultusu. */
export const ray = uniform(new THREE.Vector3(0, 1, 0))

export type Shot = { eye: [number, number, number]; look: [number, number, number] }
/** Bir durağın kamerası: geliş, bekleyiş ve gidiş. */
export type Stop = { from: Shot; rest: Shot; to: Shot; /** Geçişte ekranı kaplayan bulutun rengi */ veil: string; /** Dar ekranda uzaklaşma */ back?: number; /** Telefonun eğimi kamerayı en çok ne kadar kaydırır (uzaklığın oranı): duvar, zemin ve rafların içine girmeyecek kadar */ sway?: { left: number; right: number; up: number; down: number }; /** Kameranın inebileceği en alçak yer: zemin ya da buz */ floor?: number }
export type World = { scene: THREE.Scene; mood: import('./sky.ts').Mood; light: THREE.DirectionalLight | null; update?: (t: number) => void; rays?: boolean; /** Kendi motoruyla çizilen sahne */ coast?: import('./coast.ts').Coast; dispose?: () => void }

// Piksel başına gürültü hesaplamak yerine hazır bir hacim örneklenir: zayıf kartta da ucuzdur.
const volume = (() => {
  const n = 48, data = new Uint8Array(n ** 3)
  let seed = 7
  const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296
  const sum = new Float32Array(n ** 3)
  for (const [f, amp] of [[6, 0.55], [12, 0.28], [24, 0.17]]) {
    const g = Float32Array.from({ length: f ** 3 }, rnd), c = n / f
    const at = (x: number, y: number, z: number) => g[(x % f) + (y % f) * f + (z % f) * f * f]
    const ease = (v: number) => v * v * (3 - 2 * v), l = (a: number, b: number, t: number) => a + (b - a) * t
    for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const X = Math.floor(x / c), Y = Math.floor(y / c), Z = Math.floor(z / c), u = ease(x / c - X), v = ease(y / c - Y), w = ease(z / c - Z)
      sum[i] += amp * l(l(l(at(X, Y, Z), at(X + 1, Y, Z), u), l(at(X, Y + 1, Z), at(X + 1, Y + 1, Z), u), v), l(l(at(X, Y, Z + 1), at(X + 1, Y, Z + 1), u), l(at(X, Y + 1, Z + 1), at(X + 1, Y + 1, Z + 1), u), v), w)
    }
  }
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, ((sum[i] - 0.5) * 1.5 + 0.5) * 255))
  const t = new THREE.Data3DTexture(data, n, n, n)
  t.format = THREE.RedFormat
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
})()
/** 0 ile 1 arası yumuşak gürültü. */
export const noise = (p: any): any => texture3D(volume, p.div(6)).r

export const shadowed = <T extends THREE.Mesh>(m: T) => { m.castShadow = m.receiveShadow = true; return m }
/** Güçlü kartta fiziksel, zayıf kartta ucuz malzeme. */
export const solid = (t: Tier, o: { color?: string; roughness?: number; metalness?: number } = {}): any =>
  t.level === 'low' ? new THREE.MeshLambertNodeMaterial({ color: o.color ?? '#fff' }) : new THREE.MeshStandardNodeMaterial({ color: o.color ?? '#fff', roughness: o.roughness ?? 0.7, metalness: o.metalness ?? 0 })
export const instances = (geo: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[]) => {
  const mesh = shadowed(new THREE.InstancedMesh(geo, m, at.length))
  at.forEach((x, i) => mesh.setMatrixAt(i, x))
  mesh.frustumCulled = false
  return mesh
}
/** Aynı düzeni her açılışta veren rastgele sayı. */
export const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }

const quad = () => {
  const src = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry()
  geo.index = src.index; geo.attributes = { ...src.attributes }
  return geo
}
export function sprites(geo: THREE.InstancedBufferGeometry, count: number, position: any, size: any, tint: any) {
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  m.positionNode = position
  m.scaleNode = size
  m.colorNode = tint.mul(smoothstep(1, 0.3, uv().sub(0.5).length().mul(2)))
  geo.instanceCount = count
  const mesh = new THREE.Mesh(geo, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return mesh
}

type StreamOptions = { size: number; tint: any; hot?: any; speed: number; spread: number; arc?: number; gain?: number; fade?: any }
/** Verilen doğrular boyunca akan parçacıklar. Konum tümüyle ekran kartında hesaplanır; hız dünyada sabittir. */
export function stream(count: number, from: number[], to: number[], o: StreamOptions) {
  const n = from.length / 3
  const a = new Float32Array(count * 3), b = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const j = i % n
    for (let k = 0; k < 3; k++) { a[i * 3 + k] = from[j * 3 + k]; b[i * 4 + k] = to[j * 3 + k] }
    b[i * 4 + 3] = 1 / Math.max(0.5, Math.hypot(to[j * 3] - from[j * 3], to[j * 3 + 1] - from[j * 3 + 1], to[j * 3 + 2] - from[j * 3 + 2]))
  }
  const geo = quad()
  geo.setAttribute('pa', new THREE.InstancedBufferAttribute(a, 3))
  geo.setAttribute('pb', new THREE.InstancedBufferAttribute(b, 4))
  const pb = attribute('pb', 'vec4') as any
  const seed = hash(instanceIndex), seed2 = hash(instanceIndex.add(7919))
  const k: any = fract(seed.add(time.mul(seed2.mul(0.6).add(0.7)).mul(o.speed).mul(pb.w)))
  const jitter = vec3(hash(instanceIndex.add(11)), hash(instanceIndex.add(23)), hash(instanceIndex.add(37))).sub(0.5).mul(2 * o.spread)
  const p = (mix(attribute('pa', 'vec3') as any, pb.xyz, k) as any).add(jitter).add(vec3(0, sin(k.mul(Math.PI)).mul(o.arc ?? 0), 0))
  const ends = smoothstep(0, 0.08, k).mul(smoothstep(1, 0.92, k))
  const tint = mix(o.tint, o.hot ?? o.tint, pow(seed, 6))
  return sprites(geo, count, p, float(o.size).mul(seed2.mul(0.8).add(0.5)), tint.mul(ends).mul(o.gain ?? 1))
}

/** Kameranın çevresini saran taneler: toz, kar. Alan kamerayla kayar, taneler dünyada sabit kalır. */
export function flakes(count: number, o: { box: [number, number, number]; drift: [number, number, number]; size: number; tint: any; sway: number }) {
  const box: any = (vec3 as any)(...o.box)
  const s: any = vec3(hash(instanceIndex), hash(instanceIndex.add(101)), hash(instanceIndex.add(211)))
  const kind = hash(instanceIndex.add(307))
  const wrap: any = (mod as any)((s as any).mul(box).add((vec3 as any)(...o.drift).mul(time).mul(kind.mul(0.6).add(0.7))).sub(cameraPosition as any), box).sub(box.mul(0.5))
  const base = wrap.add(cameraPosition as any)
  const p = base.add(vec3(sin(base.y.mul(0.5).add(time.mul(0.7)).add(kind.mul(9))), sin(base.x.mul(0.3).add(time.mul(0.5))), sin(base.x.mul(0.4).add(time.mul(0.6)))).mul(o.sway))
  const reach = Math.min(...o.box) / 2
  const fade: any = smoothstep(reach, reach * 0.5, wrap.length()).mul(smoothstep(1.2, 5, wrap.length()))
  return sprites(quad(), count, p, float(o.size).mul(kind.mul(0.9).add(0.5)), o.tint.mul(fade).mul(sin(time.mul(kind.mul(3).add(1)).add(s.x.mul(40))).mul(0.3).add(0.7)))
}

/** Dalgalı yüzeyin yansıttığı renk. Güçlü kartta sahnenin kendisi, zayıf kartta gökyüzü yansır. */
export function reflection(t: Tier, o: { scale: number; rough: number; speed?: number; level?: number }) {
  const p = positionWorld.xz.mul(o.scale), flow = time.mul(o.speed ?? 1)
  const far = exp(positionWorld.sub(cameraPosition).length().mul(-0.006)).mul(0.85).add(0.15)
  const wave = (q: any, s: number) => noise(vec3(q.x, q.y, (flow as any).mul(s))).sub(0.5)
  const a = p.add(vec2(flow.mul(0.25), 0))
  const ripple = vec2(wave(a, 0.3).add(wave(p.mul(3.7), 0.5).mul(0.5)), wave(a.add(17), 0.3).add(wave(p.mul(3.7).add(9), 0.5).mul(0.5))).mul(o.rough).mul(far)
  const n = normalize(vec3(ripple.x, 1, ripple.y))
  const view = normalize(positionWorld.sub(cameraPosition))
  const bounce = view.reflect(n)
  let image: any = skyColor(normalize(vec3(bounce.x, max(bounce.y, 0.03), bounce.z)))
  let target: THREE.Object3D | null = null
  if (t.mirror) {
    const r = reflector({ resolutionScale: t.mirror, bounces: false })
    r.uvNode = r.uvNode!.add(ripple.mul(0.9))
    target = r.target
    target.rotation.x = -Math.PI / 2
    target.position.y = o.level ?? 0
    image = r.rgb
  }
  const facing = max(view.negate().dot(n), 0)
  return { image, target, fresnel: pow(float(1).sub(facing), 4), glint: glow.mul(pow(max(bounce.dot(sunDir), 0), 300)), ripple }
}
/** Metal ve boyanın yansıttığı ortam: karanlık bir salonda şerit ışıklar ve yumuşak kutular. */
export function studio(renderer: THREE.WebGPURenderer, tone: 'warm' | 'cool') {
  const room = new THREE.Scene(), add = (w: number, h: number, x: number, y: number, z: number, c: string, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }))
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m)
  }
  room.background = new THREE.Color(tone === 'warm' ? '#141a20' : '#0c151b')
  const key = tone === 'warm' ? '#ffe3c4' : '#d9f2ff', side = tone === 'warm' ? '#7fb6e6' : '#4fc3e0'
  for (const z of [-4, 0, 4]) add(14, 0.9, 0, 6, z, key, 9)
  add(5, 5, 9, 3, 6, key, 2.4); add(4, 7, -9, 2, -3, side, 2.6); add(20, 1.2, 0, -5, 0, '#20262b', 1)
  const maker = new THREE.PMREMGenerator(renderer), map = maker.fromScene(room, 0.02).texture
  room.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose() })
  return map
}
export { color }
