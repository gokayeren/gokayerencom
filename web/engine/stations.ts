import * as THREE from 'three/webgpu'
import {
  attribute, cameraPosition, color, cos, exp, float, floor, Fn, fract, hash, instanceIndex, max, min, mix, mod, mx_noise_float,
  normalize, positionGeometry, positionLocal, positionWorld, pow, reflector, select, sin, smoothstep, step, time, uniform, uv, varying, vec2, vec3, normalWorld, normalLocal, abs,
} from 'three/tsl'
import { height, riverX, stops, world } from './field.ts'
import { glow, skyColor, stage, staged, sunDir } from './sky.ts'

export type Tier = { cells: number; shadow: number; columns: number; dust: number; flow: number; mirror: number; bloom: boolean; dpr: number; /** Piksel başına gürültü yerine ucuz hesap */ lite: boolean }
export const pointer = uniform(new THREE.Vector3(0, -100, 0))
/** Sunucunun gerçek çekirdek yükleri; kabin ışıkları bundan beslenir. */
export const cpuLoad = uniform(0.15)
export const accent = '#ff7a3d'
const cool = '#8fd6cf'

const local = (at: THREE.Vector3) => { const g = new THREE.Group(); g.position.copy(at); return g }
const shadowed = <T extends THREE.Mesh>(m: T) => { m.castShadow = m.receiveShadow = true; return m }

export function terrain(t: Tier) {
  const depth = world.near - world.far
  const nx = t.cells, nz = Math.round(t.cells * depth / world.width)
  const geo = new THREE.PlaneGeometry(world.width, depth, nx, nz).rotateX(-Math.PI / 2)
  const p = geo.attributes.position
  const mid = (world.near + world.far) / 2
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + riverX(p.getZ(i) + mid) * 0.6, z = p.getZ(i) + mid
    p.setXYZ(i, x, height(x, z), z)
  }
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 })
  const surface = Fn(() => {
    const grain = mx_noise_float(positionWorld.mul(0.35)).mul(0.5).add(0.5)
    const broad = mx_noise_float(positionWorld.mul(vec3(0.03, 0.09, 0.03))).mul(0.5).add(0.5)
    const rock = mix(color('#3a3d3c'), color('#6f655a'), broad).mul(grain.mul(0.5).add(0.6))
    const moss = mix(color('#263326'), color('#4b5535'), grain)
    const slope = normalWorld.y
    const ground = mix(rock, moss, smoothstep(0.62, 0.86, slope.add(grain.mul(0.1))).mul(smoothstep(58, 18, positionWorld.y)))
    const snow = smoothstep(0.55, 0.8, slope.add(broad.mul(0.2))).mul(smoothstep(50, 68, positionWorld.y.add(broad.mul(16))))
    return mix(ground, color('#cfd8d8'), snow).mul(smoothstep(-1, 2.5, positionWorld.y).mul(0.55).add(0.45))
  })()
  m.colorNode = t.lite ? varying(surface) : surface
  const mesh = new THREE.Mesh(geo, staged(m, 2.6))
  mesh.receiveShadow = true
  return mesh
}

