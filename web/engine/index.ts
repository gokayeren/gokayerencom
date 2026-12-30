import * as THREE from 'three/webgpu'
import { pass, float, uv, vec4, smoothstep } from 'three/tsl'
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { eyePath, lookPath, stops } from './field.ts'
import { fogNode, mist, Sky } from './sky.ts'
import { automation, basalt, cpuLoad, dust, network, pointer, servers, terrain, vault, water, type Tier } from './stations.ts'

export type Level = 'low' | 'medium' | 'high'
const tiers: Record<Level, Tier> = {
  low: { cells: 110, shadow: 0, columns: 420, dust: 6_000, flow: 8_000, mirror: 0, bloom: false, dpr: 1.75, lite: true, over: 1 },
  medium: { cells: 160, shadow: 1024, columns: 700, dust: 26_000, flow: 26_000, mirror: 0, bloom: true, dpr: 1.5, lite: false, over: 1 },
  high: { cells: 260, shadow: 2048, columns: 1100, dust: 80_000, flow: 90_000, mirror: 0.5, bloom: true, dpr: 1.75, lite: false, over: 1.25 },
}
export type Stats = { fps: number; ms: number; triangles: number; draws: number; particles: number; backend: string; scale: number; level: Level }

// Güneşin sayfa boyunca izlediği yol: altın saat, gece, şafak.
const script = [[0, 11], [1, -2], [2, -11], [3, -18], [4, -8], [5, 7]]
const sunAt = (s: number) => {
  const i = Math.min(script.length - 2, Math.max(0, Math.floor(s)))
  return THREE.MathUtils.lerp(script[i][1], script[i + 1][1], s - i)
}

