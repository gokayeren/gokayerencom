// Açılış ve kapanış: uzaydan dünya. Kara, bulut, şehir ışığı, yükseklik, Ay ve Samanyolu gerçek uydu verisidir;
// hava, gölge ve deniz parlaması ışığın yolundan hesaplanır.
import * as THREE from 'three/webgpu'
import {
  acos, atan, cameraPosition, cross, dot, exp, float, floor, Fn, fract, hash, If, Loop, max, min, mix, normalize, positionLocal, positionWorld, pow,
  select, smoothstep, sqrt, step, texture, time, uniform, uv, vec2, vec3,
} from 'three/tsl'
import { file, noise, type Shot, type Stop, type Tier, type World } from '../common.ts'
import { sunDir, type Mood } from '../sky.ts'

const R = 10
const place = (lat: number, lon: number, r: number): [number, number, number] => {
  const a = THREE.MathUtils.degToRad(lat), o = THREE.MathUtils.degToRad(lon + 180)
  return [-Math.cos(o) * Math.cos(a) * r, Math.sin(a) * r, Math.sin(o) * Math.cos(a) * r]
}
const shot = (lat: number, lon: number, r: number, look: [number, number, number] = [0, 0, 0]): Shot => ({ eye: place(lat, lon, r), look })
/** Açılıştan sonra inilen yer: Fethiye. */
const coast = place(36.62, 29.11, R)
export const earthStops: [Stop, Stop] = [
  { from: shot(20, 14, 30), rest: shot(27, 21, 20.5, [0, 0.7, 0]), to: { eye: place(35.9, 29.1, 10.75), look: coast }, veil: '#e9b98d', back: 0.5 },
  { from: shot(24, 118, 34), rest: shot(14, 104, 19.5, [0, 0.4, 0]), to: shot(14, 104, 19), veil: '#0a141d', back: 0.5 },
]
/** Güneşin tepede olduğu yer. İki sahnede de gün doğuyor: şehir ışıkları solda, aydınlık yüz sağdadır. */
const suns = [place(6, 112, 1), place(2, 186, 1)].map((p) => {
  const s = new THREE.Vector3(...p)
  return [THREE.MathUtils.radToDeg(Math.asin(s.y)), THREE.MathUtils.radToDeg(Math.atan2(s.x, -s.z))] as [number, number]
})
const mood = (i: 0 | 1): Mood => ({
  zenith: '#010204', horizon: '#010204', glow: '#ffd9b0', light: '#fff', power: 1, fill: '#000', ground: '#000', ambient: 0,
  fog: 0, thin: 0, sun: suns[i], bloom: i ? 0.55 : 0.32, night: 1,
})

// Hava katmanı gerçekte ölçeğe göre çok incedir; ekranda okunması için yaklaşık iki buçuk kat kalın tutulur.
const HR = 0.034, HM = 0.016, TOP = R + 0.27
const betaR = vec3(1.55, 3.6, 8.6), betaM = float(1.7)
/** Küresel havada bir noktadan güneşe giden yolun yoğunluğu (Schüler yaklaşımı). */
const chapman: (H: number, h: any, mu: any) => any = (H, h, mu) => {
  const X = R / H, k = h.div(H), c = sqrt(k.add(X)), x0 = sqrt(max(float(1).sub(mu.mul(mu)), 0.0001)).mul(k.add(X))
  const day = c.div(c.mul(mu).add(1)).mul(exp(k.negate()))
  const set = sqrt(x0).mul(2).mul(exp(min(float(X).sub(x0), 40))).sub(c.div(float(1).sub(c.mul(mu))).mul(exp(k.negate())))
  return select(mu.greaterThan(0), day, max(set, 0)).mul(H)
}
const through = (dr: any, dm: any): any => exp(betaR.mul(dr).add(betaM.mul(dm).mul(1.1)).negate())
/** Güneş ışığının yeryüzüne varan rengi; alacakaranlıkta kendiliğinden kızarır. */
const sunlight = (h: any, mu: any): any => through(chapman(HR, h, mu), chapman(HM, h, mu))

