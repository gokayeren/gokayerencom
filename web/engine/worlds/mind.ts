// Sinir ağı: karanlık bir gölün üstünde asılı duran, sinyallerle yanan düğümler.
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, cross, exp, fract, hash, instanceIndex, mix, positionGeometry, positionWorld, pow, sin, smoothstep, step, time, vec3 } from 'three/tsl'
import { accent, cool, flakes, instances, random, ray, reflection, solid, stream, type Stop, type Tier, type World } from '../common.ts'
import { dome, haze, lights, type Mood } from '../sky.ts'

export const mindStop: Stop = {
  from: { eye: [30, 9, 74], look: [0, 16, 0] }, rest: { eye: [9, 11, 45], look: [0, 14.5, 0] }, to: { eye: [-4, 15, 8], look: [-10, 16, -20] },
  veil: '#0c2233', back: 0.3,
}
const mood: Mood = {
  zenith: '#02060e', horizon: '#0d2b42', glow: '#1d5a78', light: '#8fc4ff', power: 1.6, fill: '#2f6a9a', ground: '#04080c', ambient: 0.7,
  fog: 0.0085, thin: 0.03, sun: [24, 200], bloom: 0.85, night: 1,
}

export function mind(t: Tier): World {
  const scene = new THREE.Scene(), rnd = random(41)
  const count = t.level === 'low' ? 260 : t.rich ? 620 : 420
  // Düğümler altın açıyla dizilen iç içe kabuklarda durur; her biri en yakın komşularına bağlanır.
  const nodes = Array.from({ length: count }, (_, i) => {
    const shell = [1, 0.74, 0.46][i % 3], y = 1 - ((i + 0.5) / count) * 2, a = i * 2.39996, r = Math.sqrt(1 - y * y)
    const j = 1 + (rnd() - 0.5) * 0.22
    return new THREE.Vector3(Math.cos(a) * r * 19 * shell * j, 15 + y * 11.5 * shell * j, Math.sin(a) * r * 14 * shell * j)
  })
  const edges: [number, number][] = [], seen = new Set<number>()
  nodes.forEach((p, i) => nodes.map((q, j) => [p.distanceToSquared(q), j]).sort((x, y) => x[0] - y[0]).slice(1, t.level === 'low' ? 4 : 5).forEach(([, j]) => {
    const key = Math.min(i, j) * 4096 + Math.max(i, j)
    if (!seen.has(key)) { seen.add(key); edges.push([i, j]) }
  }))
  // Sinyal merkezden dışa yayılır; imlecin yakınındaki düğümler uyanır.
  const signal = (p: any) => {
    const d = p.sub(vec3(0, 15, 0)).length()
    const wave = pow(sin(d.mul(0.42).sub(time.mul(1.5))).mul(0.5).add(0.5), 9)
    const near = exp(cross(p.sub(cameraPosition), ray as any).length().mul(-0.55))
    return { wave, near }
  }
  const nm = solid(t, { color: '#0d1a22', roughness: 0.3 })
  const center = attribute('at', 'vec3') as any
  const s = signal(center), own = hash(instanceIndex.add(77))
  const fire = pow(sin(time.mul(own.mul(2).add(0.8)).add(own.mul(60))).mul(0.5).add(0.5), 14)
  const hot = step(0.86, own)
  nm.emissiveNode = mix(color(cool), color(accent), hot).mul(s.wave.mul(2.2).add(fire.mul(3)).add(s.near.mul(3.5)).add(0.16))
  const ball = new THREE.IcosahedronGeometry(1, t.level === 'low' ? 1 : 2)
  ball.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(nodes.flatMap((p) => p.toArray())), 3))
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion()
  scene.add(instances(ball, nm, nodes.map((p) => { const r = 0.13 + rnd() ** 3 * 0.42; return new THREE.Matrix4().compose(p, q, new THREE.Vector3(r, r, r)) })))

  const em = solid(t, { color: '#0a141b', roughness: 0.5 })
  const e = signal(positionWorld)
  const run = fract(positionGeometry.y.add(0.5).mul(0.9).sub(time.mul(hash(instanceIndex).mul(0.35).add(0.15))).add(hash(instanceIndex.add(5))))
  const pulse = smoothstep(0.9, 1, run).mul(step(0.45, hash(instanceIndex.add(9))))
  em.emissiveNode = color(cool).mul(e.wave.mul(0.7).add(0.07).add(e.near.mul(1.3))).add(mix(color('#dffcff'), color(accent), step(0.8, hash(instanceIndex.add(31)))).mul(pulse).mul(3))
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3()
  const rods = edges.map(([a, b]) => { dir.subVectors(nodes[b], nodes[a]); const l = dir.length(); return m4.clone().compose(nodes[a].clone().add(nodes[b]).multiplyScalar(0.5), q.clone().setFromUnitVectors(up, dir.normalize()), new THREE.Vector3(1, l, 1)) })
  scene.add(instances(new THREE.CylinderGeometry(0.035, 0.035, 1, 4, 1, true), em, rods))

  const wm = new THREE.MeshBasicNodeMaterial()
  const r = reflection(t, { scale: 0.35, rough: 0.05, speed: 0.6 })
  wm.colorNode = r.image.mul(r.fresnel.mul(0.75).add(0.2)).add(color('#02070b'))
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), wm)
  if (r.target) lake.add(r.target)
  scene.add(lake, dome(t, { stars: 0.35, disc: 0 }))
  const from = edges.flatMap(([a]) => nodes[a].toArray()), to = edges.flatMap(([, b]) => nodes[b].toArray())
  scene.add(
    stream(Math.round(60000 * t.grains), from, to, { size: 0.075, tint: color(cool), hot: color(accent).mul(2.4), speed: 1.1, spread: 0.1, gain: t.rich ? 0.38 : 0.8 }),
    flakes(Math.round(26000 * t.grains), { box: [70, 40, 70], drift: [0.25, 0.18, 0.1], size: 0.06, tint: color('#7fc4e8').mul(0.42), sway: 0.9 }),
  )
  scene.fogNode = haze()
  const light = lights(scene, mood, 0, 40, [0, 12, 0])
  return { scene, mood, light }
}