export class Engine {
  onStats?: (s: Stats) => void
  onSlow?: () => void
  /** Ekran kartı bağlantısı koptu; sahne yeniden kurulmalı. */
  onLost?: () => void
  private lost = false
  /** Saat 0-24; boşsa sahne kaydırmayı izler. */
  hour: number | null = null
  private goal = 0
  private at = 0
  private scale = 1
  private running = false
  private idle = false
  private last = 0
  private drawn = 0
  private frames = 0
  private since = 0
  private slow = 0
  private fast = 0
  private settled = false
  private mouse = new THREE.Vector2(0, 0)
  private touch = new THREE.Vector2(9, 9)
  private eye = new THREE.Vector3()
  private look = new THREE.Vector3()
  private hit = new THREE.Vector3(0, -100, 0)
  private ray = new THREE.Raycaster()
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1)
  private focus = new THREE.Vector3()

  private constructor(
    private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera,
    private sky: Sky, private pipeline: THREE.RenderPipeline | null, private tier: Tier, readonly level: Level,
    private groups: THREE.Object3D[], private spin: (t: number) => void, private still: boolean, private canvas: HTMLCanvasElement,
  ) {}

  static async create(canvas: HTMLCanvasElement, level: Level, look: { hour: number | null; mist: number }, still: boolean, forceWebGL = false) {
    mist.value = look.mist
    const tier = tiers[level]
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: level !== 'high', forceWebGL, powerPreference: 'high-performance' })
    await renderer.init()
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.shadowMap.enabled = tier.shadow > 0
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.info.autoReset = false
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(46, 1, 0.3, 1400)
    const sky = new Sky(tier.shadow)
    scene.fogNode = fogNode(tier.lite)
    const safe = vault(tier)
    const groups = [basalt(tier), network(tier), automation(tier), servers(), safe.group]
    scene.add(sky.group, terrain(tier), water(tier), dust(tier.dust), ...groups)
    let pipeline: THREE.RenderPipeline | null = null
    if (tier.bloom) {
      pipeline = new THREE.RenderPipeline(renderer)
      const p = pass(scene, camera, { samples: 4 })
      const c = p.getTextureNode()
      const vignette = smoothstep(1.05, 0.35, uv().sub(0.5).length()).mul(0.35).add(0.65)
      pipeline.outputNode = vec4(sharpen(c, 0.35).rgb.add(bloom(c, 0.42, 0.55, 0.85).rgb).mul(vignette), float(1))
    }
    const engine = new Engine(renderer, scene, camera, sky, pipeline, tier, level, groups, safe.spin, still, canvas)
    engine.hour = look.hour
    renderer.onDeviceLost = () => { if (!engine.lost) { engine.lost = true; engine.stop(); engine.onLost?.() } }
    engine.resize()
    engine.place(0, 0)
    // Gölgelendiriciler ilk kareden önce, sayfayı kilitlemeden derlenir.
    await renderer.compileAsync(scene, camera)
    engine.render()
    if (engine.lost) throw new Error('Graphics device lost')
    return engine
  }

  get backend() { return (this.renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }
  /** Bölüm konumu: 0 ilk durak, 5 son görünüm. */
  travel(s: number) { this.goal = Math.min(5, Math.max(0, s)); if (this.still) this.redraw() }
  jump(s: number) { this.goal = this.at = s; this.redraw() }
  setLoad(n: number) { cpuLoad.value += (n - cpuLoad.value) * 0.5 }
  /** Sahne içerikle örtülüyken kare hızı düşürülür. */
  setIdle(v: boolean) { this.idle = v }
  point(x: number, y: number) { this.mouse.set(x, y); this.touch.set(x, y) }
  leave() { this.touch.set(9, 9) }
  private redraw() { if (!this.running) { this.place(this.still ? this.goal : this.at, performance.now() / 1000); this.render() } }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight
    this.renderer.setPixelRatio(this.ratio())
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // Dar ekranda nesne kadraja sığsın diye görüş açısı büyür.
    this.camera.fov = w / h < 0.8 ? 68 : w / h < 1.3 ? 56 : 46
    this.camera.updateProjectionMatrix()
    this.redraw()
  }

  /** Çizim çözünürlüğü. Ekranın kendi çözünürlüğü (1) korunur; altına yalnızca en hafif seviyede inilir. */
  private ratio() {
    const full = Math.min(Math.max(devicePixelRatio, this.tier.over), this.tier.dpr)
    return Math.max(full * this.scale, this.level === 'low' ? 0.8 : Math.min(1, full))
  }
  private get atFloor() { return this.ratio() >= Math.min(Math.max(devicePixelRatio, this.tier.over), this.tier.dpr) * this.scale + 0.001 || this.scale <= 0.55 }

  start() {
    if (this.running || this.still || this.lost) return
    this.running = true
    this.last = this.since = performance.now()
    this.frames = 0
    this.renderer.setAnimationLoop((now: number) => this.frame(now))
  }
  stop() { this.running = false; this.renderer.setAnimationLoop(null) }

  private place(s: number, t: number) {
    const k = s / 5
    eyePath.getPoint(k, this.eye); lookPath.getPoint(k, this.look)
    // Duraklar arasında kamera yükselir; hiçbir nesnenin içinden geçmez.
    this.eye.y += Math.sin((s - Math.floor(s)) * Math.PI) * 24
    const narrow = this.camera.aspect < 0.8
    if (narrow) {
      // Telefonda yazı altta durur: nesne ortalanır ve yukarı alınır.
      const i = Math.min(4, Math.round(s))
      const w = Math.max(0, 1 - Math.abs(s - i) * 2) * (s > 4.5 ? 0 : 1)
      this.look.x += (stops[i].x - this.look.x) * w * 0.9
      this.look.y -= i === 3 ? 10 : i === 0 ? 7 : 3.5
      this.eye.addScaledVector(this.look.clone().sub(this.eye).normalize(), -9)
    }
    this.eye.x += this.mouse.x * 1.6 + Math.sin(t * 0.17) * 0.5
    this.eye.y += this.mouse.y * 0.8 + Math.sin(t * 0.23) * 0.25
    this.camera.position.copy(this.eye)
    this.camera.lookAt(this.look)
    const i = Math.min(4, Math.round(s))
    this.focus.copy(stops[i])
    const h = this.hour === null ? sunAt(s) : Math.sin(((this.hour - 6) / 24) * Math.PI * 2) * 38
    const az = this.hour === null ? -128 + s * 29 : -110 + (this.hour / 24) * 180
    this.sky.set(h, az, this.focus)
    this.sky.follow(this.eye)
    this.groups.forEach((g, n) => { g.visible = s > 4.3 ? n > 0 : Math.abs(n - s) < 1.6 })
    this.spin(t)
  }

  private frame(now: number) {
    const dt = Math.min(0.1, (now - this.last) / 1000)
    if (this.idle && now - this.drawn < 120) return
    this.last = this.drawn = now
    this.at += (this.goal - this.at) * (1 - Math.exp(-dt * 4.5))
    this.place(this.at, now / 1000)
    this.ray.setFromCamera(this.touch, this.camera)
    const on = Math.abs(this.touch.x) <= 1 && this.ray.ray.intersectPlane(this.plane, this.hit) && this.hit.distanceTo(this.eye) < 120
    pointer.value.lerp(on ? this.hit : this.hit.set(this.focus.x, -60, this.focus.z), 1 - Math.exp(-dt * 7))
    this.render()
    this.measure(now)
  }
  private render() {
    this.renderer.info.reset()
    if (this.pipeline) this.pipeline.render()
    else this.renderer.render(this.scene, this.camera)
  }

  private measure(now: number) {
    this.frames++
    const span = now - this.since
    if (span < 1000) return
    const fps = (this.frames * 1000) / span
    const info = this.renderer.info.render
    this.onStats?.({
      fps, ms: 1000 / fps, triangles: info.triangles, draws: info.drawCalls, particles: this.tier.dust + Math.round(this.tier.flow * 1.85),
      backend: this.backend, scale: this.scale, level: this.level,
    })
    this.frames = 0
    this.since = now
    if (this.idle) return
    // İlk ölçüm derleme dalgalanmasını içerir, sayılmaz.
    if (!this.settled) { this.settled = true; return }
    this.slow = fps < (this.level === 'low' ? 30 : 45) ? this.slow + 1 : 0
    this.fast = fps > 57 ? this.fast + 1 : 0
    if (this.slow >= 2) {
      this.slow = 0
      if (!this.atFloor) { this.scale = Math.max(0.55, this.scale - 0.15); this.resize() }
      else this.onSlow?.()
    } else if (this.fast >= 12 && this.scale < 1) { this.fast = 0; this.scale = Math.min(1, this.scale + 0.1); this.resize() }
  }

  dispose() {
    this.stop()
    this.scene.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose?.() })
    this.pipeline?.dispose()
    this.renderer.dispose()
  }
}