/** Bakış ışını boyunca havanın saçtığı ışık. from–to: ışının hava içindeki parçası. */
const scatter = (steps: number, eye: any, dir: any, from: any, to: any): any => {
  const len = to.sub(from).div(steps), glow = vec3(0).toVar(), mist = vec3(0).toVar(), dr = float(0).toVar(), dm = float(0).toVar()
  Loop(steps, ({ i }: any) => {
    const p = eye.add(dir.mul(from.add(len.mul(float(i).add(0.5))))), r = p.length(), h = max(r.sub(R), 0)
    const a = exp(h.div(-HR)).mul(len), b = exp(h.div(-HM)).mul(len), mu = dot(p.div(r), sunDir)
    const t = through(chapman(HR, h, mu).add(dr).add(a.mul(0.5)), chapman(HM, h, mu).add(dm).add(b.mul(0.5)))
    glow.addAssign(t.mul(a)); mist.addAssign(t.mul(b)); dr.addAssign(a); dm.addAssign(b)
  })
  const c: any = dot(dir, sunDir), g = 0.8
  const rayleigh = c.mul(c).add(1).mul(0.0597)
  const mie = float((1 - g * g) * 0.0796).div(pow(max(float(1 + g * g).sub(c.mul(2 * g)), 0.001), 1.5))
  return { light: glow.mul(betaR).mul(rayleigh).add(mist.mul(betaM).mul(min(mie, 6))).mul(11), pass: through(dr, dm) }
}

/** Açılış ve kapanış aynı haritaları paylaşır. */
const shelf = new Map<string, Promise<THREE.Texture>>()
const load = (name: string, tag: string, o: Parameters<typeof fetchMap>[2]) => {
  const key = name + tag
  if (!shelf.has(key)) { const job = fetchMap(name, tag, o); shelf.set(key, job); job.catch(() => shelf.delete(key)) }
  return shelf.get(key)!
}
const fetchMap = async (name: string, tag: string, o: { color?: boolean; one?: boolean; sharp: number }) => {
  // Görüntü ayrı bir iş parçacığında çözülür; 8K harita sayfayı kilitlemez.
  const image = await new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(file(`/world/${name}${tag}.webp`))
  const t = new THREE.Texture(image as any)
  t.flipY = false
  t.wrapS = THREE.RepeatWrapping
  t.anisotropy = o.sharp
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  if (o.color) t.colorSpace = THREE.SRGBColorSpace
  if (o.one) t.format = THREE.RedFormat
  t.needsUpdate = true
  return t
}

