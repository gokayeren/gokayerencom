// Kutup gecesi: dağın içine gömülü kasa, donmuş göl ve kutup ışıkları.
import * as THREE from 'three/webgpu'
import { abs, color, exp, float, floor, fract, hash, length, mix, normalWorld, positionLocal, positionWorld, sin, smoothstep, step, time, uv, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { accent, cool, flakes, instances, noise, reflection, shadowed, solid, type Stop, type Tier, type World } from '../common.ts'
import { dome, haze, lights, type Mood } from '../sky.ts'

export const polarStop: Stop = {
  from: { eye: [-60, 34, 96], look: [0, 16, 0] }, rest: { eye: [-15, 5.2, 47], look: [1, 17, -10] }, to: { eye: [0, 8.4, 15], look: [0, 8.4, -10] },
  veil: '#16303a', back: 0.35,
}
const mood: Mood = {
  zenith: '#030812', horizon: '#12303e', glow: '#2b6a6a', light: '#a9d0ff', power: 2.5, fill: '#3f8f93', ground: '#0b1620', ambient: 0.95,
  fog: 0.0032, thin: 0.02, sun: [31, 205], bloom: 0.6, night: 1,
}
const hsh = (x: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 }
const val = (x: number, z: number) => {
  const X = Math.floor(x), Z = Math.floor(z), e = (v: number) => v * v * v * (v * (v * 6 - 15) + 10), u = e(x - X), v = e(z - Z)
  const a = hsh(X, Z), b = hsh(X + 1, Z), c = hsh(X, Z + 1), d = hsh(X + 1, Z + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const soft = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
/** Göl önde, dağ arkada; kapının önü düzdür. */
function height(x: number, z: number) {
  const shore = 27 + Math.sin(x * 0.07) * 3 + val(x * 0.09, 3) * 5
  let ridge = 0, amp = 0.55, f = 0.016
  for (let o = 0; o < 6; o++) { const n = 1 - Math.abs(val(x * f + 31.7, z * f + 11.3) * 2 - 1); ridge += n * n * amp; amp *= 0.48; f *= 2.07 }
  const rise = soft(shore, shore - 9, z) * 3.4 + soft(2, -120, z) * (14 + ridge * 44) + soft(35, 130, Math.abs(x)) * soft(70, -40, z) * (5 + ridge * 30)
  const drift = val(x * 0.12, z * 0.12) * 1.7 * soft(shore, shore - 14, z)
  const apron = soft(17, 9, Math.abs(x)) * soft(-14, -4, z)
  return -1.6 + rise * (1 - apron) + drift * (1 - apron) + apron * soft(shore, shore - 9, z) * 3.6
}

export function polar(t: Tier): World {
  const scene = new THREE.Scene(), low = t.level === 'low'
  const n = low ? 150 : t.rich ? 300 : 210
  const geo = new THREE.PlaneGeometry(520, 420, n, Math.round(n * 0.8)).rotateX(-Math.PI / 2)
  const p = geo.attributes.position
  // Ağ, kapının çevresinde sıklaşır.
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 260, z = p.getZ(i) / 210; const X = x * Math.abs(x) ** 0.6 * 260, Z = (z < 0 ? -1 : 1) * Math.abs(z) ** 1.5 * 210 - 20; p.setXYZ(i, X, height(X, Z), Z) }
  geo.computeVertexNormals()
  const sm = solid(t, { roughness: 0.75 })
  const grain = noise(positionWorld.mul(1.3)), broad = noise(positionWorld.mul(vec3(0.12, 0.3, 0.12)))
  const cliff = smoothstep(0.7, 0.5, normalWorld.y.add(broad.sub(0.5).mul(0.35)).add(grain.sub(0.5).mul(0.16)))
  const spark = step(0.985, hash(floor(positionWorld.x.mul(9)).add(floor(positionWorld.z.mul(9)).mul(331)).add(7000))).mul(low ? 0 : 0.9)
  sm.colorNode = mix(color('#dfeaf3').mul(grain.mul(0.18).add(0.86)), mix(color('#1b242c'), color('#46525b'), noise(positionWorld.mul(vec3(0.5, 2.4, 0.5)))), cliff)
  // Kapıdan kara vuran sıcak ışık.
  const spill = exp(length(positionWorld.sub(vec3(0, 6, 4))).mul(-0.115)).mul(smoothstep(-4, 6, positionWorld.z))
  sm.emissiveNode = color(accent).mul(spill).mul(0.62).add(color('#cfe9ff').mul(spark).mul(0.35).mul(float(1).sub(cliff)))
  const land = shadowed(new THREE.Mesh(geo, sm))
  scene.add(land)

  // Beton giriş: dağdan çıkan kama, içinde yuvarlak çelik kapı.
  const cm = solid(t, { roughness: 0.85 })
  const seam = step(0.975, fract(positionWorld.y.mul(0.42))).add(step(0.985, fract(positionWorld.x.mul(0.21).add(0.5))))
  cm.colorNode = color('#8d969b').mul(noise(positionWorld.mul(vec3(0.7, 0.25, 0.7))).mul(0.45).add(0.68)).mul(float(1).sub(seam.mul(0.4)))
  cm.emissiveNode = color(accent).mul(exp(length(positionWorld.sub(vec3(0, 8.4, 5))).mul(-0.3))).mul(0.22)
  const frame = new THREE.Shape()
  frame.moveTo(-9, 0); frame.lineTo(9, 0); frame.lineTo(7.4, 19); frame.lineTo(-7.4, 19); frame.lineTo(-9, 0)
  const hole = new THREE.Path(); hole.absarc(0, 7, 5.6, 0, Math.PI * 2, true); frame.holes.push(hole)
  const portal = shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(frame, { depth: 26, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 2, curveSegments: 40 }), cm))
  portal.position.set(0, 1.4, -21.5)
  const wing = shadowed(new THREE.Mesh(mergeGeometries([-1, 1].map((s) => new THREE.BoxGeometry(1.2, 7, 15).rotateY(s * 0.32).translate(s * 12.4, 3.6, 8)))!, cm))
  scene.add(portal, wing)

  const door = new THREE.Group(); door.position.set(0, 8.4, 2.2)
  const steel = (shade: string) => solid(t, { color: shade, roughness: 0.28, metalness: 0.85 })
  const plate = steel('#7f8d95')
  const rad = length(positionLocal.xy), brushed = noise(vec3(rad.mul(9), 1, 1)).mul(0.35).add(0.75)
  plate.colorNode = color('#8a989f').mul(brushed).mul(step(0.05, abs(fract(rad.mul(0.62)).sub(0.5))).mul(0.5).add(0.5))
  const disc = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(5.45, 5.45, 1.2, 72).rotateX(Math.PI / 2), plate))
  const halo = new THREE.MeshBasicNodeMaterial()
  halo.colorNode = color(accent).mul(sin(time.mul(1.2)).mul(0.25).add(2.6))
  const rim = new THREE.Mesh(new THREE.TorusGeometry(5.52, 0.1, 8, 96), halo); rim.position.z = 0.62
  door.add(disc, rim)
  // Kilit halkaları ters yönlere döner; ışık dişleri doğrulanan adımları gösterir.
  const rings = [[4.55, 0.3, 40, cool], [3.45, 0.26, 28, accent], [2.35, 0.24, 18, cool]].map(([r, w, teeth, shade], i) => {
    const m = steel('#59656c'), a = uv().x.mul(teeth as number)
    m.emissiveNode = color(shade as string).mul(step(0.7, fract(a))).mul(step(0.35, hash(floor(a).add(i * 50)))).mul(step(0, sin(floor(a).mul(0.7).sub(time.mul(1.6)))).mul(1.7).add(0.35))
    const ring = shadowed(new THREE.Mesh(new THREE.TorusGeometry(r as number, w as number, 10, 96), m)); ring.position.z = 0.75
    const g = new THREE.Group(); g.add(ring)
    const bolts = instances(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 10).rotateX(Math.PI / 2), steel('#aab5bb'), Array.from({ length: 12 - i * 2 }, (_, k) => { const b = (k / (12 - i * 2)) * Math.PI * 2; return new THREE.Matrix4().makeTranslation(Math.cos(b) * (r as number), Math.sin(b) * (r as number), 1.05) }))
    g.add(bolts)
    door.add(g)
    return g
  })
  const wheel: THREE.BufferGeometry[] = [new THREE.TorusGeometry(1.25, 0.12, 8, 40), new THREE.CylinderGeometry(0.42, 0.5, 1, 20).rotateX(Math.PI / 2)]
  for (let i = 0; i < 5; i++) wheel.push(new THREE.CylinderGeometry(0.07, 0.07, 1.25, 6).translate(0, 0.62, 0).rotateZ((i / 5) * Math.PI * 2))
  const hub = shadowed(new THREE.Mesh(mergeGeometries(wheel)!, steel('#c9d2d6'))); hub.position.z = 1.5
  door.add(hub)
  scene.add(door)

  // Göle inen yolun lambaları.
  const posts: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = []
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const x = s * (7.6 - i * 0.15), z = 8 + i * 3.6, y = height(x, z); posts.push(new THREE.Matrix4().makeTranslation(x, y + 0.7, z)); heads.push(new THREE.Matrix4().makeTranslation(x, y + 1.5, z)) }
  const lamp = new THREE.MeshBasicNodeMaterial(); lamp.colorNode = color('#ffb27a').mul(3)
  scene.add(instances(new THREE.CylinderGeometry(0.07, 0.09, 1.5, 6), solid(t, { color: '#2a3238' }), posts), instances(new THREE.SphereGeometry(0.2, 10, 8), lamp, heads))

  // Donmuş göl: çatlaklı, altı koyu, yüzeyi gökyüzünü yansıtan buz.
  const im = new THREE.MeshLambertNodeMaterial()
  const r = reflection(t, { scale: 0.5, rough: 0.014, speed: 0 })
  const crack = smoothstep(0.035, 0, abs(noise(vec3(positionWorld.x.mul(0.35), 4, positionWorld.z.mul(0.35))).sub(0.5))).add(smoothstep(0.02, 0, abs(noise(vec3(positionWorld.x.mul(0.9), 9, positionWorld.z.mul(0.9))).sub(0.5))).mul(0.5))
  const frost = smoothstep(0.5, 0.78, noise(vec3(positionWorld.x.mul(0.16), 1, positionWorld.z.mul(0.16)))).mul(0.7)
  im.colorNode = mix(mix(color('#0a2230'), color('#7fb4c4'), crack.mul(0.4)), color('#c9dbe6'), frost)
  im.emissiveNode = r.image.mul(r.fresnel.mul(0.7).add(0.3)).mul(float(1).sub(frost.mul(0.75)))
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(700, 500).rotateX(-Math.PI / 2), im)
  ice.receiveShadow = true
  if (r.target) ice.add(r.target)
  scene.add(ice, dome(t, { aurora: true, stars: 0.9, disc: 2 }))
  scene.add(flakes(Math.round(34000 * Math.max(0.18, t.grains)), { box: [60, 36, 60], drift: [1.1, -1.5, 0.5], size: 0.07, tint: color('#dcefff').mul(0.5), sway: 0.6 }))
  scene.fogNode = haze()
  const light = lights(scene, mood, t.shadow, 62, [0, 6, -4], false)
  return { scene, mood, light, update: (s) => { rings.forEach((g, i) => { g.rotation.z = s * [0.09, -0.15, 0.24][i] }); hub.rotation.z = Math.sin(s * 0.3) * 1.4 } }
}
