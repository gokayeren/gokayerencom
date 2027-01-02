// Kutup gecesi: dağın içine gömülü kasa, donmuş göl ve kutup ışıkları.
import * as THREE from 'three/webgpu'
import { abs, cameraPosition, color, exp, float, floor, Fn, fract, hash, length, mix, positionLocal, positionWorld, sin, smoothstep, step, texture, time, uv, vec2, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { accent, cool, file, flakes, instances, load, noise, reflection, shadowed, solid, type Stop, type Tier, type World } from '../common.ts'
import { aurora, dome, haze, lights, toward, type Mood } from '../sky.ts'
import { COLS, GAIN, lamps, LOW, MOON, ROWS, SPAN, warp } from './snow.ts'

const moon = toward(...MOON)

export const polarStop: Stop = {
  from: { eye: [-60, 34, 96], look: [0, 16, 0] }, rest: { eye: [-15, 5.2, 47], look: [1, 17, -10] }, to: { eye: [0, 8.4, 15], look: [0, 8.4, -10] },
  veil: '#16303a', sway: { left: 0.12, right: 0.12, up: 0.06, down: 0 }, back: 0.35, floor: 0.7,
}
const mood: Mood = {
  zenith: '#030812', horizon: '#12303e', glow: '#2b6a6a', light: '#a9d0ff', power: 2.5, fill: '#3f8f93', ground: '#0b1620', ambient: 0.95,
  fog: 0.0032, thin: 0.02, sun: MOON, bloom: 0.6, night: 1,
}
/** İşlenmiş arazi: 16 bit yükseklik ağı. */
const heights = async () => {
  const r = await fetch(file('/polar/height.bin'))
  if (!r.ok) throw new Error(`height.bin: ${r.status}`)
  return new Uint16Array(await r.arrayBuffer())
}

export async function polar(t: Tier): Promise<World> {
  const scene = new THREE.Scene(), low = t.level === 'low'
  const slim = innerWidth / innerHeight < 0.8
  const [grid, skin, grain] = await Promise.all([heights(), load(`/polar/land${slim && !t.rich ? '-2k' : '-4k'}.webp`, { color: true, sharp: low ? 8 : 16 }), load('/polar/grain.webp', { sharp: low ? 2 : 8, tile: true })])
  const skip = t.rich ? 1 : 2, nx = COLS / skip, nz = ROWS / skip
  const at = (i: number, j: number) => grid[j * (COLS + 1) + i] / 65535 * SPAN + LOW
  const geo = new THREE.PlaneGeometry(1, 1, nx, nz), p = geo.attributes.position
  for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, k++) { const [x, z] = warp(i / nx * 2 - 1, j / nz * 2 - 1); p.setXYZ(k, x, at(i * skip, j * skip), z) }
  geo.computeVertexNormals(); geo.computeBoundingSphere()
  // Ay ışığı, gölge, kaya ve kar yüzeye işlenmiştir; burada yalnızca yakın plandaki dalga ve kristaller eklenir.
  const sm = new THREE.MeshBasicNodeMaterial()
  sm.colorNode = Fn(() => {
    const spot: any = (positionWorld.xz as any).mul(vec2(1, -1)), line: any = positionWorld.sub(cameraPosition), away = line.length()
    const near = texture(grain, spot.div(9)), wide: any = low ? vec3(0.5, 0.5, 0) : texture(grain, vec2(spot.x.mul(0.8).add(spot.y.mul(0.6)), spot.y.mul(0.8).sub(spot.x.mul(0.6))).div(37))
    const tilt: any = (near.rg as any).sub(0.5).mul(exp(away.mul(-0.028))).add((wide.rg as any).sub(0.5).mul(exp(away.mul(-0.01)).mul(0.8)))
    const relief: any = tilt.x.mul(-moon.x).add(tilt.y.mul(-moon.z)).mul(low ? 3.2 : 2.6).add(1)
    const base: any = (texture(skin, uv()).rgb as any).mul(GAIN)
    // Kristal yalnızca belli açıdan parlar: kamera kımıldadıkça yanıp söner.
    const flash = smoothstep(0.62, 0.95, near.b).mul(smoothstep(0.6, 0.78, noise((positionWorld as any).mul(4).add(line.div(away).mul(26))))).mul(exp(away.mul(-0.045)))
    return base.mul(relief.clamp(0.35, 1.9)).add(base.mul(flash).mul(7))
  })()
  const land = new THREE.Mesh(geo, sm)
  land.castShadow = true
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
  const posts: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [], ground = new THREE.Raycaster()
  for (const [x, z] of lamps) { ground.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0)); const y = ground.intersectObject(land)[0]?.point.y ?? 0; posts.push(new THREE.Matrix4().makeTranslation(x, y + 0.7, z)); heads.push(new THREE.Matrix4().makeTranslation(x, y + 1.5, z)) }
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
  const sky = dome(t, { stars: 0.9, disc: 2 })
  sky.add(aurora(t))
  scene.add(ice, sky)
  scene.add(flakes(Math.round(34000 * Math.max(0.18, t.grains)), { box: [60, 36, 60], drift: [1.1, -1.5, 0.5], size: 0.07, tint: color('#dcefff').mul(0.5), sway: 0.6 }))
  scene.fogNode = haze()
  const light = lights(scene, mood, t.shadow, 62, [0, 6, -4], false)
  return { scene, mood, light, update: (s) => { rings.forEach((g, i) => { g.rotation.z = s * [0.09, -0.15, 0.24][i] }); hub.rotation.z = Math.sin(s * 0.3) * 1.4 }, dispose: () => { for (const x of [skin, grain]) x.dispose() } }
}