/** Duraktaki bakışın eksenleri. */
const gaze = (part: 0 | 1) => {
  const eye = new THREE.Vector3(...earthStops[part].rest.eye), aim = new THREE.Vector3(...earthStops[part].rest.look).sub(eye).normalize()
  const right = new THREE.Vector3().crossVectors(aim, new THREE.Vector3(0, 1, 0)).normalize()
  return { eye, aim, right, rise: new THREE.Vector3().crossVectors(right, aim) }
}
const frameOf = (a: THREE.Vector3, b: THREE.Vector3) => {
  const x = a.clone().normalize(), z = new THREE.Vector3().crossVectors(x, b).normalize()
  return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)
}
/** Samanyolu'nun çevrilişi: gökadanın merkezi ve kolu, yazının arkasındaki boş gökyüzünden geçer. */
const tilt = (part: 0 | 1) => {
  const { aim, right, rise } = gaze(part)
  const seen = frameOf(aim.clone().addScaledVector(right, -0.62).addScaledVector(rise, 0.02), aim.clone().addScaledVector(right, -0.3).addScaledVector(rise, 1))
  return frameOf(new THREE.Vector3(-0.105, -0.536, 0.838), new THREE.Vector3(0.436, 0.729, 0.528)).multiply(seen.transpose())
}
/** Samanyolu ve tek tek yıldızlar. */
function space(low: boolean, part: 0 | 1, band: THREE.Texture) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
  const turn = uniform(new THREE.Matrix3().setFromMatrix4(tilt(part)))
  m.colorNode = Fn(() => {
    const dir = normalize(positionLocal), q: any = turn.mul(dir)
    const at = vec2(atan(q.z, q.x).div(Math.PI * 2).add(0.5), float(1).sub(acos(q.y.clamp(-1, 1)).div(Math.PI)))
    // Dikişte ayrıntı seviyesi sıçramasın diye en keskin katman okunur.
    const s = (texture(band, at) as any).level(0).rgb
    const c = pow(max(s.mul(s).sub(0.006), 0), vec3(1.45)).mul(vec3(0.8, 0.88, 1.12)).mul(1.5).toVar()
    // Parlaklığı ve sıcaklığı değişen yıldızlar; az sayıda parlak, çok sayıda sönük.
    for (const [cells, share, size, gain] of low ? [[64, 0.988, 0.14, 5]] : [[170, 0.991, 0.2, 1.1], [64, 0.992, 0.13, 5]]) {
      const cell: any = dir.mul(cells), id: any = floor(cell), seed = hash(id.x.add(id.y.mul(341)).add(id.z.mul(1723)).add(90000 + cells))
      const off = vec3(hash(id.x.add(id.y.mul(77)).add(cells)), hash(id.y.add(id.z.mul(91)).add(cells * 3)), hash(id.z.add(id.x.mul(53)).add(cells * 7))).mul(0.5).add(0.25)
      const d: any = fract(cell).sub(off).length(), k = fract(seed.mul(7919))
      const tone = mix(vec3(1, 0.76, 0.55), vec3(0.66, 0.8, 1), fract(seed.mul(1543)))
      const twinkle: any = low ? float(1) : noise(id.mul(0.7).add(time.mul(0.6))).mul(0.4).add(0.8)
      c.addAssign(mix(vec3(1), tone, 0.75).mul(step(share, seed)).mul(exp(d.div(size).pow(2).mul(-6))).mul(k.pow(3).mul(2.2).add(0.18)).mul(gain).mul(twinkle))
    }
    // Güneş: yanan disk ve merceğe vuran ince ışınlar.
    const near = max(dot(dir, sunDir), 0), side = normalize(cross(sunDir, vec3(0, 1, 0))), up = cross(side, sunDir)
    const a = atan(dot(dir, up), dot(dir, side)), rays: any = low ? float(1) : pow(noise(vec3(a.cos().mul(5), a.sin().mul(5), 2)), 3).mul(1.6).add(0.4)
    c.addAssign(vec3(1, 0.9, 0.76).mul(smoothstep(0.99985, 0.99993, near).mul(60).add(pow(near, 2600).mul(5)).add(pow(near, 260).mul(0.7).mul(rays)).add(pow(near, 26).mul(0.05))))
    return c
  })()
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), m)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.name = 'dome'
  return mesh
}

