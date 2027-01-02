// Sahne sistemi: sayfa kaydıkça duraklar arasında geçer, yalnızca gerekli sahneleri kurar ve hızı dengeler.
import * as THREE from 'three/webgpu'
import { dot, float, fract, mix, pass, positionGeometry, renderOutput, screenCoordinate, screenSize, screenUV, smoothstep, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js'
import { godrays } from 'three/addons/tsl/display/GodraysNode.js'
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js'
import { openCoast } from './coast.ts'
import { cpuLoad, noise, ray, sizeFor, tiers, type Level, type Shot, type Stop, type Tier, type World } from './common.ts'
import { grade } from './grade.ts'
import { bloomGain, wear } from './sky.ts'
import { earth, earthStops } from './worlds/earth.ts'
import { mind, mindStop } from './worlds/mind.ts'
import { line, lineStop } from './worlds/line.ts'
import { hall, hallStop } from './worlds/hall.ts'
import { polar, polarStop } from './worlds/polar.ts'

export type { Level }
export type Look = { /** Sahil turunun başladığı saat */ hour: number; mist: number }
export type Stats = { fps: number; triangles: number; draws: number; backend: string; scale: number; level: Level; world: string }

// Sahil turunun kamerasını kendi motoru yönetir; burada yalnızca geçiş bulutunun rengi kullanılır.
const still: Shot = { eye: [0, 0, 1], look: [0, 0, 0] }
const coastStop: Stop = { from: still, rest: still, to: still, veil: '#3a4650' }
const plan: [name: string, stop: Stop][] = [['earth', earthStops[0]], ['coast', coastStop], ['mind', mindStop], ['line', lineStop], ['hall', hallStop], ['polar', polarStop], ['home', earthStops[1]]]
const end = plan.length - 1
/** Açık sahnede eğimin hareket payı */
const ROOM = { left: 0.12, right: 0.12, up: 0.08, down: 0.08 }
/** Eğimin sahil turunda yürüttüğü en uzak yer, turun oranı (0,14 = 3,4 m) */
const STROLL = 0.14
const ease = (v: number) => v * v * (3 - 2 * v)

/** WebGPU'nun tamamı var mı? Eski telefon kartlarındaki uyumluluk kipinde three.js gölge için geçersiz kod üretir ve
 *  gölge alan hiçbir nesne çizilmez; o kartlarda WebGL 2 kullanılır. */
const fullGPU = async () => {
  const adapter = await (navigator as any).gpu?.requestAdapter({ featureLevel: 'compatibility', powerPreference: 'high-performance' }).catch(() => null)
  return !!adapter?.features.has('core-features-and-limits')
}

export class Engine {
  onStats?: (s: Stats) => void
  onSlow?: () => void
  /** Ekran kartı bağlantısı koptu; sahne yeniden kurulmalı. */
  onLost?: () => void
  private lost = false
  private worlds = new Map<string, World>()
  private building = new Map<string, Promise<World>>()
  private current = ''
  private goal = 0
  private at = 0
  /** Uzak bir bölüme atlarken perde kapanır, aradaki sahneler gezilmez. */
  private cut = 0
  private scale = 1
  private running = false
  private idle = false
  private last = 0
  private drawn = 0
  private frames = 0
  private since = 0
  private slow = 0
  private fast = 0
  private settle = 2
  private mouse = new THREE.Vector2()
  private lean = new THREE.Vector2()
  /** Telefonun eğimi ve kameranın ona yumuşakça uyan hâli */
  private slant = new THREE.Vector2()
  private sway = new THREE.Vector2()
  /** Eğim algılayıcısı çalışıyor mu; 0'dan 1'e yumuşakça geçer */
  private held = 0
  private eye = new THREE.Vector3()
  private look = new THREE.Vector3()
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  private veil = uniform(1)
  /** Sahil turunun ilerlemesi, 0..1 */
  private tour = 0
  /** Üstteki sahne her yeri kaplıyorsa alttaki çizilmez */
  private covered = false
  private veilColor = uniform(new THREE.Color())
  private curtain: THREE.Mesh
  private frameOutput: ((w: World) => THREE.RenderPipeline) | null = null
  private pipelines = new Map<World, THREE.RenderPipeline>()

  private constructor(
    private renderer: THREE.WebGPURenderer, private camera: THREE.PerspectiveCamera, private tier: Tier,
    private setup: Look, private still: boolean, private canvas: HTMLCanvasElement,
  ) {
    // Geçiş perdesi: iki sahnenin arasını kaplayan bulut.
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false })
    m.vertexNode = vec4(positionGeometry.xy, 0, 1)
    const wisp = noise(vec3(screenUV.x.mul(screenSize.x.div(screenSize.y)).mul(5), screenUV.y.mul(5), this.veil.mul(3)))
    m.colorNode = this.veilColor.mul(wisp.mul(0.3).add(0.85))
    m.opacityNode = smoothstep(wisp.mul(0.55), wisp.mul(0.55).add(0.45), this.veil)
    this.curtain = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)
    this.curtain.frustumCulled = false
    this.curtain.renderOrder = 99
    if (tier.post) this.compose()
  }

  static async create(canvas: HTMLCanvasElement, level: Level, look: Look, still: boolean, start: number, forceWebGL = false) {
    const tier = tiers[level]
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: !tier.post, forceWebGL: forceWebGL || !(await fullGPU()), powerPreference: 'high-performance' })
    await renderer.init()
    grade(renderer)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.info.autoReset = false
    const engine = new Engine(renderer, new THREE.PerspectiveCamera(46, 1, 0.3, 1500), tier, look, still, canvas)
    renderer.onDeviceLost = () => { if (!engine.lost) { engine.lost = true; engine.stop(); engine.onLost?.() } }
    engine.resize()
    await engine.need(Math.round(start))
    engine.jump(start)
    if (engine.lost) throw new Error('Graphics device lost')
    return engine
  }

  /** Işık sonrası aşama. Işık huzmesi yalnızca onu isteyen sahnede hesaplanır. */
  private compose() {
    const { tier, camera, renderer } = this
    this.frameOutput = (w) => {
      const p = pass(w.scene, camera, { samples: 4 })
      const c = p.getTextureNode(), depth = p.getTextureNode('depth')
      const clean = float(1).sub(this.veil)
      let rgb: any = c.rgb
      if (tier.rich && !w.light) rgb = sharpen(c, 0.5).rgb
      else if (tier.rich) {
        const shade = ao(depth, null as any, camera)
        shade.resolutionScale = 0.5
        shade.radius.value = 1.6
        shade.scale.value = 1.25
        const reach = smoothstep(130, 40, p.getViewZNode().negate()).mul(clean)
        rgb = sharpen(c, 0.4).rgb.mul(mix(float(1), (denoise(shade.getTextureNode() as any, { depth, camera } as any) as any).r, reach))
        if (w.rays && w.light?.castShadow) {
          const beams = godrays(depth as any, camera, w.light)
          beams.density.value = 0.35
          beams.maxDensity.value = 0.55
          rgb = rgb.add(vec3(...new THREE.Color(w.mood.glow).toArray()).mul(beams.getTextureNode().r).mul(0.2).mul(clean))
        }
      }
      const line = new THREE.RenderPipeline(renderer)
      const vignette = smoothstep(1.1, 0.35, uv().sub(0.5).length()).mul(0.16).add(0.84)
      const lit = rgb.add(bloom(c, 1, 0.6, 0.85).rgb.mul(bloomGain)).mul(vignette)
      // Ekran 8 bittir; yarım adımlık gürültü koyu geçişlerdeki bantları siler.
      const grain = fract(fract(dot(screenCoordinate.xy.add(fract(time).mul(61)), vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).div(200)
      line.outputColorTransform = false
      line.outputNode = vec4(renderOutput(vec4(lit, 1)).rgb.add(grain), 1)
      return line
    }
  }

  get backend() { return (this.renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }

  /** Sahneyi gerekiyorsa kurar ve gölgelendiricilerini sayfayı kilitlemeden derler. */
  private async make(name: string): Promise<World> {
    const { tier } = this
    switch (name) {
      case 'earth': return earth(tier, 0)
      case 'home': return earth(tier, 1)
      case 'mind': return mind(tier)
      case 'line': return line(tier, this.renderer)
      case 'hall': return hall(tier, this.renderer)
      case 'polar': return polar(tier)
    }
    const w: World = { scene: new THREE.Scene(), mood: { zenith: '#000', horizon: '#000', glow: '#000', light: '#fff', power: 0, fill: '#000', ground: '#000', ambient: 0, fog: 0, thin: 0, sun: [0, 0], bloom: 0, night: 0 }, light: null }
    w.coast = openCoast({ tier, beside: this.canvas, at: this.tour, start: this.setup.hour })
    w.coast.show(0)
    w.dispose = () => w.coast?.dispose()
    return w
  }
  private need(i: number) {
    const name = plan[Math.min(end, Math.max(0, i))][0]
    let job = this.building.get(name)
    if (!job) {
      job = (async () => {
        const w = await this.make(name)
        if (this.lost) { w.dispose?.(); return w }
        if (!w.coast) await this.renderer.compileAsync(w.scene, this.camera)
        this.worlds.set(name, w)
        if (!this.running) this.redraw()
        return w
      })()
      this.building.set(name, job)
      job.catch(() => this.building.delete(name))
    }
    return job
  }
  /** Yakındaki sahneyi önceden hazırlar; zayıf cihazda uzaktakini bellekten atar. */
  private plan() {
    const i = Math.round(this.at), next = this.goal >= this.at ? i + 1 : i - 1
    void this.need(i).then(() => { if (this.running && !this.lost) setTimeout(() => void this.need(next), 400) })
    if (this.tier.level === 'high') return
    const keep = new Set([i - 1, i, i + 1, next].map((n) => plan[Math.min(end, Math.max(0, n))][0]))
    for (const [name, w] of this.worlds) if (!keep.has(name)) { this.drop(w); this.worlds.delete(name); this.building.delete(name) }
  }
  private drop(w: World) {
    this.pipelines.get(w)?.dispose(); this.pipelines.delete(w)
    w.dispose?.()
    w.scene.traverse((o: any) => {
      if (o === this.curtain) return
      o.geometry?.dispose(); o.shadow?.dispose?.()
      const m = o.material
      if (m) { for (const v of Object.values(m)) if ((v as any)?.isTexture) (v as THREE.Texture).dispose(); m.dispose() }
    })
  }

  /** Bölüm konumu: tam sayılar duraklardır, aradakiler geçiştir. */
  travel(s: number, hidden = false) {
    this.goal = Math.min(end, Math.max(0, s))
    // Metin sahneyi örterken yumuşatma yoktur: metin çekildiğinde yeni sahne yerindedir.
    if (hidden || this.idle) this.at = this.goal
    this.idle = hidden
    if (this.still) this.redraw()
  }
  /** Turun o anki yeri. Kaydırma yolu belirler; telefon öne ya da sağa eğilince oradan ileri, geri ya da sola eğilince geri yürünür. */
  private stroll() {
    const lean = THREE.MathUtils.clamp(-this.sway.x - this.sway.y, -1, 1), room = STROLL * this.held
    // Turun iki ucunda da eğime yer kalsın diye kaydırmanın payı daralır.
    return this.tour * (1 - 2 * room) + room * (1 + lean)
  }
  /** Sahil bölümü içindeki kaydırma, 0..1 */
  walk(p: number) { this.tour = Math.min(1, Math.max(0, p)); if (this.still) this.redraw() }
  jump(s: number) { this.goal = this.at = s; this.redraw() }
  setLoad(n: number) { cpuLoad.value += (n - cpuLoad.value) * 0.5 }
  point(x: number, y: number) { this.mouse.set(x, y); if (this.current === 'coast') this.worlds.get('coast')?.coast?.point(x, y) }
  leave() { this.mouse.set(0, 0) }
  tilt(x: number, y: number) { this.slant.set(x, y) }
  private redraw() {
    if (this.running) return
    if (this.still) this.at = this.goal
    void this.need(Math.round(this.at))
    this.place(this.at, performance.now() / 1000)
    this.render()
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, r = w / h
    this.renderer.setPixelRatio(this.ratio())
    this.renderer.setSize(w, h, false)
    this.camera.aspect = r
    this.camera.fov = r < 0.8 ? 60 : r < 1.3 ? 52 : 46
    // Yazı geniş ekranda solda, telefonda altta durur; görüntü merkezi boş kalan tarafa kaydırılır.
    this.camera.setViewOffset(w, h, r < 0.8 ? 0 : -w * Math.min(0.17, (r - 0.8) * 0.2), r < 0.8 ? h * 0.15 : h * 0.02, w, h)
    this.worlds.get('coast')?.coast?.resize(w, h)
    this.redraw()
  }
  /** Çizim çözünürlüğü. Ekranın kendi çözünürlüğü (1) korunur; altına yalnızca en hafif seviyede inilir. */
  private ratio() { return Math.max(this.full * this.scale, this.floor) }
  private get full() { return sizeFor(this.tier, this.canvas.clientWidth || innerWidth, this.canvas.clientHeight || innerHeight) }
  private get floor() { return this.tier.level === 'low' ? 0.8 : Math.min(1, this.full) }

  start() {
    if (this.running || this.still || this.lost) return
    this.running = true
    this.last = this.since = performance.now()
    this.frames = 0
    this.plan()
    this.renderer.setAnimationLoop((now: number) => this.frame(now))
  }
  stop() { this.worlds.get('coast')?.coast?.run(false); this.running = false; this.renderer.setAnimationLoop(null) }

  private place(s: number, t: number) {
    const i = Math.round(s), k = (s - i) * 2
    const [name, stop] = plan[i]
    const world = this.worlds.get(name)
    // Duraktan ayrılırken hızlanan, varırken yavaşlayan tek hareket.
    const side = k < 0 ? stop.from : stop.to, w = k * k * Math.min(1, 0.55 + Math.abs(k) * 0.45)
    this.eye.set(...stop.rest.eye).lerp(this.a.set(...side.eye), w)
    this.look.set(...stop.rest.look).lerp(this.b.set(...side.look), w)
    const narrow = this.camera.aspect < 0.8, line = this.a.copy(this.look).sub(this.eye), dist = line.length()
    if (narrow) this.eye.addScaledVector(line, -(stop.back ?? 0.25) * (1 - Math.abs(k)))
    // İmleç ve zaman kamerayı uzaklıkla orantılı, çok hafif oynatır; telefonun eğimi daha belirgindir.
    const right = this.b.set(-line.z, 0, line.x).normalize(), room = stop.sway ?? ROOM
    this.eye.addScaledVector(right, (this.lean.x * 0.035 + this.sway.x * (this.sway.x < 0 ? room.left : room.right) + Math.sin(t * 0.13) * 0.018) * dist)
    this.eye.y += (this.lean.y * 0.018 + this.sway.y * (this.sway.y < 0 ? room.down : room.up) + Math.sin(t * 0.17) * 0.006) * dist
    if (stop.floor) this.eye.y = Math.max(this.eye.y, stop.floor)
    this.camera.position.copy(this.eye)
    this.camera.lookAt(this.look)
    this.camera.updateMatrixWorld()
    ray.value.set(this.lean.x, this.lean.y, 0.5).unproject(this.camera).sub(this.eye).normalize()

    this.veil.value = Math.max(world ? ease(THREE.MathUtils.clamp((Math.abs(k) - 0.62) / 0.36, 0, 1)) : 1, ease(this.cut))
    const other = plan[Math.min(end, Math.max(0, i + Math.sign(k)))][1]
    this.veilColor.value.set(stop.veil).lerp(TMP.set(other.veil), Math.abs(k) * 0.5)
    this.curtain.visible = this.veil.value > 0.001
    if (world && this.current !== name) { this.current = name; world.scene.add(this.curtain); wear(world.mood, this.setup.mist / 3); this.settle = 2; if (this.running) this.plan() }
    const coast = this.worlds.get('coast')?.coast, seen = world?.coast ? 1 - this.veil.value : 0
    this.covered = seen >= 1
    if (coast) { coast.show(seen); coast.travel(this.stroll()); coast.run(seen > 0 && this.running && !this.idle) }
    // Sahil kendi yüzeyinde açılır; altında yalnızca bulut kalır.
    if (world?.coast) { this.veil.value = 1; this.curtain.visible = true }
    if (!world) return
    world.scene.getObjectByName('dome')?.position.copy(this.eye)
    world.update?.(t)
  }

  private frame(now: number) {
    const dt = Math.min(0.1, (now - this.last) / 1000)
    if (this.idle && now - this.drawn < 120) return
    this.last = this.drawn = now
    const far = Math.abs(this.goal - this.at) > 1.25
    if (far) { this.cut = Math.min(1, this.cut + dt * 3); if (this.cut === 1) { this.at = Math.abs(this.goal - Math.round(this.goal)) < 0.3 ? Math.round(this.goal) : this.goal; void this.need(Math.round(this.at)) } }
    else {
      if (this.worlds.has(plan[Math.round(this.at)][0])) this.cut = Math.max(0, this.cut - dt * 1.6)
      else this.cut = 1
      this.at += (this.goal - this.at) * (1 - Math.exp(-dt * 4.5))
    }
    this.lean.lerp(this.mouse, 1 - Math.exp(-dt * 3))
    this.sway.lerp(this.slant, 1 - Math.exp(-dt * 9))
    if (this.held || this.slant.lengthSq()) this.held += (1 - this.held) * (1 - Math.exp(-dt * 2))
    if (!this.worlds.has(plan[Math.round(this.at)][0])) void this.need(Math.round(this.at))
    this.place(this.at, now / 1000)
    if (this.current === 'coast') this.worlds.get('coast')?.coast?.frame(dt)
    if (!this.covered) this.render()
    this.measure(now)
  }
  private render() {
    // Yeni sahne henüz kurulmadıysa son sahnenin üstünde perde bekler.
    const w = this.worlds.get(this.current)
    if (!w) return
    this.renderer.info.reset()
    if (!this.frameOutput) return void this.renderer.render(w.scene, this.camera)
    let line = this.pipelines.get(w)
    if (!line) this.pipelines.set(w, (line = this.frameOutput(w)))
    line.render()
  }

  private measure(now: number) {
    this.frames++
    const span = now - this.since
    if (span < 1000) return
    const fps = (this.frames * 1000) / span
    const info = this.renderer.info.render, live = this.current === 'coast' ? this.worlds.get('coast')?.coast : undefined
    this.onStats?.({ fps: live?.fps || fps, triangles: info.triangles, draws: info.drawCalls, backend: this.backend, scale: this.scale, level: this.tier.level, world: live && !live.live ? 'coast film' : this.current })
    this.frames = 0
    this.since = now
    // Sahne yeni açıldıysa ya da başka sahne derleniyorsa ölçüm sayılmaz.
    if (this.idle || live || this.building.size > this.worlds.size) return
    if (this.settle > 0) { this.settle--; return }
    this.slow = fps < (this.tier.level === 'low' ? 30 : 45) ? this.slow + 1 : 0
    this.fast = fps > 57 ? this.fast + 1 : 0
    if (this.slow >= 2) {
      this.slow = 0
      if (this.full * this.scale > this.floor + 0.001) { this.scale -= 0.15; this.resize() }
      else this.onSlow?.()
    } else if (this.fast >= 12 && this.scale < 1) { this.fast = 0; this.scale = Math.min(1, this.scale + 0.1); this.resize() }
  }

  dispose() {
    this.lost = true
    this.stop()
    for (const w of this.worlds.values()) this.drop(w)
    this.curtain.geometry.dispose()
    this.renderer.dispose()
  }
}
const TMP = new THREE.Color()