export function water(t: Tier) {
  const geo = new THREE.PlaneGeometry(world.width * 1.6, world.near - world.far + 300)
  const m = new THREE.MeshBasicNodeMaterial({ fog: true })
  const ripple = Fn(() => {
    const p = positionWorld.xz
    const near = exp(positionWorld.sub(cameraPosition).length().mul(-0.012))
    if (t.lite) return vec2(
      sin(p.x.mul(0.9).add(p.y.mul(0.35)).add(time)).add(sin(p.y.mul(1.7).sub(p.x.mul(0.6)).add(time.mul(1.6)))),
      sin(p.y.mul(0.8).sub(p.x.mul(0.3)).add(time.mul(1.2))).add(sin(p.x.mul(1.9).add(p.y.mul(0.5)).sub(time.mul(1.4)))),
    ).mul(near.mul(0.03).add(0.006))
    const a = mx_noise_float(vec3(p.mul(0.22).add(vec2(time.mul(0.22), 0)), time.mul(0.18)))
    const b = mx_noise_float(vec3(p.mul(0.9).sub(vec2(0, time.mul(0.35))), time.mul(0.3)))
    const c = mx_noise_float(vec3(p.mul(0.24).add(40), time.mul(0.2)))
    const d = p.sub(pointer.xz).length()
    const ring = sin(d.mul(2.2).sub(time.mul(5))).mul(exp(d.mul(-0.22))).mul(0.5)
    return vec2(a.add(b.mul(0.5)).add(ring), c.add(b.mul(0.5)).add(ring)).mul(near.mul(0.055).add(0.012))
  })()
  const n = normalize(vec3(ripple.x, 1, ripple.y))
  const view = normalize(positionWorld.sub(cameraPosition))
  const bounce = view.reflect(n)
  const up = normalize(vec3(bounce.x, max(bounce.y, 0.03), bounce.z))
  let mirrored: any = skyColor(up)
  let target: THREE.Object3D | null = null
  if (t.mirror) {
    const r = reflector({ resolutionScale: t.mirror, bounces: false })
    r.uvNode = r.uvNode!.add(ripple.mul(1.1))
    target = r.target
    mirrored = r.rgb
  }
  const fresnel = pow(float(1).sub(max(view.negate().dot(n), 0)), 4).mul(0.93).add(0.05)
  const deep = color('#06171b')
  const glint = pow(max(bounce.dot(sunDir), 0), 420).mul(3.5)
  const lit = mix(deep, mirrored, fresnel).add(glow.mul(glint))
  const g = positionWorld.xz.div(4)
  const cell = abs(fract(g.sub(0.5)).sub(0.5)).div(max(g.fwidth(), 0.0001))
  const wire = float(1).sub(min(min(cell.x, cell.y), 1)).mul(smoothstep(160, 20, positionWorld.sub(cameraPosition).length()))
  const plan = select(stage.greaterThan(1.5), vec3(0.16), select(stage.greaterThan(0.5), n.mul(0.5).add(0.5).pow(vec3(2.2)), vec3(0.01, 0.03, 0.04).add(vec3(0.05, 0.2, 0.2).mul(wire))))
  m.colorNode = select(stage.greaterThan(2.5), lit, plan)
  const mesh = new THREE.Mesh(geo, m)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, 0, (world.near + world.far) / 2)
  if (target) mesh.add(target)
  return mesh
}

