// Otomasyon hattı: robot kollar gelen işleri bir banttan alır, denetler ve ötekine bırakır.
// Kolların bütün eklemleri ters kinematikle, bantların zamanıyla eş hesaplanır; hiçbir iş atlanmaz ya da iki kez işlenmez.
import * as THREE from 'three/webgpu'
import { abs, attribute, color, exp, float, fract, hash, instanceIndex, mix, normalGeometry, positionGeometry, positionLocal, positionWorld, sin, smoothstep, step, time, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { accent, cool, flakes, instances, noise, random, reflection, shadowed, solid, studio, type Stop, type Tier, type World } from '../common.ts'
import { dome, haze, lights, type Mood } from '../sky.ts'

export const lineStop: Stop = {
  from: { eye: [-24, 9, 17], look: [-6, 1.5, 0] }, rest: { eye: [-9.4, 4.1, 8.6], look: [-0.4, 1.75, -0.6] }, to: { eye: [4, 2.6, 5.2], look: [14, 1.6, -1] },
  veil: '#1a2530', sway: { left: 0.14, right: 0.015, up: 0.08, down: 0.06 }, back: 0.32,
}
const mood: Mood = {
  zenith: '#0a1017', horizon: '#1d2c39', glow: '#ffc48a', light: '#ffe9d2', power: 2.7, fill: '#9fc3e0', ground: '#1a1410', ambient: 0.5,
  fog: 0.016, thin: 0.02, sun: [58, 205], bloom: 0.4, night: 1,
}
const ARMS = 5, GAP = 4.2, BELT = 1.02, SIDE = 1.95, SPEED = 0.95, STEP = 1.68, FIRST = -8.4
const PERIOD = (ARMS * STEP) / SPEED, CARRY = 2.5, SHOULDER = 1.52, L1 = 1.72, L2 = 1.62, TOOL = 0.74, SIZE = 0.72

const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * x * (x * (x * 6 - 15) + 10) }
const put = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
const join = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map((g) => { const f = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(f.attributes)) if (!['position', 'normal', 'uv'].includes(k)) f.deleteAttribute(k); return f }))!
/** İki uç yarıçapı farklı, kenarları yumuşak kol gövdesi; +y boyunca uzanır. */
const limb = (l: number, a: number, b: number, depth: number, n: number) => {
  const s = new THREE.Shape()
  const k = Math.asin((a - b) / l)
  s.absarc(0, 0, a, Math.PI - k, 2 * Math.PI + k, false)
  s.absarc(0, l, b, k, Math.PI - k, false)
  return new THREE.ExtrudeGeometry(s, { depth: depth - 0.08, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: n, curveSegments: n * 6 }).translate(0, 0, -depth / 2 + 0.04)
}