export async function earth(t: Tier, part: 0 | 1): Promise<World> {
  const scene = new THREE.Scene(), low = t.level === 'low', sharp = low ? 2 : 16
  const mid = low ? '-2k' : '-4k', big = t.level === 'high' ? '-8k' : mid
  const [day, lamps, cloudMap, relief, band, moonMap] = await Promise.all([
    load('day', big, { color: true, sharp }), load('night', big, { one: true, sharp }), load('cloud', mid, { one: true, sharp }),
    load('height', mid, { one: true, sharp }), load('stars', mid, { sharp: 1 }), load('moon', '', { color: true, sharp: 4 }),
  ])
  scene.add(space(low, part, band))

  const m = new THREE.MeshBasicNodeMaterial({ fog: false })
  m.colorNode = Fn(() => {
    const n = normalize(positionWorld), ray = normalize(positionWorld.sub(cameraPosition)), view = ray.negate(), at = uv()
    const east = normalize(vec3(n.z, 0, n.x.negate())), north = cross(n, east), wide = max(sqrt(float(1).sub(n.y.mul(n.y))), 0.05)
    /** Yüzey üstünde küçük bir kaymanın harita karşılığı. */
    const move = (v: any): any => vec2(dot(v, east).div(wide.mul(2 * Math.PI)), dot(v, north).div(Math.PI))
    const mu = dot(n, sunDir)
    const sunward = normalize(sunDir.sub(n.mul(mu)))
    // Güneş alçaldıkça gölge uzar.
    const reach = float(0.0011).div(max(mu, 0.12))
    const drift = vec2(time.mul(0.000025), 0)

    const map = texture(day, at).rgb
    // Dağlar: komşu yükseklik farkından eğim.
    const d = 1 / (low ? 2048 : 4096), h = (x: number, y: number) => texture(relief, at.add(vec2(x * d, y * d * 2))).r.pow(2)
    const slope = vec2(h(1, 0).sub(h(-1, 0)).div(wide), h(0, 0.5).sub(h(0, -0.5)))
    const bumpy = normalize(n.sub(east.mul(slope.x).add(north.mul(slope.y)).mul(low ? 2.6 : 4.4)))
    const high = texture(relief, at).r
    const water = smoothstep(0.03, 0.1, map.b.sub(map.r)).mul(smoothstep(0.03, 0.005, high))

    // Bulut yüzeyin biraz üstündedir: bakış açısıyla kayar, güneşin tersine gölge düşürür.
    const lift = 0.0028
    const above = at.add(drift).add(move(view.sub(n.mul(dot(view, n))).div(max(dot(view, n), 0.25)).mul(lift)))
    const wisps: any = low ? float(0) : noise(positionLocal.mul(21)).mul(0.6).add(noise(positionLocal.mul(63)).mul(0.4)).sub(0.5)
    const raw = texture(cloudMap, above).r
    const body = (v: any): any => smoothstep(0.03, 0.92, v).pow(1.15)
    const cloud = body(raw.add(wisps.mul(raw.mul(float(1).sub(raw))).mul(1.5)))
    const shade = body(texture(cloudMap, at.add(drift).add(move(sunward.mul(reach.mul(2.4))))).r)
    // Bulutun güneşe dönük yanı parlar, arkası kararır: örtü hacim kazanır.
    const front = texture(cloudMap, above.add(move(sunward.mul(reach.mul(1.3))))).r, back = texture(cloudMap, above.sub(move(sunward.mul(reach.mul(1.3))))).r
    const volume: any = low ? float(1) : back.sub(front).mul(0.55).add(1).clamp(0.45, 1.5)

    const light = sunlight(float(0), mu).mul(smoothstep(-0.03, 0.05, mu)), lightHigh: any = low ? light : sunlight(float(0.03), mu.add(0.018)).mul(smoothstep(-0.07, 0.04, mu))
    const lit = max(dot(bumpy, sunDir), 0).mul(0.92).add(max(mu, 0).mul(0.08))
    const grey = dot(map, vec3(0.3, 0.55, 0.15))
    const land = max(mix(vec3(grey), map, 1.28), 0).mul(vec3(1.18, 1.08, 0.96)).mul(1.12)
    const sea = map.mul(vec3(0.3, 0.62, 1.02)).add(vec3(0.0015, 0.007, 0.018))
    const half = normalize(sunDir.add(view)), swell: any = low ? float(0) : noise(positionLocal.mul(38)).sub(0.5).mul(0.05)
    const mirror = max(dot(normalize(n.add(swell)), half), 0)
    const glint = pow(mirror, 420).mul(2.4).add(pow(mirror, 46).mul(0.34)).mul(float(0.25).add(pow(float(1).sub(max(dot(view, half), 0)), 5).mul(3)).add(0.35))
    const ground = mix(land.mul(lit), sea.mul(max(mu, 0)).add(glint.mul(smoothstep(0, 0.08, mu))), water)
    const c = ground.mul(light).mul(float(1).sub(shade.mul(0.62))).mul(2.5).toVar()
    c.addAssign(map.mul(vec3(0.18, 0.3, 0.55)).mul(smoothstep(-0.16, 0.3, mu)).mul(0.22))

    // Şehirler: keskin çekirdek ve havada dağılan sıcak hâle.
    const dark = smoothstep(0.04, -0.12, mu), core = texture(lamps, at).r, halo = (texture(lamps, at) as any).bias(3.2).r
    const lampLight = mix(vec3(1, 0.5, 0.17), vec3(1, 0.83, 0.58), core).mul(pow(core, 1.2).mul(4.4)).add(vec3(1, 0.42, 0.12).mul(halo).mul(0.55))
    c.addAssign(lampLight.mul(dark).mul(float(1).sub(cloud.mul(0.86))))
    c.addAssign(map.mul(vec3(0.02, 0.032, 0.06)).mul(dark))

    const top = lightHigh.mul(max(mu.add(0.05), 0).mul(0.93).add(0.05)).mul(volume).mul(1.75).add(vec3(0.05, 0.075, 0.12).mul(smoothstep(-0.18, 0.2, mu))).add(vec3(0.0035, 0.005, 0.009)).add(vec3(1, 0.45, 0.15).mul(halo).mul(dark).mul(0.16))
    c.assign(mix(c, top, cloud.mul(0.96)))

    // Gözle yüzey arasındaki hava.
    const b = dot(cameraPosition, ray), q = b.mul(b).sub(dot(cameraPosition, cameraPosition).sub(TOP * TOP))
    const air = scatter(low ? 3 : 8, cameraPosition, ray, max(b.negate().sub(sqrt(max(q, 0))), 0), positionWorld.sub(cameraPosition).length())
    return c.mul(air.pass).add(air.light)
  })()
  const globe = new THREE.Mesh(new THREE.SphereGeometry(R, low ? 128 : 256, low ? 80 : 160), m)

  // Ufkun üstündeki hava: ışın yeryüzüne değmeden geçer.
  const shell = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  shell.colorNode = Fn(() => {
    const dir = normalize(positionWorld.sub(cameraPosition)), b = dot(cameraPosition, dir), q = b.mul(b).sub(dot(cameraPosition, cameraPosition).sub(TOP * TOP)), out = vec3(0).toVar()
    If(q.greaterThan(0), () => {
      const k = sqrt(q), air = scatter(low ? 6 : 14, cameraPosition, dir, max(b.negate().sub(k), 0), b.negate().add(k))
      const height = max(cameraPosition.add(dir.mul(max(b.negate(), 0))).length().sub(R), 0)
      // Gece ufkunda havanın kendi ışıltısı: ince yeşil çizgi.
      const airglow = exp(height.sub(0.095).div(0.03).pow(2).negate()).mul(vec3(0.12, 0.3, 0.2)).mul(0.05)
      out.assign(air.light.add(airglow).mul(smoothstep(0, 0.6, k)))
    })
    return out
  })()
  const air = new THREE.Mesh(new THREE.SphereGeometry(TOP * 1.004, 128, 80), shell)
  air.renderOrder = 3
  scene.add(globe, air)

  // Ay: gerçek yüzey haritası, aynı güneşle aydınlanır.
  const lunar = new THREE.MeshBasicNodeMaterial({ fog: false })
  lunar.colorNode = Fn(() => {
    const n = normalize(positionLocal), mu = dot(n, sunDir), s = texture(moonMap, uv()).rgb
    return s.mul(s.r.add(0.45)).mul(smoothstep(-0.02, 0.35, mu)).mul(2.1).add(s.mul(vec3(0.006, 0.009, 0.014)))
  })()
  const moon = new THREE.Mesh(new THREE.SphereGeometry(part ? 3.4 : 4.6, 64, 48), lunar)
  const { eye, aim, right, rise } = gaze(part)
  moon.position.copy(eye).addScaledVector(aim, 220).addScaledVector(right, part ? -120 : -112).addScaledVector(rise, part ? 62 : 58)
  scene.add(moon)

  moon.rotation.y = 1.2
  return { scene, mood: mood(part), light: null, dispose: () => { for (const x of [day, lamps, cloudMap, relief, band, moonMap]) x.dispose() } }
}
