// Gökyüzü, sis ve ışık. Her sahnenin kendi havası vardır; aynı anda yalnızca biri çizilir.
import * as THREE from 'three/webgpu'
import {
  cameraPosition, float, floor, fog, Fn, fract, hash, Loop, max, mix, normalize, positionLocal, positionWorld, pow, screenCoordinate, sin, smoothstep, step, time, uniform, uv, vec2, vec3, abs,
} from 'three/tsl'
import { noise, type Tier } from './common.ts'

export type Mood = {
  zenith: string; horizon: string; glow: string
  light: string; power: number
  /** Gölgeleri dolduran gökyüzü ışığı */ fill: string; ground: string; ambient: number
  /** Sisin yoğunluğu ve yükseldikçe seyrelme hızı */ fog: number; thin: number
  /** Güneşin yüksekliği ve yönü, derece */ sun: [number, number]
  bloom: number; night: number
}
const zenith = uniform(new THREE.Color()), horizon = uniform(new THREE.Color())
export const glow = uniform(new THREE.Color())
export const sunDir = uniform(new THREE.Vector3(0, 1, 0))
export const night = uniform(0)
export const bloomGain = uniform(0.4)
const density = uniform(0), thin = uniform(0.03)

export const skyColor: (dir: any) => any = Fn(([dir]: any[]) => {
  const up = max(dir.y, 0)
  const toward = max(dir.dot(sunDir), 0)
  const low = float(1).sub(up).pow(5)
  return (mix as any)(horizon, zenith, pow(up, 0.5) as any)
    .add(glow.mul(pow(toward, 5).mul(0.34).mul(low.add(0.25)))).add(glow.mul(pow(toward, 80)).mul(0.6))
})

/** Yükseklikle seyrelen sis; rengi bakış yönündeki gökyüzünden gelir. */
export const haze = () => Fn(() => {
  const line = positionWorld.sub(cameraPosition)
  const mid = max(positionWorld.y.add(cameraPosition.y).mul(0.5), 0)
  const amount = float(1).sub(line.length().mul(density).mul(mid.mul(thin).negate().exp()).negate().exp())
  const dir = normalize(line)
  return fog(skyColor(normalize(vec3(dir.x, max(dir.y, 0.015), dir.z))), amount)
})()

export type Dome = { /** Hava yok: uzay ya da kapalı mekân */ space?: boolean; clouds?: number; stars?: number; disc?: number }
export function dome(t: Tier, o: Dome) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
  m.colorNode = Fn(() => {
    const dir = normalize(positionLocal)
    const toward: any = max(dir.dot(sunDir), 0)
    const c = (o.space ? zenith.add((glow as any).mul(pow(toward, 700)).mul(0.5)) : skyColor(dir)).toVar()
    if (o.stars) {
      const cell: any = dir.mul(190), grid: any = floor(cell)
      const seed = hash(grid.x.add(grid.y.mul(341)).add(grid.z.mul(1723)).add(90000))
      c.addAssign(vec3(0.85, 0.92, 1).mul(step(0.9955, seed).mul(smoothstep(0.34, 0.05, fract(cell).sub(0.5).length())).mul(fract(seed.mul(7919)).mul(1.2).add(0.25)).mul(o.stars)))
    }
    c.addAssign(glow.mul(smoothstep(0.99972, 0.99988, toward)).mul(o.disc ?? 8))
    const grain = fract(hash(floor(screenCoordinate.x).add(floor(screenCoordinate.y).mul(4096))))
    if (o.clouds) {
      const flat: any = dir.xz.div(max(dir.y, 0.04))
      const cover = smoothstep(0.02, 0.2, dir.y)
      const drift = vec2(time.mul(0.012), time.mul(0.004))
      const shape = (p: any) => noise(vec3(p.x, p.y.mul(1.0), p.z)).mul(0.72).add(noise(p.mul(3.1)).mul(0.28))
      if (t.rich) {
        // Hacimli bulut: katmanın içinden geçilir, her adımda güneşe doğru yoğunluk yoklanır.
        const steps = 12, through = float(1).toVar(), light = vec3(0).toVar()
        Loop(steps, ({ i }: any) => {
          const h: any = float(i).add(grain).div(steps)
          const p = vec3(flat.mul(h.mul(0.35).add(1)).mul(0.85).add(drift), h.mul(0.9)).toVar()
          const body = float(1).sub(abs(h.mul(2).sub(1)).pow(2))
          const d = max(shape(p).sub(float(1).sub(float(o.clouds!).mul(body))), 0).mul(5.5).toVar()
          const shade = max(shape(p.add(vec3(sunDir.x, sunDir.z, sunDir.y).mul(0.45))).sub(float(1).sub(float(o.clouds!))), 0).mul(5).negate().exp()
          const lit = mix(horizon.mul(0.5).add(zenith.mul(0.35)), glow.mul(0.85).add(horizon.mul(0.7)), shade.mul(pow(toward, 2).mul(0.75).add(0.35)))
          const a = d.mul(2.6 / steps * 3).negate().exp()
          light.addAssign(lit.mul(through).mul(float(1).sub(a)))
          through.mulAssign(a)
        })
        c.assign(mix(c, c.mul(through).add(light), cover))
      } else {
        const d = smoothstep(float(1).sub(o.clouds), float(1.25).sub(o.clouds), shape(vec3(flat.mul(0.85).add(drift), 0.4)))
        c.assign(mix(c, mix(horizon.mul(0.8), glow.mul(0.6).add(horizon.mul(0.6)), pow(toward, 2).mul(0.7).add(0.2)), d.mul(cover).mul(0.75)))
      }
    }
    return c
  })()
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), m)
  mesh.frustumCulled = false
  // En son çizilir: önü kapalı pikseller hesaplanmaz.
  mesh.renderOrder = 1
  mesh.name = 'dome'
  return mesh
}