export function line(t: Tier, renderer: THREE.WebGPURenderer): World {
  const scene = new THREE.Scene(), low = t.level === 'low', n = low ? 2 : 4, round = low ? 20 : 40
  if (!low) { scene.environment = studio(renderer, 'warm'); scene.environmentIntensity = 0.62 }
  const paint = (c: string, rough = 0.32) => {
    if (!t.rich) return solid(t, { color: c, roughness: rough, metalness: 0.05 })
    const m = new THREE.MeshPhysicalNodeMaterial({ color: c, roughness: rough, clearcoat: 0.85, clearcoatRoughness: 0.16 })
    // Boyada hafif kullanım izi: dümdüz plastik görünmez.
    m.roughnessNode = float(rough).add(noise(positionLocal.mul(9)).sub(0.5).mul(0.22))
    return m
  }
  const white = paint('#e9ebe8'), orange = paint('#f0641e'), dark = solid(t, { color: '#1b2126', roughness: 0.42, metalness: 0.5 }), steel = solid(t, { color: '#b9c1c6', roughness: 0.24, metalness: 0.95 })
  const lamp = new THREE.MeshBasicNodeMaterial(); lamp.colorNode = color(cool).mul(1.7)

  // Robot kol parçaları. Her kol aynı geometriyi paylaşır.
  const cyl = (r: number, h: number, r2 = r) => new THREE.CylinderGeometry(r2, r, h, round)
  const hub = (r: number, d: number) => put(new THREE.CylinderGeometry(r, r, d, round), 0, 0, 0, Math.PI / 2)
  const bolts = (r: number, z: number, count: number) => Array.from({ length: low ? 0 : count }, (_, i) => put(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), Math.cos(i / count * 6.283) * r, Math.sin(i / count * 6.283) * r, z, Math.PI / 2))
  const parts = {
    foot: [[dark, join([cyl(0.62, 0.12).translate(0, 0.06, 0), cyl(0.44, 0.62, 0.38).translate(0, 0.42, 0), ...Array.from({ length: 8 }, (_, i) => cyl(0.035, 0.05).translate(Math.cos(i * 0.785) * 0.54, 0.14, Math.sin(i * 0.785) * 0.54))])], [lamp, new THREE.TorusGeometry(0.4, 0.014, 8, round).rotateX(Math.PI / 2).translate(0, 0.71, 0)]],
    turret: [[white, join([cyl(0.42, 0.34, 0.4).translate(0, 0.92, 0), new RoundedBoxGeometry(0.62, 0.74, 0.62, n, 0.12).translate(-0.04, 1.3, 0)])], [dark, join([hub(0.3, 0.86).translate(0, SHOULDER, 0), ...bolts(0.22, 0.44, 8).map((g) => g.translate(0, SHOULDER, 0))])], [orange, new RoundedBoxGeometry(0.3, 0.42, 0.5, n, 0.08).translate(-0.42, 1.16, 0)]],
    upper: [[orange, limb(L1, 0.3, 0.22, 0.4, n)], [dark, join([hub(0.21, 0.6), hub(0.17, 0.56).translate(0, L1, 0), ...bolts(0.14, 0.31, 6), new RoundedBoxGeometry(0.16, L1 * 0.52, 0.46, n, 0.05).translate(0, L1 * 0.5, 0)])]],
    fore: [[white, join([new RoundedBoxGeometry(0.44, 0.48, 0.44, n, 0.11), cyl(0.17, L2 - 0.32, 0.115).translate(0, L2 / 2 + 0.05, 0)])], [dark, join([hub(0.13, 0.34).translate(0, L2, 0), cyl(0.185, 0.07).translate(0, 0.34, 0), cyl(0.05, 0.42).translate(-0.24, 0.1, 0.1)])], [lamp, new THREE.TorusGeometry(0.152, 0.01, 8, round).rotateX(Math.PI / 2).translate(0, 0.86, 0)]],
    tool: [[white, cyl(0.12, 0.24, 0.1).translate(0, 0.14, 0)], [steel, join([cyl(0.105, 0.05).translate(0, 0.29, 0), new RoundedBoxGeometry(0.62, 0.07, 0.3, n, 0.02).translate(0, 0.36, 0), ...[-0.24, 0.24].flatMap((x) => [-0.09, 0.09].map((z) => cyl(0.028, 0.2).translate(x, 0.47, z)))])], [dark, join([-0.24, 0.24].flatMap((x) => [-0.09, 0.09].map((z) => cyl(0.075, 0.08, 0.04).translate(x, 0.62, z))))]],
  } as Record<string, [any, THREE.BufferGeometry][]>
  const piece = (name: string) => { const g = new THREE.Group(); for (const [m, geo] of parts[name]) g.add(shadowed(new THREE.Mesh(geo, m))); return g }
  const arms = Array.from({ length: ARMS }, (_, k) => {
    const root = new THREE.Group(), turn = piece('turret'), upper = piece('upper'), fore = piece('fore'), tool = piece('tool')
    root.position.set(FIRST + k * GAP, 0, 0)
    upper.position.y = SHOULDER; fore.position.y = L1; tool.position.y = L2
    root.add(piece('foot'), turn); turn.add(upper); upper.add(fore); fore.add(tool)
    scene.add(root)
    return { turn, upper, fore, tool, x: root.position.x }
  })
  const reach = (a: (typeof arms)[number], x: number, y: number, z: number) => {
    const dx = x - a.x, r = Math.max(0.35, Math.hypot(dx, z)), h = y + TOOL - SHOULDER, d = Math.min(L1 + L2 - 0.02, Math.hypot(r, h))
    const up = Math.atan2(h, r) + Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))))
    const out = Math.atan2(h - L1 * Math.sin(up), r - L1 * Math.cos(up))
    a.turn.rotation.y = Math.atan2(-z, dx)
    a.upper.rotation.z = up - Math.PI / 2; a.fore.rotation.z = out - up; a.tool.rotation.z = -Math.PI / 2 - out
  }

  // Bantlar.
  const frame: THREE.BufferGeometry[] = [], rubberM = solid(t, { color: '#15191c', roughness: 0.62 }), LEN = 74
  const along = positionWorld.x.sub(time.mul(SPEED))
  rubberM.colorNode = mix(color('#14181b'), color('#23292d'), smoothstep(0.42, 0.5, abs(fract(along.mul(3.2)).sub(0.5)))).mul(noise(vec3(along.mul(2), 0, positionWorld.z.mul(5))).mul(0.5).add(0.75))
  const legs: THREE.BufferGeometry[] = []
  for (const z of [-SIDE, SIDE]) {
    scene.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(LEN, 0.06, 0.98).translate(4, BELT - 0.03, z), rubberM)))
    for (const s of [-1, 1]) {
      frame.push(new RoundedBoxGeometry(LEN, 0.24, 0.07, 1, 0.02).translate(4, BELT - 0.05, z + s * 0.54), new THREE.BoxGeometry(LEN, 0.03, 0.03).translate(4, BELT + 0.2, z + s * 0.56))
      for (let x = -32; x < 41; x += 2.1) { legs.push(new THREE.BoxGeometry(0.09, BELT - 0.1, 0.09).translate(x, (BELT - 0.1) / 2, z + s * 0.48), new THREE.BoxGeometry(0.03, 0.2, 0.03).translate(x, BELT + 0.13, z + s * 0.56)) }
    }
    for (let x = -32; x < 41; x += 2.1) legs.push(new THREE.BoxGeometry(0.06, 0.06, 0.96).translate(x, 0.34, z))
  }
  const strip = new THREE.MeshBasicNodeMaterial()
  // Bandın kenarında işle birlikte ilerleyen ışık.
  strip.colorNode = color(cool).mul(smoothstep(0.55, 1, fract(positionWorld.x.sub(time.mul(SPEED * 3)).mul(0.12))).pow(3).mul(2.4).add(0.22))
  const strips = [-SIDE, SIDE].flatMap((z) => [-1, 1].map((s) => new THREE.BoxGeometry(LEN, 0.025, 0.012).translate(4, BELT + 0.02, z + s * 0.582)))
  scene.add(shadowed(new THREE.Mesh(join(frame), steel)), shadowed(new THREE.Mesh(join(legs), dark)), new THREE.Mesh(join(strips), strip))

  // Tarama kapıları: iş geçerken ışık perdesi parlar.
  const gate = (x: number, z: number, shade: string) => {
    const body = shadowed(new THREE.Mesh(join([-0.82, 0.82].map((s) => new RoundedBoxGeometry(0.46, 2.35, 0.2, n, 0.05).translate(x, 1.18, z + s)).concat(new RoundedBoxGeometry(0.62, 0.36, 1.9, n, 0.08).translate(x, 2.4, z))), white))
    const edge = new THREE.MeshBasicNodeMaterial(); edge.colorNode = color(shade).mul(2.2)
    const rim = new THREE.Mesh(join([-0.715, 0.715].map((s) => new THREE.BoxGeometry(0.03, 1.1, 0.012).translate(x, 1.62, z + s)).concat(new THREE.BoxGeometry(0.03, 0.012, 1.4).translate(x, 2.215, z))), edge)
    const sheet = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })
    const gone = fract(time.mul(SPEED / STEP).sub(x / STEP)), near = smoothstep(0.2, 0.5, abs(gone.sub(0.5)))
    const rows = smoothstep(0.75, 1, sin(positionWorld.y.mul(70).add(time.mul(9))).mul(0.5).add(0.5))
    sheet.colorNode = color(shade).mul(near.mul(0.5).add(0.05)).mul(rows.mul(0.7).add(0.35)).mul(smoothstep(BELT, BELT + 0.2, positionWorld.y))
    scene.add(body, rim, new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.18).rotateY(Math.PI / 2).translate(x, 1.62, z), sheet))
  }
  gate(FIRST - 2.4, -SIDE, accent); gate(FIRST + GAP * ARMS + 1.2, SIDE, cool)

  // İşler: seramik kutular; bekleyen turuncu, tamamlanan camgöbeği yanar.
  const total = Math.ceil(LEN / STEP) + ARMS, box = new RoundedBoxGeometry(SIZE, SIZE * 0.74, SIZE, low ? 1 : 3, 0.06)
  const done = new THREE.InstancedBufferAttribute(new Float32Array(total), 1).setUsage(THREE.DynamicDrawUsage)
  box.setAttribute('done', done)
  const boxM = paint('#d9dcd8', 0.4)
  const state = attribute('done', 'float') as any, wall = abs(normalGeometry.y).lessThan(0.5)
  const seam = smoothstep(0.022, 0.012, abs(positionGeometry.y.sub(0.1))), top = smoothstep(0.035, 0.028, abs(positionGeometry.xz.abs().x.max(positionGeometry.xz.abs().y).sub(0.2)))
  const hint = mix(color(accent).mul(2.6), color('#58e6d8').mul(1.9), state)
  boxM.emissiveNode = hint.mul(wall.select(seam, top.mul(0.8)))
  const jobs = instances(box, boxM, Array.from({ length: total }, () => new THREE.Matrix4()))
  scene.add(jobs)

  // Depo rafları ve koliler: iki yanda derinliğe uzanır.
  const rnd = random(9), cartons: THREE.Matrix4[] = [], posts: THREE.BufferGeometry[] = [], q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0)
  for (const [z, sign] of [[-8.4, 1], [-13.2, 1], [12.5, -1]] as const) {
    for (let x = -34; x <= 44; x += 3.2) {
      for (const s of [-0.65, 0.65]) posts.push(new THREE.BoxGeometry(0.11, 7.4, 0.11).translate(x, 3.7, z + s))
      for (const y of [0.35, 2.05, 3.75, 5.45]) {
        posts.push(new THREE.BoxGeometry(3.2, 0.12, 0.08).translate(x + 1.6, y, z - 0.65), new THREE.BoxGeometry(3.2, 0.12, 0.08).translate(x + 1.6, y, z + 0.65), new THREE.BoxGeometry(3.1, 0.03, 1.3).translate(x + 1.6, y + 0.06, z))
        for (let i = 0, c = x + 0.25; i < 4 && c < x + 2.9; i++) {
          const w = 0.55 + rnd() * 0.5, h = 0.45 + rnd() * 0.75
          if (rnd() > 0.13) cartons.push(new THREE.Matrix4().compose(new THREE.Vector3(c + w / 2, y + 0.08 + h / 2, z + sign * 0.1), q.setFromAxisAngle(Y, (rnd() - 0.5) * 0.09), new THREE.Vector3(w * 0.94, h, 0.95)))
          c += w
        }
      }
    }
  }
  const card = solid(t, { roughness: 0.86 }), kind = hash(instanceIndex.add(40)), face: any = positionGeometry
  const tape = step(abs(face.x), 0.045), label = step(abs(face.x.sub(0.2)), 0.16).mul(step(abs(face.y.add(0.12)), 0.13))
  card.colorNode = mix(mix(mix(color('#8a6440'), color('#b98d5f'), kind), color('#d8d4c8'), step(0.84, kind)), color('#ece9e0'), label.mul(0.85)).mul(float(1).sub(tape.mul(0.25))).mul(noise(positionWorld.mul(2.2)).mul(0.35).add(0.82))
  scene.add(instances(new THREE.BoxGeometry(1, 1, 1), card, cartons), shadowed(new THREE.Mesh(join(posts), solid(t, { color: '#28465e', roughness: 0.45, metalness: 0.45 }))))

  // Tavan: makaslar ve ışık hatları.
  const roof: THREE.BufferGeometry[] = [], tubes: THREE.Matrix4[] = []
  for (let x = -34; x <= 46; x += 5) {
    roof.push(new THREE.BoxGeometry(0.16, 0.16, 34).translate(x, 9.2, 0), new THREE.BoxGeometry(0.16, 0.16, 34).translate(x, 10.3, 0))
    for (let z = -16; z < 16; z += 2) roof.push(put(new THREE.BoxGeometry(0.08, 0.08, 2.25), x, 9.75, z + 1, (Math.round(z / 2) % 2 ? 1 : -1) * 0.5))
    for (const z of [-5.2, 0, 5.2]) tubes.push(new THREE.Matrix4().makeTranslation(x + 2.5, 8.6, z))
  }
  const tubeM = new THREE.MeshBasicNodeMaterial(); tubeM.colorNode = color('#fff1de').mul(3.2)
  const bulbs = instances(new RoundedBoxGeometry(3.4, 0.07, 0.24, 1, 0.03), tubeM, tubes); bulbs.castShadow = false
  const beams = new THREE.Mesh(join(roof), dark)
  // Lambaların altında havada asılı kalan ışık.
  const coneM = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })
  const fall = positionGeometry.y.div(7).add(0.5)
  coneM.colorNode = color('#ffdcb4').mul(fall.pow(2.2)).mul(exp(abs(positionGeometry.x).mul(-0.9).div(fall.oneMinus().add(0.35)))).mul(noise(positionWorld.mul(0.7).add(vec3(time.mul(0.12), time.mul(-0.05), 0))).mul(0.8).add(0.5)).mul(0.028)
  if (!low) { const cones = instances(new THREE.PlaneGeometry(3.6, 7).translate(0, 0, 0), coneM, tubes.flatMap((m) => [-0.5, 0, 0.5].map((o) => m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -3.5, o))))); cones.castShadow = cones.receiveShadow = false; cones.renderOrder = 4; scene.add(cones) }
  scene.add(bulbs, beams)

  // Zemin: cilalı beton, hattı ve ışıkları yansıtır.
  const fm = solid(t, { roughness: 0.42, metalness: 0 }), r = reflection(t, { scale: 0.5, rough: 0.004, speed: 0 }), at = positionWorld
  const worn = noise(vec3(at.x.mul(0.55), 0, at.z.mul(0.55))).mul(0.6).add(noise(vec3(at.x.mul(3.1), 3, at.z.mul(3.1))).mul(0.4))
  const joint = step(0.006, fract(at.x.div(4.2))).mul(step(0.006, fract(at.z.div(4.2))))
  const lane = step(abs(abs(at.z).sub(4.15)), 0.06), hazard = step(abs(abs(at.z).sub(3.3)), 0.11).mul(step(0.5, fract(at.x.add(at.z).mul(1.6)))).mul(step(abs(at.x.sub(0)), 14))
  fm.colorNode = mix(mix(color('#3a4147'), color('#525a60'), worn).mul(joint.mul(0.4).add(0.6)), mix(color('#e8b13a'), color('#ece9e0'), lane), lane.max(hazard).mul(0.82))
  fm.emissiveNode = r.image.mul(r.fresnel.mul(0.7).add(0.13)).mul(worn.mul(0.7).add(0.5)).mul(low ? 0.4 : 1)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 60).rotateX(-Math.PI / 2), fm)
  ground.receiveShadow = true
  if (r.target) ground.add(r.target)
  scene.add(ground, dome(t, { space: true, disc: 0 }), flakes(Math.round(9000 * t.grains), { box: [30, 12, 24], drift: [0.1, -0.03, 0.05], size: 0.028, tint: color('#ffe2c2').mul(0.4), sway: 0.3 }))
  scene.fogNode = haze()
  const light = lights(scene, mood, t.level === 'low' ? 0 : t.shadow, 15, [-1, 0, 0], true)

  const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), spin = new THREE.Quaternion(), REST = BELT + SIZE * 0.37
  /** k. kolun, işi aldığı ana göre geçen süredeki tutma noktası. */
  const grip = (x0: number, s: number) => {
    const top = REST + SIZE * 0.37
    if (s < CARRY) {
      const k = smooth(s / CARRY), a = Math.PI * k
      return pos.set(x0 + Math.sin(a) * 1.25, top + Math.sin(a) * 1.02, -Math.cos(a) * SIDE)
    }
    // Boş dönüş: öbür yandan yükselerek geri gelir ve sıradaki işi bekler.
    const k = smooth((s - CARRY - 0.25) / (PERIOD - CARRY - 1.1)), a = Math.PI * (1 - k), hover = Math.sin(Math.PI * Math.min(1, k * 1.02)) * 0.75
    const near = smooth((PERIOD - s) / 0.85), wait = s > CARRY + 0.25 ? near : smooth((s - CARRY) / 0.25)
    return pos.set(x0 + Math.sin(a) * 0.95, top + Math.max(hover, 0.34 * wait), -Math.cos(a) * SIDE)
  }
  const update = (now: number) => {
    const s = now * SPEED, start = Math.floor((s - 41) / STEP)
    arms.forEach((a, k) => {
      // k. kol, sıra numarası k'ye denk gelen işleri alır.
      const phase = (((s - a.x - k * STEP) / SPEED) % PERIOD + PERIOD) % PERIOD
      const g = grip(a.x, phase)
      reach(a, g.x, g.y, g.z)
    })
    for (let i = 0; i < total; i++) {
      const j = start + i, k = ((j % ARMS) + ARMS) % ARMS, x0 = arms[k].x, x = s - j * STEP, late = (x - x0) / SPEED
      let ok = 1
      spin.identity()
      if (late < 0) { pos.set(x, REST, -SIDE); ok = 0 }
      else if (late < CARRY) { grip(x0, late); pos.y -= SIZE * 0.37; ok = smooth(late / CARRY * 1.6 - 0.3); spin.setFromAxisAngle(Y, -Math.PI * smooth(late / CARRY)) }
      else pos.set(x0 + (late - CARRY) * SPEED, REST, SIDE)
      jobs.setMatrixAt(i, m4.compose(pos, spin, one)); done.setX(i, ok)
    }
    jobs.instanceMatrix.needsUpdate = true; done.needsUpdate = true
  }
  update(0)
  return { scene, mood, light, update }
}
