// Otomatik konteyner limanı: 4 vinç gemiyi boşaltır, 14 sürücüsüz araç yükü sahaya taşır.
import * as THREE from 'three/webgpu'
import { abs, color, float, fract, max, mix, normalLocal, positionGeometry, positionLocal, positionWorld, smoothstep, step, vec3, attribute } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { instances, noise, random, reflection, shadowed, solid, type Stop, type Tier, type World } from '../common.ts'
import { dome, haze, lights, type Mood } from '../sky.ts'

export const portStop: Stop = {
  from: { eye: [70, 60, 92], look: [0, 6, 0] }, rest: { eye: [-34, 21, 54], look: [2, 9.5, -4] }, to: { eye: [-40, 5, 8], look: [30, 7, -14] },
  veil: '#a9b8c0', back: 0.3,
}
const mood: Mood = {
  zenith: '#4f86ab', horizon: '#c9d3d2', glow: '#fff2da', light: '#fff1dc', power: 5.2, fill: '#b8d0e0', ground: '#6b6a62', ambient: 1.35,
  fog: 0.0017, thin: 0.02, sun: [33, 212], bloom: 0.16, night: 0,
}
const paint = ['#b5482e', '#1f4e79', '#2f7f79', '#d9772b', '#e6e3da', '#7d868b', '#8f2f2a', '#26343f', '#d8a33a']
const L = 8, H = 1.72, W = 1.62, quay = 1.4

/** Konteyner: oluklu sac, köşe direkleri ve kapı. */
function boxes(t: Tier, at: THREE.Matrix4[], tint: number[]) {
  const geo = new THREE.BoxGeometry(L, H, W)
  geo.setAttribute('paint', new THREE.InstancedBufferAttribute(new Float32Array(tint.flatMap((i) => new THREE.Color(paint[i]).toArray())), 3))
  const m = solid(t, { roughness: 0.62, metalness: 0.15 })
  const p = positionGeometry
  const side = step(0.5, abs(normalLocal.z)), lid = step(0.5, abs(normalLocal.y))
  const along = mix(p.x, p.z, step(0.5, abs(normalLocal.x)))
  const rib = smoothstep(0.25, 0.75, abs(fract(along.mul(3.4)).sub(0.5)).mul(2))
  const frame = max(max(step(L / 2 - 0.14, abs(p.x)), step(H / 2 - 0.12, abs(p.y))).mul(side), step(W / 2 - 0.1, abs(p.z)).mul(float(1).sub(side)))
  const rust = smoothstep(0.62, 0.86, noise(positionWorld.mul(vec3(0.9, 1.6, 0.9))))
  m.colorNode = mix((attribute('paint', 'vec3') as any).mul(mix(rib.mul(0.4).add(0.62), float(0.85), max(frame, lid))), color('#5d3a28'), rust.mul(0.45))
  return instances(geo, m, at)
}