/** 1. durak: bazalt adası. Sütunların yüksekliği ve gölgesi her karede yeniden hesaplanır. */
export function basalt(t: Tier) {
  const g = local(stops[0])
  const spots: [number, number, number][] = []
  const r = Math.sqrt(800 / t.columns) * 0.66, rows = Math.ceil(24 / r)
  for (let q = -rows; q <= rows; q++) for (let s = -rows; s <= rows; s++) {
    const x = r * Math.sqrt(3) * (q + s / 2), z = r * 1.5 * s
    const d = Math.hypot(x * 0.8, z)
    const edge = 17 + Math.sin(Math.atan2(z, x) * 3 + 0.6) * 3 + Math.sin(Math.atan2(z, x) * 7) * 1.6
    if (d < edge) spots.push([x, z, d / edge])
  }
  const geo = new THREE.CylinderGeometry(r * 0.975, r * 0.975, 1, 6).translate(0, 0.5, 0).toNonIndexed()
  geo.computeVertexNormals()
  const data = new Float32Array(spots.length * 4)
  spots.forEach(([x, z, d], i) => data.set([x, z, d, Math.random()], i * 4))
  geo.setAttribute('spot', new THREE.InstancedBufferAttribute(data, 4))
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.52, metalness: 0.1 })
  const spot = attribute('spot', 'vec4') as any
  const wave = sin(spot.z.mul(9).sub(time.mul(0.9)).add(spot.w.mul(0.7))).mul(0.5).add(0.5)
  const crown = pow(float(1).sub(spot.z), 1.35)
  const reach = exp(spot.xy.add(vec2(stops[0].x, stops[0].z)).sub(pointer.xz).length().mul(-0.28)) as any
  const tall = crown.mul(spot.w.mul(7).add(9)).mul(wave.mul(0.16).add(0.88)).add(spot.w.mul(1.2)).add(0.25).add(reach.mul(3.4))
  m.positionNode = vec3(positionLocal.x.add(spot.x), (positionLocal.y as any).mul((tall as any).add(3)).sub(3), positionLocal.z.add(spot.y))
  const top = step(0.5, normalLocal.y)
  const grain = mx_noise_float(positionWorld.mul(vec3(1.4, 0.5, 1.4))).mul(0.5).add(0.5)
  m.colorNode = mix(color('#23292b'), color('#6b655d'), grain.mul(0.7).add(spot.w.mul(0.3))).mul(mix(float(0.8), float(1.25), top))
  m.roughnessNode = mix(float(0.62), float(0.28), top.mul(grain))
  const seam = smoothstep(0.62, 1, wave).mul(smoothstep(0.9, 0.2, spot.z)).mul(step(0.72, spot.w))
  m.emissiveNode = color(accent).mul(seam.mul(top).mul(1.9).add(reach.mul(top).mul(0.9)))
  const mesh = shadowed(new THREE.Mesh(geo, staged(m, 1)))
  mesh.count = spots.length
  mesh.frustumCulled = false
  g.add(mesh)
  return g
}

const layers = [9, 14, 16, 12, 5]
const node = (l: number, i: number) => {
  const a = (i / layers[l]) * Math.PI * 2 + l * 0.5
  const rad = 2.4 + layers[l] * 0.36
  return new THREE.Vector3((l - 2) * 7, 12 + Math.sin(a) * rad * 0.95, Math.cos(a) * rad)
}
/** 2. durak: katmanlı ağ. Parçacıklar düğümler arasında sinyal taşır. */
export function network(t: Tier) {
  const g = local(stops[1])
  const nodes = layers.flatMap((n, l) => Array.from({ length: n }, (_, i) => node(l, i)))
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.35 })
  const beat = pow(sin(time.mul(1.6).sub(positionWorld.x.mul(0.22)).add(hash(instanceIndex).mul(2))).mul(0.5).add(0.5), 5)
  m.colorNode = color('#20302f')
  m.emissiveNode = mix(color(cool).mul(0.35), color('#eafff9').mul(2.6), beat)
  const balls = shadowed(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 2), staged(m, 0.4), nodes.length))
  const mat = new THREE.Matrix4()
  nodes.forEach((p, i) => balls.setMatrixAt(i, mat.makeTranslation(p.x, p.y, p.z)))
  balls.frustumCulled = false
  g.add(balls)

  const lines: number[] = [], from: number[] = [], to: number[] = []
  for (let l = 0; l < layers.length - 1; l++) for (let i = 0; i < layers[l]; i++) for (let j = 0; j < layers[l + 1]; j++) {
    if ((i * 7 + j * 3) % 5) continue
    const a = node(l, i), b = node(l + 1, j)
    lines.push(...a.toArray(), ...b.toArray()); from.push(...a.toArray()); to.push(...b.toArray())
  }
  const lg = new THREE.BufferGeometry()
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
  const lm = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  lm.colorNode = color(cool).mul(0.22)
  g.add(new THREE.LineSegments(lg, lm))
  g.add(stream(t.flow, from, to, { size: 0.1, tint: cool, hot: accent, speed: 0.2, spread: 0.07, arc: 0, gain: 26_000 * 0.3 / t.flow }))
  return g
}

