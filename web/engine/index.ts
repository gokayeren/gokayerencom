// Sahne sistemi: sayfa kaydıkça duraklar arasında geçer, yalnızca gerekli sahneleri kurar ve hızı dengeler.
import * as THREE from 'three/webgpu'
import { float, mix, pass, positionGeometry, smoothstep, uniform, uv, vec3, vec4, screenUV, screenSize } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { godrays } from 'three/addons/tsl/display/GodraysNode.js'
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js'
import { cpuLoad, noise, ray, tiers, type Level, type Stop, type Tier, type World } from './common.ts'
import { bloomGain, wear } from './sky.ts'
import { earth, earthStops } from './worlds/earth.ts'
import { city, cityStop, type Weather } from './worlds/city.ts'
import { mind, mindStop } from './worlds/mind.ts'
import { port, portStop } from './worlds/port.ts'
import { hall, hallStop } from './worlds/hall.ts'
import { polar, polarStop } from './worlds/polar.ts'

export type { Level }
export type Look = { hour: number; mist: number; weather?: Weather; /** Şehre başka bir açıdan bakmak için: göz ve hedef */ view?: number[] }
export type Stats = { fps: number; triangles: number; draws: number; backend: string; scale: number; level: Level; world: string }

const plan: [name: string, stop: Stop][] = [['earth', earthStops[0]], ['city', cityStop], ['mind', mindStop], ['port', portStop], ['hall', hallStop], ['polar', polarStop], ['earth', earthStops[1]]]
const end = plan.length - 1
const ease = (v: number) => v * v * (3 - 2 * v)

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
  private eye = new THREE.Vector3()
  private look = new THREE.Vector3()
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  private veil = uniform(1)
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
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: !tier.post, forceWebGL, powerPreference: 'high-performance' })
    await renderer.init()
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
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
      if (tier.rich) {
        const shade = ao(depth, null as any, camera)
        shade.resolutionScale = 0.5
        shade.radius.value = 1.6
        shade.scale.value = 1.25
        const reach = smoothstep(130, 40, p.getViewZNode().negate()).mul(clean)
        rgb = sharpen(c, 0.4).rgb.mul(mix(float(1), shade.getTextureNode().r, reach))
        if (w.rays && w.light?.castShadow) {
          const beams = godrays(depth as any, camera, w.light)
          beams.density.value = 0.35
          beams.maxDensity.value = 0.55
          rgb = rgb.add(vec3(...new THREE.Color(w.mood.glow).toArray()).mul(beams.getTextureNode().r).mul(0.2).mul(clean))
        }
      }
      const line = new THREE.RenderPipeline(renderer)
      const vignette = smoothstep(1.1, 0.35, uv().sub(0.5).length()).mul(0.3).add(0.7)
      line.outputNode = vec4(rgb.add(bloom(c, 1, 0.55, 0.9).rgb.mul(bloomGain)).mul(vignette), 1)
      return line
    }
  }

  get backend() { return (this.renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }

  /** Sahneyi gerekiyorsa kurar ve gölgelendiricilerini sayfayı kilitlemeden derler. */
  private need(i: number) {
    const name = plan[Math.min(end, Math.max(0, i))][0]
    let job = this.building.get(name)
    if (!job) {
      job = (async () => {
        const { tier, setup } = this
        const w = name === 'earth' ? await earth(tier) : name === 'city' ? await city(tier, setup.hour, setup.weather) : name === 'mind' ? mind(tier) : name === 'port' ? port(tier) : name === 'hall' ? hall(tier) : polar(tier)
        if (this.lost) return w
        await this.renderer.compileAsync(w.scene, this.camera)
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
    w.scene.traverse((o: any) => {
      if (o === this.curtain) return
      o.geometry?.dispose(); o.shadow?.dispose?.()
      const m = o.material
      if (m) { for (const v of Object.values(m)) if ((v as any)?.isTexture) (v as THREE.Texture).dispose(); m.dispose() }
    })
  }

  /** Bölüm konumu: tam sayılar duraklardır, aradakiler geçiştir. */
  travel(s: number) { this.goal = Math.min(end, Math.max(0, s)); if (this.still) this.redraw() }
  jump(s: number) { this.goal = this.at = s; this.redraw() }
  setLoad(n: number) { cpuLoad.value += (n - cpuLoad.value) * 0.5 }
  /** Sahne içerikle örtülüyken kare hızı düşürülür. */
  setIdle(v: boolean) { this.idle = v }
  point(x: number, y: number) { this.mouse.set(x, y) }
  leave() { this.mouse.set(0, 0) }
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
    this.redraw()
  }
  /** Çizim çözünürlüğü. Ekranın kendi çözünürlüğü (1) korunur; altına yalnızca en hafif seviyede inilir. */
  private ratio() { return Math.max(this.full * this.scale, this.floor) }
  private get full() { return Math.min(Math.max(devicePixelRatio, this.tier.over), this.tier.dpr) }
  private get floor() { return this.tier.level === 'low' ? 0.8 : Math.min(1, this.full) }

  start() {
    if (this.running || this.still || this.lost) return
    this.running = true
    this.last = this.since = performance.now()
    this.frames = 0
    this.plan()
    this.renderer.setAnimationLoop((now: number) => this.frame(now))
  }
  stop() { this.running = false; this.renderer.setAnimationLoop(null) }

  private place(s: number, t: number) {
    const i = Math.round(s), k = (s - i) * 2
    const [name, stop] = plan[i]
    const world = this.worlds.get(name)
    // Duraktan ayrılırken hızlanan, varırken yavaşlayan tek hareket.
    const side = k < 0 ? stop.from : stop.to, view = name === 'city' && this.setup.view, w = k * k * Math.min(1, 0.55 + Math.abs(k) * 0.45)
    this.eye.set(...stop.rest.eye).lerp(this.a.set(...side.eye), w)
    this.look.set(...stop.rest.look).lerp(this.b.set(...side.look), w)
    if (view) { this.eye.fromArray(view); this.look.fromArray(view, 3) }
    const narrow = this.camera.aspect < 0.8, line = this.a.copy(this.look).sub(this.eye), dist = line.length()
    if (narrow) this.eye.addScaledVector(line, -(stop.back ?? 0.25) * (1 - Math.abs(k)))
    // İmleç ve zaman kamerayı uzaklıkla orantılı, çok hafif oynatır.
    const right = this.b.set(-line.z, 0, line.x).normalize()
    this.eye.addScaledVector(right, (this.lean.x * 0.035 + Math.sin(t * 0.13) * 0.018) * dist)
    this.eye.y += (this.lean.y * 0.018 + Math.sin(t * 0.17) * 0.006) * dist
    this.camera.position.copy(this.eye)
    this.camera.lookAt(this.look)
    this.camera.updateMatrixWorld()
    ray.value.set(this.lean.x, this.lean.y, 0.5).unproject(this.camera).sub(this.eye).normalize()

    this.veil.value = Math.max(world ? ease(THREE.MathUtils.clamp((Math.abs(k) - 0.62) / 0.36, 0, 1)) : 1, ease(this.cut))
    const other = plan[Math.min(end, Math.max(0, i + Math.sign(k)))][1]
    this.veilColor.value.set(stop.veil).lerp(TMP.set(other.veil), Math.abs(k) * 0.5)
    this.curtain.visible = this.veil.value > 0.001
    if (world && this.current !== name) { this.current = name; world.scene.add(this.curtain); wear(world.mood, this.setup.mist / 3); this.settle = 2; if (this.running) this.plan() }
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
      this.at += (this.goal - this.at) * (1 - Math.exp(-dt * 4.5))
    }
    this.lean.lerp(this.mouse, 1 - Math.exp(-dt * 3))
    if (!this.worlds.has(plan[Math.round(this.at)][0])) void this.need(Math.round(this.at))
    this.place(this.at, now / 1000)
    this.render()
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
    const info = this.renderer.info.render
    this.onStats?.({ fps, triangles: info.triangles, draws: info.drawCalls, backend: this.backend, scale: this.scale, level: this.tier.level, world: this.current })
    this.frames = 0
    this.since = now
    // Sahne yeni açıldıysa ya da başka sahne derleniyorsa ölçüm sayılmaz.
    if (this.idle || this.building.size > this.worlds.size) return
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