const bar = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z)
const rod = (a: [number, number, number], b: [number, number, number], r: number) => {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p)
  return new THREE.CylinderGeometry(r, r, d.length(), 5).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2)
}
/** Rıhtım vinci: dört ayak, gemiye uzanan bom, tepe çatısı ve gergiler. */
function crane() {
  const g: THREE.BufferGeometry[] = []
  for (const x of [-4.6, 4.6]) {
    for (const z of [-12, -1.6]) g.push(bar(0.75, 20, 0.85, x, 10, z), bar(2.4, 0.9, 1.1, x, 0.5, z))
    g.push(bar(0.6, 0.8, 10.4, x, 9, -6.8), bar(0.6, 0.9, 11, x, 19.6, -6.8))
    g.push(rod([x, 9.2, -11.8], [x, 19.4, -2], 0.2), rod([x, 20, -1.8], [x * 0.35, 28.5, -3], 0.26), rod([x, 20, -11.8], [x * 0.35, 28.5, -3], 0.2))
  }
  for (const z of [-12, -1.6]) g.push(bar(9.2, 0.8, 0.8, 0, 9, z), bar(9.8, 0.9, 0.9, 0, 19.8, z))
  for (const x of [-1.15, 1.15]) {
    g.push(bar(0.42, 1.15, 40, x, 20.9, 4.5))
    g.push(rod([x, 28.5, -3], [x, 21.4, 12], 0.11), rod([x, 28.5, -3], [x, 21.4, 23], 0.11), rod([x, 28.5, -3], [x, 21.4, -14.5], 0.11))
  }
  for (let z = -14; z <= 24; z += 3.2) g.push(bar(2.6, 0.3, 0.3, 0, 21.4, z))
  g.push(bar(3.4, 0.5, 0.5, 0, 28.6, -3), bar(3.4, 2.6, 5, 0, 22.8, -10.5), bar(1.7, 1.6, 1.9, 2.7, 18.8, 3.5))
  return mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x)))!
}
function hull() {
  const s = new THREE.Shape()
  s.moveTo(-58, -5.2); s.lineTo(46, -5.2); s.quadraticCurveTo(62, -4.4, 70, 0); s.quadraticCurveTo(62, 4.4, 46, 5.2); s.lineTo(-58, 5.2); s.lineTo(-58, -5.2)
  return new THREE.ExtrudeGeometry(s, { depth: 7.4, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, -1.2, 0)
}

export function port(t: Tier): World {
  const scene = new THREE.Scene(), rnd = random(97), low = t.level === 'low'
  const T = (x: number, y: number, z: number, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)
  const cranes = [-33, -11, 13, 36], ship = 9.2

  const at: THREE.Matrix4[] = [], tint: number[] = []
  const put = (x: number, y: number, z: number, c = Math.floor(rnd() ** 1.4 * paint.length)) => { at.push(T(x + (rnd() - 0.5) * 0.08, y + H / 2, z)); tint.push(c) }
  // Saha: yollarla ayrılmış istif blokları.
  for (const [row, z0] of [-24, -41, -58, ...(low ? [] : [-75, -92])].entries()) for (let bay = -9; bay <= 9; bay++) {
    if (bay % 4 === 3 || bay % 4 === -1) continue
    const top = 2 + Math.floor(rnd() * 3.6)
    for (let k = 0; k < 6; k++) { const n = Math.max(1, top - Math.floor(rnd() * 2.2)); for (let y = low && row > 1 ? n - 1 : 0; y < n; y++) put(bay * 8.5, quay + y * H, z0 - k * 1.75) }
  }
  // Gemideki yük: güvertede yedi sıra.
  for (let bay = -5; bay <= 4; bay++) { const h = 3 + Math.floor(rnd() * 3); for (let k = 0; k < 6; k++) for (let y = 0; y < h - (rnd() > 0.7 ? 1 : 0); y++) put(bay * 8.9 + 3, 6.2 + y * H, ship - 4.2 + k * 1.7) }
  scene.add(boxes(t, at, tint))

  const steel = solid(t, { color: '#2a5d8c', roughness: 0.5, metalness: 0.25 })
  steel.colorNode = mix(color('#2b638f'), color('#d8dcdb'), step(18.6, positionLocal.y)).mul(noise(positionWorld.mul(0.8)).mul(0.25).add(0.85))
  const shape = crane()
  scene.add(instances(shape, steel, [...cranes.map((x) => T(x, quay, 0)), ...(low ? [] : [-150, -122, -96, 128, 156].map((x) => T(x, quay, x > 0 ? -190 : -170, 0.4)))]))

  const deck = solid(t, { roughness: 0.92 })
  const g = positionWorld
  const lane = max(step(abs(abs(g.z.add(14)).sub(3.4)), 0.12), step(abs(g.z.add(14)), 0.1).mul(step(0.5, fract(g.x.mul(0.16)))))
  const stain = noise(g.mul(0.35)).mul(0.5).add(noise(g.mul(2.4)).mul(0.25)).add(0.42)
  deck.colorNode = mix(color('#8c8d89').mul(stain), color('#e8c04a'), lane.mul(0.8)).mul(mix(float(0.55), float(1), step(0.5, normalLocal.y)))
  const land = new THREE.Mesh(new THREE.BoxGeometry(420, 6, 130).translate(0, quay - 3, -65), deck)
  land.receiveShadow = true
  scene.add(land)

  const hm = solid(t, { roughness: 0.55 })
  hm.colorNode = mix(mix(color('#8d2f24'), color('#17283a'), step(1.1, positionWorld.y)), color('#dfe3e2'), step(5.9, positionWorld.y)).mul(noise(positionWorld.mul(vec3(0.25, 2, 0.25))).mul(0.3).add(0.8))
  const vessel = shadowed(new THREE.Mesh(hull(), hm)); vessel.position.z = ship
  const tower = solid(t, { color: '#eceeec', roughness: 0.6 })
  const pane = step(0.35, fract(positionWorld.y.mul(0.62))).mul(step(abs(fract(positionWorld.z.mul(0.7)).sub(0.5)), 0.3)).mul(step(abs(normalLocal.y), 0.5)).mul(step(8, positionWorld.y))
  tower.colorNode = mix(color('#eceeec'), color('#1b2a33'), pane)
  const bridge = shadowed(new THREE.Mesh(mergeGeometries([bar(5.5, 13, 9.4, -50, 12.4, ship), bar(4, 1.6, 13, -50, 18.4, ship), bar(0.4, 4, 0.4, -50, 21, ship), bar(3, 5, 3, -55.5, 10, ship)])!, tower))
  scene.add(vessel, bridge)

  // Hareketliler: araçlar, askıdaki yükler ve halatlar.
  const agv = solid(t, { color: '#e9ecea', roughness: 0.5 })
  agv.emissiveNode = color('#ff7a3d').mul(step(L / 2 - 0.15, abs(positionGeometry.x))).mul(1.6)
  const carts = instances(new THREE.BoxGeometry(L + 0.9, 0.62, W + 0.35), agv, Array.from({ length: 14 }, () => T(0, 0, 0)))
  const moving = boxes(t, Array.from({ length: 18 }, () => T(0, 0, 0)), Array.from({ length: 18 }, (_, i) => (i * 5) % paint.length))
  const cable = solid(t, { color: '#22282b' })
  const ropes = instances(new THREE.BoxGeometry(1, 1, 1), cable, Array.from({ length: 20 }, () => T(0, 0, 0)))
  scene.add(carts, moving, ropes)
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), size = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0)
  const step01 = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  const loop = (d: number) => {
    // Rıhtım boyunca dikdörtgen tur; köşelerde yumuşak dönüş.
    const X = 92, r = 3.4, len = 4 * X + 2 * Math.PI * r; let s = ((d % len) + len) % len
    if (s < 2 * X) return [s - X, -14 + r, 0]
    s -= 2 * X
    if (s < Math.PI * r) { const a = s / r; return [X + Math.sin(a) * r, -14 + Math.cos(a) * r, a] }
    s -= Math.PI * r
    if (s < 2 * X) return [X - s, -14 - r, Math.PI]
    s -= 2 * X
    const a = s / r
    return [-X - Math.sin(a) * r, -14 - Math.cos(a) * r, Math.PI + a]
  }
  const update = (time: number) => {
    for (let i = 0; i < 14; i++) {
      const [x, z, a] = loop(time * 5 + i * 27.8)
      q.setFromAxisAngle(Y, a)
      carts.setMatrixAt(i, m4.compose(v.set(x, quay + 0.55, z), q, one))
      moving.setMatrixAt(i, i % 4 === 3 ? zero : m4.compose(v.set(x, quay + 0.9 + H / 2, z), q, one))
    }
    q.identity()
    cranes.forEach((x, i) => {
      // Döngü: gemiden kaldır, kıyıya taşı, indir, boş dön.
      const k = (time * 0.055 + i * 0.27) % 1
      const across = step01(0.2, 0.42, k) - step01(0.68, 0.9, k)
      const z = ship + (-6.8 - ship) * across
      const deep = k < 0.2 ? 1 - step01(0.03, 0.2, k) : k < 0.42 ? 0 : k < 0.56 ? step01(0.42, 0.56, k) : k < 0.68 ? 1 - step01(0.58, 0.68, k) : k < 0.9 ? 0 : step01(0.9, 1, k)
      const y = 19.2 - deep * (k > 0.4 && k < 0.7 ? 16.6 : 6.4)
      moving.setMatrixAt(14 + i, k < 0.57 ? m4.compose(v.set(x, y, z), q, one) : zero)
      ropes.setMatrixAt(i * 5, m4.compose(v.set(x, y + H / 2 + 0.22, z), q, size.set(L * 0.8, 0.32, W * 0.8)))
      ;[[-2.4, -0.5], [2.4, -0.5], [-2.4, 0.5], [2.4, 0.5]].forEach(([dx, dz], n) => ropes.setMatrixAt(i * 5 + 1 + n, m4.compose(v.set(x + dx * 0.5, (y + 1.2 + 21.9) / 2, z + dz), q, size.set(0.06, 21.9 - y - 1.2, 0.06))))
    })
    carts.instanceMatrix.needsUpdate = moving.instanceMatrix.needsUpdate = ropes.instanceMatrix.needsUpdate = true
  }
  update(0)

  const wm = new THREE.MeshLambertNodeMaterial()
  const r = reflection(t, { scale: 0.5, rough: 0.1, speed: 1.3 })
  wm.colorNode = color('#1d4650')
  wm.emissiveNode = r.image.mul(r.fresnel.mul(0.75).add(0.1)).add(r.glint.mul(0.6))
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), wm)
  sea.receiveShadow = true
  if (r.target) sea.add(r.target)
  // Karşı kıyı: sisin içinde kalan tepeler.
  const hills = new THREE.Mesh(new THREE.PlaneGeometry(1400, 160, 90, 10).rotateX(-Math.PI / 2), solid(t, { color: '#5f7266' }))
  const hp = hills.geometry.attributes.position
  for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), z = hp.getZ(i); hp.setY(i, Math.max(-2, (1 - (z / 80) ** 2) * (26 + 16 * Math.sin(x * 0.012) + 11 * Math.sin(x * 0.031 + 2) + 5 * Math.sin(x * 0.09 + z * 0.05)))) }
  hills.geometry.computeVertexNormals()
  hills.position.z = -330
  scene.add(sea, hills, dome(t, { clouds: 0.6, disc: 1 }))
  scene.fogNode = haze()
  const light = lights(scene, mood, t.shadow, 78, [0, 0, -14], !low)
  return { scene, mood, light, update }
}
