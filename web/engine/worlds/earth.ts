// Açılış ve kapanış: uzaydan dünya. Kara, bulut, şehir ışığı, yükseklik, Ay ve Samanyolu gerçek uydu verisidir.
// Yüzeyin ışığı ve gölgesi önceden işlenir (scripts/world.mjs); hava, gökyüzü ve Ay her karede hesaplanır.
import * as THREE from 'three/webgpu'
import {
  atan, cameraPosition, cross, dot, exp, float, floor, Fn, fract, hash, Loop, max, min, mix, normalize, positionLocal, positionWorld, pow,
  select, smoothstep, sqrt, step, texture, time, uv, varying, vec2, vec3,
} from 'three/tsl'
import { file, noise, sizeFor, type Shot, type Stop, type Tier, type World } from '../common.ts'
import { sunDir, type Mood } from '../sky.ts'
import { axes, EXTENT, GAIN, place, R, views, type V3 } from './globe.ts'

const shot = (lat: number, lon: number, r: number, look: V3 = [0, 0, 0]): Shot => ({ eye: place(lat, lon, r), look })
/** Açılıştan sonra inilen yer: Fethiye. */
const coast = place(36.62, 29.11, R)
export const earthStops: [Stop, Stop] = [
  { from: shot(20, 14, 30), rest: { eye: views[0].eye, look: [0, 0.7, 0] }, to: { eye: place(35.9, 29.1, 10.75), look: coast }, veil: '#e9b98d', back: 0.5 },
  { from: shot(24, 118, 34), rest: { eye: views[1].eye, look: [0, 0.4, 0] }, to: shot(14, 104, 19), veil: '#0a141d', back: 0.5 },
]
/** İki sahnede de gün doğuyor: şehir ışıkları solda, aydınlık yüz sağdadır. */
const suns = views.map(({ sun }) => {
  const s = new THREE.Vector3(...sun)
  return [THREE.MathUtils.radToDeg(Math.asin(s.y)), THREE.MathUtils.radToDeg(Math.atan2(s.x, -s.z))] as [number, number]
})
const mood = (i: 0 | 1): Mood => ({
  zenith: '#010204', horizon: '#010204', glow: '#ffd9b0', light: '#fff', power: 1, fill: '#000', ground: '#000', ambient: 0,
  fog: 0, thin: 0, sun: suns[i], bloom: 0.3, night: 1,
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

/** Açılış ve kapanış gökyüzünü paylaşır. */
const shelf = new Map<string, Promise<THREE.Texture>>()
const load = (name: string, tag: string, o: Parameters<typeof fetchMap>[2]) => {
  const key = name + tag
  if (!shelf.has(key)) { const job = fetchMap(name, tag, o); shelf.set(key, job); job.catch(() => shelf.delete(key)) }
  return shelf.get(key)!
}
const fetchMap = async (name: string, tag: string, o: { color?: boolean; one?: boolean; sharp: number }) => {
  // Görüntü ayrı bir iş parçacığında çözülür; büyük harita sayfayı kilitlemez.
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
/** Gökyüzü: işlenmiş Samanyolu ve yıldızlar, üstünde parıldayan birkaç parlak yıldız ve güneş. */
function space(low: boolean, part: 0 | 1, band: THREE.Texture) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
  const { aim, right, rise } = gaze(part)
  m.colorNode = Fn(() => {
    const dir: any = normalize(positionLocal), k = sqrt(float(2).div(dot(dir, vec3(aim)).add(1).max(0.05))).div(EXTENT * 2)
    const c = texture(band, vec2(dot(dir, vec3(right)).mul(k).add(0.5), dot(dir, vec3(rise)).mul(k).add(0.5))).rgb.toVar()
    if (!low) {
      const cells = 64, cell: any = dir.mul(cells), id: any = floor(cell), seed = hash(id.x.add(id.y.mul(341)).add(id.z.mul(1723)).add(90000 + cells))
      const off = vec3(hash(id.x.add(id.y.mul(77)).add(cells)), hash(id.y.add(id.z.mul(91)).add(cells * 3)), hash(id.z.add(id.x.mul(53)).add(cells * 7))).mul(0.5).add(0.25)
      const d: any = fract(cell).sub(off).length(), bright = fract(seed.mul(7919)), tone = mix(vec3(1, 0.76, 0.55), vec3(0.66, 0.8, 1), fract(seed.mul(1543)))
      const twinkle: any = noise(id.mul(0.7).add(time.mul(0.6))).mul(0.5).add(0.75)
      c.addAssign(tone.mul(step(0.994, seed)).mul(exp(d.div(0.085).pow(2).mul(-6))).mul(bright.pow(3).mul(2.2).add(0.18)).mul(6).mul(twinkle))
    }
    // Güneş: yanan disk ve merceğe vuran ince ışınlar.
    const near = max(dot(dir, sunDir), 0)
    const rays: any = low ? float(1) : Fn(() => {
      const side = normalize(cross(sunDir, vec3(0, 1, 0))), a = atan(dot(dir, cross(side, sunDir)), dot(dir, side))
      return pow(noise(vec3(a.cos().mul(5), a.sin().mul(5), 2)), 3).mul(1.6).add(0.4)
    })()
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
  const scene = new THREE.Scene(), low = t.level === 'low'
  // Yüzeyin boyu ekranda kapladığı alana göre seçilir: her piksele en az bir harita noktası düşer.
  const tall = innerHeight * sizeFor(t, innerWidth, innerHeight), slim = innerWidth / innerHeight < 0.8
  const size = slim ? (tall > 1500 && !low ? '-4k' : '-2k') : tall > 1350 && t.level === 'high' ? '-6k' : '-4k'
  const [skin, band, moonMap] = await Promise.all([
    load(`globe-${part}`, size, { color: true, sharp: low ? 4 : 16 }), load('stars', slim ? '-2k' : '-4k', { color: true, sharp: 1 }), load('moon', '', { color: true, sharp: 4 }),
  ])
  scene.add(space(low, part, band))

  // Hava yumuşak değişir: köşelerde hesaplanır, pikseller arasında kendiliğinden geçer.
  const [mid, right3, up3] = axes(part).map((v) => vec3(...v)), steps = low ? 6 : 10
  const entry = (dir: any) => { const b = dot(cameraPosition, dir), q = b.mul(b).sub(dot(cameraPosition, cameraPosition).sub(TOP * TOP)); return { b, q } }
  const m = new THREE.MeshBasicNodeMaterial({ fog: false })
  const haze = (key: 'light' | 'pass'): any => varying(Fn(() => {
    const ray = normalize(positionWorld.sub(cameraPosition)), { b, q } = entry(ray)
    return scatter(steps, cameraPosition, ray, max(b.negate().sub(sqrt(max(q, 0))), 0), positionWorld.sub(cameraPosition).length())[key]
  })())
  const mist = haze('light'), clear = haze('pass')
  m.colorNode = Fn(() => {
    const n = normalize(positionLocal), k = sqrt(float(2).div(dot(n, mid).add(1).max(0.05))).div(EXTENT * 2)
    const at = vec2(dot(n, right3).mul(k).add(0.5), dot(n, up3).mul(k).add(0.5))
    // Hava yüzeyin ortasında ince, ufka doğru kalındır: ayrıntı önde net kalır.
    return texture(skin, at).rgb.mul(GAIN).mul(mix(vec3(1), clear, 0.7)).add(mist.mul(0.62))
  })()
  const globe = new THREE.Mesh(new THREE.SphereGeometry(R, low ? 192 : 320, low ? 120 : 200), m)

  // Ufkun üstündeki hava: kameradan bakınca yerküreyi saran halka.
  const shell = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  const rim: any = Fn(() => {
    const far = cameraPosition.length(), c = cameraPosition.div(far), x = normalize(cross(vec3(0, 1, 0), c)), y = cross(c, x)
    const a = uv().x.mul(Math.PI * 2), h = uv().y.pow(2).mul(TOP - R + 0.02).sub(0.02), s = h.add(R).div(far), k = sqrt(float(1).sub(s.mul(s)))
    return c.negate().mul(k).add(x.mul(a.cos()).add(y.mul(a.sin())).mul(s)).mul(far.mul(k))
  })
  shell.positionNode = rim().add(cameraPosition)
  shell.colorNode = (varying as any)(Fn(() => {
    const dir = normalize(rim()), { b, q } = entry(dir), k = sqrt(max(q, 0))
    const air = scatter(low ? 8 : 14, cameraPosition, dir, max(b.negate().sub(k), 0), b.negate().add(k))
    const height = max(cameraPosition.add(dir.mul(max(b.negate(), 0))).length().sub(R), 0)
    // Gece ufkunda havanın kendi ışıltısı: ince yeşil çizgi.
    const airglow = exp(height.sub(0.095).div(0.03).pow(2).negate()).mul(vec3(0.12, 0.3, 0.2)).mul(0.05)
    return air.light.add(airglow).mul(smoothstep(0, 0.6, k))
  })())
  const air = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, low ? 160 : 256, low ? 20 : 32), shell)
  air.frustumCulled = false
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
  return { scene, mood: mood(part), light: null, dispose: () => { for (const x of [skin, band, moonMap]) x.dispose() } }
}
