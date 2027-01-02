// Veri merkezi koridoru. Işıkların yoğunluğu bu sayfayı sunan makinenin anlık yüküdür.
import * as THREE from 'three/webgpu'
import { abs, cameraPosition, color, exp, float, floor, fract, hash, instanceIndex, mix, normalLocal, positionGeometry, positionLocal, positionWorld, sin, smoothstep, step, time, vec2, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { accent, cool, cpuLoad, flakes, instances, noise, reflection, solid, stream, studio, type Stop, type Tier, type World } from '../common.ts'
import { dome, haze, lights, type Mood } from '../sky.ts'

export const hallStop: Stop = {
  from: { eye: [0, 5.4, 58], look: [0, 4.2, 20] }, rest: { eye: [-1.5, 3.1, 25], look: [0.5, 3.9, -8] }, to: { eye: [0, 3.4, -18], look: [0, 3.8, -60] },
  veil: '#12222b', sway: { left: 0.035, right: 0.08, up: 0.04, down: 0.04 }, back: 0.16,
}
const mood: Mood = {
  zenith: '#0b161d', horizon: '#1f3a47', glow: '#6fb4c8', light: '#d8f0ff', power: 1.5, fill: '#a8d4e8', ground: '#0c1418', ambient: 1.3,
  fog: 0.0115, thin: 0, sun: [72, 20], bloom: 0.55, night: 1,
}
const rows = 26, gap = 2.3, D = 3.4, HH = 7

export function hall(t: Tier, renderer: THREE.WebGPURenderer): World {
  const scene = new THREE.Scene(), low = t.level === 'low'
  if (!low) { scene.environment = studio(renderer, 'cool'); scene.environmentIntensity = 0.5 }
  const near = 32
  const spots: THREE.Matrix4[] = []
  for (const side of [-1, 1]) for (let i = 0; i < rows * 2; i++) spots.push(new THREE.Matrix4().makeTranslation(side * (gap + 1.1 + D / 2), HH / 2 + 0.1, near - i * 2.1))
  const m = solid(t, { roughness: 0.36, metalness: 0.55 })
  const w = 2.02
  const front = step(0.5, abs(normalLocal.x))
  const c = vec2(positionGeometry.z.div(w).add(0.5), positionGeometry.y.div(HH).add(0.5))
  // Her kabinde 24 sunucu; her birinde havalandırma ızgarası, disk yuvaları ve durum ışıkları.
  const unit = c.y.mul(24), slot = floor(unit), v = fract(unit)
  const key = slot.add(float(instanceIndex).mul(53))
  const inner = step(0.055, c.x).mul(step(c.x, 0.945)).mul(step(0.02, c.y)).mul(step(c.y, 0.985))
  const seam = step(0.1, v).mul(step(v, 0.92))
  const kind = hash(key.add(300))
  const bays = fract(c.x.mul(mix(float(9), float(13), step(0.5, kind)))), mesh = step(0.35, fract(c.x.mul(46))).mul(step(0.35, fract(v.mul(4))))
  const drive = step(0.12, bays).mul(step(bays, 0.88)).mul(step(c.x, 0.72))
  const metal = mix(color('#0b1013'), mix(color('#2b353b'), color('#454f55'), hash(key)), seam)
  m.colorNode = mix(color('#3a464d'), mix(metal, mix(metal.mul(0.45), metal.mul(1.25), drive), mesh.mul(0.6).add(0.4)), inner).mul(mix(float(0.55), float(1), front))
  const col = floor(c.x.mul(30)), dotX = fract(c.x.mul(30))
  const id = col.add(key.mul(31))
  const dot = step(0.25, dotX).mul(step(dotX, 0.75)).mul(step(0.38, v)).mul(step(v, 0.62)).mul(step(0.74, c.x)).mul(step(c.x, 0.93))
  const tick = hash(id.add(floor(time.mul(hash(id).mul(6).add(2))).mul(977)))
  const on = step(float(1).sub(cpuLoad.mul(0.7).add(0.22)), tick)
  const tint = mix(mix(color(cool), color('#6fb6ff'), step(0.55, hash(id.add(3)))), color(accent), step(0.86, hash(id.add(77))))
  const strip = step(c.x, 0.03).add(step(0.97, c.x)).mul(step(0.02, c.y))
  // Kabin yüzünü tavandaki şerit ışık yukarıdan yalar.
  const wash = exp(float(HH).sub(positionWorld.y).mul(-0.42)).mul(0.13)
  m.emissiveNode = tint.mul(dot.mul(seam).mul(inner).mul(on.mul(4.2).add(0.12)))
    .add(color(cool).mul(step(0.4, v).mul(step(v, 0.46)).mul(step(c.x, 0.1)).mul(inner)).mul(0.9))
    .add(color('#2fb8d8').mul(strip).mul(0.5)).mul(front).add(color('#bfe6f5').mul(wash).mul(front))
  scene.add(instances(new THREE.BoxGeometry(D, HH, w), m, spots))

  // Tavan: ışık şeritleri, kablo köprüleri ve askılar.
  const lampM = new THREE.MeshBasicNodeMaterial()
  lampM.colorNode = color('#e6f7ff').mul(2.6)
  const lamps: THREE.Matrix4[] = []
  for (let i = 0; i < 27; i++) lamps.push(new THREE.Matrix4().makeTranslation(0, 9.15, near - i * 4.2))
  scene.add(instances(new THREE.BoxGeometry(0.36, 0.1, 3.1), lampM, lamps))
  const roofM = solid(t, { color: '#1a2226', roughness: 0.8 })
  const grid = step(0.94, fract(positionWorld.z.mul(0.476))).add(step(0.96, fract(positionWorld.x.mul(0.5))))
  roofM.colorNode = mix(color('#182024'), color('#39464c'), grid)
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(40, 160).rotateX(Math.PI / 2), roofM)
  roof.position.set(0, 9.4, -30)
  const tray: THREE.BufferGeometry[] = []
  for (const x of [-2.5, 2.5]) {
    for (const s of [-0.62, 0.62]) tray.push(new THREE.BoxGeometry(0.07, 0.28, 116).translate(x + s, 8.05, -24))
    for (let z = near; z > -82; z -= low ? 2.4 : 1.2) tray.push(new THREE.BoxGeometry(1.24, 0.05, 0.09).translate(x, 7.94, z))
    for (let z = near; z > -82; z -= 6.3) tray.push(new THREE.BoxGeometry(0.05, 1.3, 0.05).translate(x + 0.62, 8.7, z), new THREE.BoxGeometry(0.05, 1.3, 0.05).translate(x - 0.62, 8.7, z))
  }
  const rail = new THREE.Mesh(mergeGeometries(tray)!, solid(t, { color: '#7c8a91', roughness: 0.4, metalness: 0.6 }))
  const wires = [accent, '#2f8fb8', '#d7dde0', '#e0a93a'].map((shade, n) => {
    const list: THREE.BufferGeometry[] = []
    for (const x of [-2.5, 2.5]) for (let k = 0; k < 3; k++) {
      const o = (n * 3 + k - 5.5) * 0.095
      list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => new THREE.Vector3(x + o + Math.sin(i * 1.7 + n * 2 + k) * 0.03, 8.05 + Math.sin(i * 2.3 + k * 3) * 0.02, near - i * 5))), low ? 48 : 96, 0.045, 5))
    }
    const wm = solid(t, { color: shade, roughness: 0.5 })
    // Yük arttıkça hızlanan veri darbesi.
    wm.emissiveNode = color(shade).mul(smoothstep(0.93, 1, sin(positionLocal.z.mul(0.5).add(time.mul(3 + n)).add(n * 2)))).mul(cpuLoad.mul(3).add(0.8))
    return new THREE.Mesh(mergeGeometries(list)!, wm)
  })
  scene.add(roof, rail, ...wires)

  // Zemin: parlak karo, kabinleri ve ışıkları yansıtır.
  const fm = solid(t, { roughness: 0.4 })
  const r = reflection(t, { scale: 0.6, rough: 0.0012, speed: 0 })
  const tile = positionWorld.xz.mul(0.62), tf: any = fract(tile), tid: any = floor(tile)
  const joint = step(0.018, tf.x).mul(step(0.018, tf.y))
  const vent = step(0.75, hash(tid.x.add(tid.y.mul(57)).add(500))).mul(step(0.4, fract(tf.x.mul(14)))).mul(step(0.1, tf.y)).mul(step(tf.y, 0.9)).mul(step(abs(positionWorld.x), 2.4))
  fm.colorNode = mix(color('#0d1316'), mix(color('#313c42'), color('#3b474d'), hash(tid.x.add(tid.y.mul(13)).add(90))), joint).mul(float(1).sub(vent.mul(0.8)))
  const stripes = exp(abs(positionWorld.x).mul(-1.6)).mul(low ? 0.2 : 0)
  fm.emissiveNode = r.image.mul(r.fresnel.mul(0.55).add(0.26)).mul(joint.mul(0.7).add(0.3)).mul(float(1).sub(vent.mul(0.7))).mul(low ? 0.35 : 1).mul(noise(positionWorld.mul(0.8)).mul(0.4).add(0.75)).add(color('#cfeefa').mul(stripes))
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 180).rotateX(-Math.PI / 2), fm)
  floorMesh.position.z = -30
  floorMesh.receiveShadow = true
  if (r.target) { r.target.position.z = 0; floorMesh.add(r.target) }
  const endM = new THREE.MeshBasicNodeMaterial()
  endM.colorNode = mix(color('#0f1d24'), mix(color('#7fd3ea').mul(0.55), color('#ffd2a3').mul(1.9), smoothstep(2.4, -2.9, positionLocal.y.add(1))).mul(smoothstep(0.03, 0.06, abs(positionLocal.x))), smoothstep(1.7, 1.6, abs(positionLocal.x)).mul(smoothstep(2.9, 2.8, abs(positionLocal.y.add(1)))))
  const end = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), endM)
  end.position.set(0, 4.6, -80)
  scene.add(floorMesh, end, dome(t, { space: true, disc: 0 }))
  const wire = (x: number) => ({ a: [x, 8.3, near], b: [x, 8.3, -80] })
  const a: number[] = [], b: number[] = []
  for (const x of [-2.9, -2.5, -2.1, 2.1, 2.5, 2.9]) { const l = wire(x); a.push(...l.a); b.push(...l.b) }
  scene.add(
    stream(Math.round(7000 * Math.max(0.2, t.grains)), a, b, { size: 0.07, tint: color('#a8ecff'), hot: color(accent).mul(2), speed: 9, spread: 0.12, gain: 0.9 }),
    flakes(Math.round(7000 * t.grains), { box: [18, 14, 40], drift: [0.05, 0.12, 0.2], size: 0.022, tint: color('#cdefff').mul(0.35), sway: 0.25 }),
  )
  // Zemine çöken soğuk hava: kapı ışığını tutar, koridora derinlik verir.
  if (!low) {
    const cold = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide })
    const flow = noise(positionWorld.mul(0.55).add(vec3(0, time.mul(0.03), time.mul(0.16)))).mul(noise(positionWorld.mul(1.7).add(vec3(time.mul(0.05), 0, time.mul(0.3)))).add(0.35))
    cold.colorNode = color('#7fd0e6').mul(flow).mul(smoothstep(0.5, 0.15, abs(positionGeometry.y))).mul(smoothstep(3, 9, positionWorld.distance(cameraPosition))).mul(0.055)
    const floorY = 0, sheets = Array.from({ length: 16 }, (_, i) => new THREE.Matrix4().makeTranslation(0, floorY + 0.55, 12 - i * 4.2))
    const veil = instances(new THREE.PlaneGeometry(9, 1.6), cold, sheets)
    veil.castShadow = veil.receiveShadow = false; veil.renderOrder = 4
    scene.add(veil)
  }
  scene.fogNode = haze()
  const light = lights(scene, mood, 0, 40, [0, 0, 0])
  return { scene, mood, light }
}