/** Kutup ışıkları: gökyüzünde asılı, kıvrılan ince perdeler. Altı keskin ve yeşil, yukarı doğru morarıp söner. */
export function aurora(t: Tier) {
  const group = new THREE.Group(), parts = t.level === 'low' ? 200 : 360
  // Uzaklık, sağa kayma, alt kenar, boy, kıvrım, parlaklık
  for (const [i, [far, shift, base, tall, curl, gain]] of ([[640, -60, 285, 330, 130, 1], [860, 120, 620, 420, 190, 0.6]] as const).entries()) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
    const s: any = uv().x, v: any = uv().y, slow = time.mul(0.05).add(i * 2.1)
    const a = s.mul(9).add(i * 1.7)
    const bend = sin(a.add(slow)).mul(0.6).add(sin(a.mul(2.3).sub(slow.mul(1.4))).mul(0.3)).add(sin(a.mul(5.1).add(slow.mul(2))).mul(0.11))
    m.positionNode = vec3(s.sub(0.5).mul(2100).add(shift).add(sin(a.mul(1.7).add(slow)).mul(curl * 0.7)), v.mul(tall).add(base).add(sin(a.mul(0.55).add(slow)).mul(95)), float(-far).add(bend.mul(curl)).add(s.sub(0.5).pow(2).mul(1300)))
    // Işınlar perde boyunca akar; güçlü olan daha yükseğe uzanır.
    const ray: any = noise(vec3(s.mul(95), time.mul(0.11), i * 3)).mul(0.6).add(noise(vec3(s.mul(290), time.mul(0.2), i * 3 + 1)).mul(0.4))
    const broad: any = smoothstep(0.4, 0.72, noise(vec3(s.mul(9).add(time.mul(0.03)), time.mul(0.04), i * 5 + 2)))
    const reach: any = ray.mul(1.5).add(0.25)
    const fall = smoothstep(0, 0.07, v).mul(v.div(reach).mul(-3.4).exp()).mul(smoothstep(1, 0.7, v))
    const tint = mix(mix(vec3(0.24, 0.95, 0.56), vec3(0.1, 0.72, 0.68), smoothstep(0.1, 0.32, v)), vec3(0.45, 0.2, 0.9), smoothstep(0.22, 0.62, v))
    m.colorNode = (tint as any).mul(fall).mul(ray.mul(1.3).add(0.2)).mul(broad.mul(0.94).add(0.06)).mul(smoothstep(0, 0.12, s)).mul(smoothstep(1, 0.88, s)).mul(gain * 0.8)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, parts, 6), m)
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    group.add(mesh)
  }
  return group
}

const rad = THREE.MathUtils.degToRad
export const toward = (elevation: number, azimuth: number) =>
  new THREE.Vector3(Math.sin(rad(azimuth)) * Math.cos(rad(elevation)), Math.sin(rad(elevation)), -Math.cos(rad(azimuth)) * Math.cos(rad(elevation)))

/** Sahnenin güneşi ve gökyüzü dolgusu. Hareketsiz sahnede gölge bir kez hesaplanır, her karede yeniden çizilmez. */
export function lights(scene: THREE.Scene, mood: Mood, size: number, reach: number, focus: [number, number, number], moving = false) {
  const sun = new THREE.DirectionalLight(mood.light, mood.power), at = new THREE.Vector3(...focus)
  sun.target.position.copy(at)
  sun.position.copy(at).addScaledVector(toward(...mood.sun), reach * 2.4)
  scene.add(sun, sun.target, new THREE.HemisphereLight(mood.fill, mood.ground, mood.ambient))
  if (size) {
    sun.castShadow = true
    sun.shadow.mapSize.set(size, size)
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, bottom: -reach, top: reach, near: 1, far: reach * 5 })
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = reach / size * 3
    sun.shadow.autoUpdate = moving
    sun.shadow.needsUpdate = true
  }
  return sun
}
/** Gösterilen sahnenin havasını ortak değişkenlere yazar. */
export function wear(m: Mood, mist: number) {
  zenith.value.set(m.zenith); horizon.value.set(m.horizon); glow.value.set(m.glow)
  sunDir.value.copy(toward(...m.sun)); night.value = m.night; bloomGain.value = m.bloom
  density.value = m.fog * mist; thin.value = m.thin
}