type StreamOptions = { size: number; tint: string; hot: string; speed: number; spread: number; arc: number; gain?: number }
/** Verilen yollar boyunca akan parçacıklar. Konum tümüyle ekran kartında hesaplanır. */
function stream(count: number, from: number[], to: number[], o: StreamOptions) {
  const n = from.length / 3
  const a = new Float32Array(count * 3), b = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { a[i * 3 + k] = from[(i % n) * 3 + k]; b[i * 3 + k] = to[(i % n) * 3 + k] }
  const geo = quad()
  geo.setAttribute('pa', new THREE.InstancedBufferAttribute(a, 3))
  geo.setAttribute('pb', new THREE.InstancedBufferAttribute(b, 3))
  const seed = hash(instanceIndex), seed2 = hash(instanceIndex.add(7919))
  const k = fract(seed.add(time.mul(seed2.mul(0.6).add(0.7)).mul(o.speed)))
  const jitter = vec3(hash(instanceIndex.add(11)), hash(instanceIndex.add(23)), hash(instanceIndex.add(37))).sub(0.5).mul(2 * o.spread)
  const p = mix(attribute('pa', 'vec3') as any, attribute('pb', 'vec3') as any, k).add(jitter).add(vec3(0, sin(k.mul(Math.PI)).mul(o.arc), 0))
  const ends = smoothstep(0, 0.08, k).mul(smoothstep(1, 0.92, k))
  return sprites(geo, count, p, float(o.size).mul(seed2.mul(0.8).add(0.5)), mix(color(o.tint), color(o.hot), pow(seed, 6)).mul(ends).mul(o.gain ?? 1.1))
}

const quad = () => {
  const src = new THREE.PlaneGeometry(1, 1)
  const geo = new THREE.InstancedBufferGeometry()
  geo.index = src.index; geo.attributes = { ...src.attributes }
  return geo
}
function sprites(geo: THREE.InstancedBufferGeometry, count: number, position: any, size: any, tint: any) {
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  m.positionNode = position
  m.scaleNode = size
  const d = uv().sub(0.5).length().mul(2)
  m.colorNode = tint.mul(pow(max(float(1).sub(d), 0), 2)).mul(step(2.5, stage))
  geo.instanceCount = count
  const mesh = new THREE.Mesh(geo, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return mesh
}

/** Kameranın çevresini saran toz ve kıvılcım. Alan kamerayla kayar, taneler dünyada sabit kalır. */
export function dust(count: number) {
  const box = vec3(90, 34, 90)
  const s = vec3(hash(instanceIndex), hash(instanceIndex.add(101)), hash(instanceIndex.add(211)))
  const kind = hash(instanceIndex.add(307))
  const drift = vec3(time.mul(0.5), time.mul(kind.mul(0.7).add(0.1)), time.mul(0.22))
  const wrap = mod(s.mul(box).add(drift).sub(cameraPosition), box).sub(box.mul(0.5))
  const base = wrap.add(cameraPosition)
  const sway = vec3(sin(base.y.mul(0.5).add(time.mul(0.7)).add(kind.mul(9))), cos(base.x.mul(0.3).add(time.mul(0.5))), sin(base.x.mul(0.4).add(time.mul(0.6)))).mul(0.8)
  const away = base.sub(pointer)
  const push = normalize(away).mul(exp(away.length().mul(-0.35))).mul(4)
  const p = base.add(sway).add(push)
  const fade = smoothstep(45, 20, wrap.length()).mul(smoothstep(1.5, 6, wrap.length())).mul(smoothstep(-0.5, 0.6, p.y))
  const ember = step(0.93, kind)
  const flicker = sin(time.mul(kind.mul(5).add(1)).add(s.x.mul(40))).mul(0.35).add(0.65)
  const tint = mix(glow.add(0.12).mul(0.2), color(accent).mul(2.4), ember)
  return sprites(quad(), count, p, mix(float(0.07), float(0.12), ember), tint.mul(fade).mul(flicker))
}

/** 3. durak: kaynaklar, 2 yönlendirici, 14 işçi ve ortak sonuç hattı. */
export function automation(t: Tier) {
  const g = local(stops[2])
  const steel = () => new THREE.MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0.55, color: '#46504f' })
  const deck = shadowed(new THREE.Mesh(new THREE.BoxGeometry(46, 0.7, 24), staged(steel(), 2)))
  deck.position.set(0, 0.6, 0)
  g.add(deck)
  const workers = Array.from({ length: 14 }, (_, i) => new THREE.Vector3(7.5, 1, (i - 6.5) * 1.62))
  const routers = [new THREE.Vector3(-5, 1, -5.6), new THREE.Vector3(-5, 1, 5.6)]
  const inputs = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(-19, 1, (i - 2.5) * 3.5))
  const out = new THREE.Vector3(19, 1, 0)

  const wm = steel()
  const phase = hash(instanceIndex).mul(6.28)
  // Sıralı yenileme: bir işçi kısa süre kararır, sonra sıradaki işçiye geçilir.
  const turn = step(abs(mod(time.mul(0.55), 14).sub(float(instanceIndex))), 0.5)
  const busy = pow(sin(time.mul(2.3).add(phase)).mul(0.5).add(0.5), 2)
  const slot = step(0.35, fract(positionGeometry.y.mul(5))).mul(step(0.5, abs(normalLocal.x))).mul(step(abs(positionGeometry.z), 0.42))
  wm.emissiveNode = mix(color(accent).mul(busy.mul(1.7).add(0.25)), color(cool).mul(0.5), turn).mul(slot)
  const boxes = shadowed(new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 3.4, 1.15), staged(wm, 0.6), 14))
  const mat = new THREE.Matrix4()
  workers.forEach((p, i) => boxes.setMatrixAt(i, mat.makeTranslation(p.x, 2.6, p.z)))
  boxes.frustumCulled = false

  const rm = steel()
  rm.emissiveNode = color(accent).mul(step(0.86, sin(positionGeometry.y.mul(5).sub(time.mul(3))))).mul(1.6).mul(step(abs(normalLocal.y), 0.5))
  const towers = shadowed(new THREE.InstancedMesh(new THREE.CylinderGeometry(1.5, 1.9, 6.4, 8), staged(rm, 0.8), 2))
  routers.forEach((p, i) => towers.setMatrixAt(i, mat.makeTranslation(p.x, 4.1, p.z)))
  towers.frustumCulled = false

  const im = steel()
  im.emissiveNode = color(cool).mul(step(0.8, normalLocal.y)).mul(0.6)
  const pads = shadowed(new THREE.InstancedMesh(new THREE.BoxGeometry(2, 1.3, 1.6), staged(im, 0.6), 7))
  ;[...inputs, out].forEach((p, i) => pads.setMatrixAt(i, mat.makeTranslation(p.x, 1.6, p.z)))
  pads.frustumCulled = false
  g.add(boxes, towers, pads)

  // Paketler: gerçek gölge düşüren kutular, yol boyunca ilerler.
  const legs: [THREE.Vector3, THREE.Vector3][] = []
  inputs.forEach((p) => routers.forEach((r) => legs.push([p, r])))
  routers.forEach((r, k) => workers.slice(k * 7, k * 7 + 7).forEach((w) => legs.push([r, w])))
  workers.forEach((w) => legs.push([w, out]))
  const per = t.shadow ? 5 : 3, total = legs.length * per
  const a = new Float32Array(total * 4), b = new Float32Array(total * 4)
  for (let i = 0; i < total; i++) {
    const [p, q] = legs[i % legs.length]
    a.set([p.x, 2.4, p.z, (Math.floor(i / legs.length) + ((i * 0.37) % 1)) / per], i * 4)
    b.set([q.x, 2.4, q.z, 0.14 + (i % 5) * 0.012], i * 4)
  }
  const pg = new THREE.BoxGeometry(0.46, 0.46, 0.46)
  pg.setAttribute('pa', new THREE.InstancedBufferAttribute(a, 4))
  pg.setAttribute('pb', new THREE.InstancedBufferAttribute(b, 4))
  const pa = attribute('pa', 'vec4') as any, pb = attribute('pb', 'vec4') as any
  const k = fract(pa.w.add(time.mul(pb.w)))
  const ease = smoothstep(0, 1, k)
  const grow = smoothstep(0, 0.1, k).mul(smoothstep(1, 0.9, k))
  const pm = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 })
  pm.positionNode = positionLocal.mul(grow).add(mix(pa.xyz, pb.xyz, ease)).add(vec3(0, sin(k.mul(Math.PI)).mul(2.6), 0))
  pm.colorNode = color('#ffd9c2')
  pm.emissiveNode = mix(color(cool), color(accent), smoothstep(-8, 8, mix(pa.x, pb.x, k))).mul(1.5)
  const packets = new THREE.Mesh(pg, staged(pm, 0.4))
  packets.count = total
  packets.castShadow = true
  packets.frustumCulled = false
  g.add(packets)
  g.add(stream(Math.round(t.flow * 0.35), legs.flatMap(([p]) => [p.x, 2.4, p.z]), legs.flatMap(([, q]) => [q.x, 2.4, q.z]), { size: 0.1, tint: accent, hot: '#fff', speed: 0.3, spread: 0.25, arc: 2.6 }))
  return g
}

/** 4. durak: sunucu kabinleri. Işıkların yoğunluğu bu sayfayı sunan makinenin anlık yüküdür. */
export function servers() {
  const g = local(stops[3])
  const spots: THREE.Vector3[] = []
  for (const row of [-1, 0, 1]) for (let i = 0; i < 9; i++) spots.push(new THREE.Vector3((i - 4) * 4.1 + row * 1.4, 0, row * 9 - 3))
  const w = 3.3, h = 11, d = 4.4
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.34, metalness: 0.65 })
  const face = step(0.5, abs(normalLocal.z))
  const c = vec2(positionGeometry.x.div(w).add(0.5), positionGeometry.y.div(h).add(0.5))
  const unit = c.mul(vec2(14, 34))
  const cell = floor(unit), inside = fract(unit)
  const id = cell.x.add(cell.y.mul(61)).add(float(instanceIndex).mul(3181))
  const frame = step(0.07, c.x).mul(step(c.x, 0.93)).mul(step(0.03, c.y)).mul(step(c.y, 0.97))
  const dot = step(0.28, inside.x).mul(step(inside.x, 0.78)).mul(step(0.3, inside.y)).mul(step(inside.y, 0.62))
  const tick = hash(id.add(floor(time.mul(hash(id).mul(5).add(1.5))).mul(977)))
  const on = step(float(1).sub(cpuLoad.mul(0.75).add(0.1)), tick)
  const idle = step(0.9, hash(id.add(5)))
  const warm = step(0.9, hash(id.add(77)))
  m.colorNode = mix(color('#39464a'), color('#141b1e'), face.mul(frame)).mul(step(0.06, inside.y).mul(0.4).add(0.6))
  m.emissiveNode = mix(color(cool), color(accent), warm).mul(on.mul(2.6).add(idle.mul(0.6)).add(0.03)).mul(dot).mul(frame).mul(face)
  const racks = shadowed(new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), staged(m, 1), spots.length))
  const mat = new THREE.Matrix4()
  spots.forEach((p, i) => racks.setMatrixAt(i, mat.makeTranslation(p.x, h / 2 + 0.7, p.z)))
  racks.frustumCulled = false
  const deck = shadowed(new THREE.Mesh(new THREE.BoxGeometry(46, 0.8, 34), staged(new THREE.MeshStandardNodeMaterial({ color: '#2b3233', roughness: 0.38, metalness: 0.4 }), 2)))
  deck.position.set(0, 0.35, -3)
  // Aktif ve bekleyen kopya: iki yedekli hat, trafik birinden diğerine geçer.
  const live = smoothstep(-0.15, 0.15, sin(time.mul(0.35)))
  for (const [z, mine] of [[-7.5, live], [1.5, float(1).sub(live)]] as const) {
    const cm = new THREE.MeshStandardNodeMaterial({ color: '#30393a', roughness: 0.4, metalness: 0.6 })
    cm.emissiveNode = color(cool).mul(smoothstep(0.75, 1, sin(positionLocal.x.mul(0.6).sub(time.mul(5))))).mul(mine).mul(2.2)
    const pipe = shadowed(new THREE.Mesh(new THREE.BoxGeometry(44, 0.35, 0.7), staged(cm, 1)))
    pipe.position.set(0, h + 1.3, z)
    g.add(pipe)
  }
  g.add(racks, deck)
  g.rotation.y = -0.62
  return g
}

/** 5. durak: kasa ve iç içe koruma halkaları. Geçersiz istek kabukta söner. */
export function vault(t: Tier) {
  const g = local(stops[4])
  const center = 11
  const core = shadowed(new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 0), staged((() => {
    const m = new THREE.MeshStandardNodeMaterial({ color: '#d8cfc2', roughness: 0.18, metalness: 0.85 })
    m.emissiveNode = color(accent).mul(sin(time.mul(1.4)).mul(0.08).add(0.14))
    return m
  })(), 0.7)))
  core.position.y = center
  g.add(core)
  const rings: THREE.Object3D[] = []
  for (const [i, r] of [5.2, 7.2, 9.4].entries()) {
    const m = new THREE.MeshStandardNodeMaterial({ color: '#59625f', roughness: 0.3, metalness: 0.8 })
    const a = uv().x.mul(48 + i * 16)
    m.emissiveNode = color(i === 1 ? accent : cool).mul(step(0.82, fract(a))).mul(step(0.4, hash(floor(a)))).mul(1.6)
    const ring = shadowed(new THREE.Mesh(new THREE.TorusGeometry(r, 0.3 + i * 0.06, 8, 128), staged(m, 0.8)))
    ring.position.y = center
    rings.push(ring)
    g.add(ring)
  }
  const shell = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
  const facing = abs(normalWorld.dot(normalize(cameraPosition.sub(positionWorld))))
  const rim = pow(float(1).sub(facing), 3)
  const u = uv().mul(vec2(44, 22))
  const cellId = floor(u)
  const hit = step(0.985, hash(cellId.x.add(cellId.y.mul(97)).add(floor(time.mul(2)).mul(13))))
  const edge = max(step(0.94, fract(u.x)), step(0.94, fract(u.y)))
  shell.colorNode = mix(color(cool), color(accent), hit).mul(rim.mul(0.4).add(edge.mul(0.045)).add(hit.mul(0.28))).mul(step(2.5, stage))
  const dome = new THREE.Mesh(new THREE.SphereGeometry(12.2, 64, 32), shell)
  dome.position.y = center
  dome.renderOrder = 4
  g.add(dome)
  const from: number[] = [], to: number[] = []
  for (let i = 0; i < 240; i++) {
    const y = 1 - (i / 239) * 1.5, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y))
    const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize()
    const stop = i % 5 ? 3 : 12.2
    from.push(dir.x * 26, center + dir.y * 26, dir.z * 26); to.push(dir.x * stop, center + dir.y * stop, dir.z * stop)
  }
  g.add(stream(Math.round(t.flow * 0.5), from, to, { size: 0.13, tint: cool, hot: accent, speed: 0.16, spread: 0.3, arc: 0 }))
  const base = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(9, 11, 1.4, 6), staged(new THREE.MeshStandardNodeMaterial({ color: '#343b3b', roughness: 0.45 }), 1.5)))
  base.position.y = 0.4
  g.add(base)
  const spin = (time: number) => rings.forEach((r, i) => r.rotation.set(time * (0.13 + i * 0.05) + i, time * (0.19 - i * 0.07) + i * 1.3, 0))
  return { group: g, spin }
}
