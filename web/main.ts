import './style.css'
import type { Engine, Level } from './engine/index.ts'
import { place } from './menu.ts'
import { watchTilt } from './tilt.ts'

const $ = <T extends Element>(s: string, root: ParentNode = document) => root.querySelector<T>(s)
const nf = new Intl.NumberFormat('en-US')
const canvas = $<HTMLCanvasElement>('.scene canvas')
if (canvas) startScene(canvas)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}))

function startScene(canvas: HTMLCanvasElement) {
  const query = new URLSearchParams(location.search)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const stages = [...document.querySelectorAll<HTMLElement>('[data-stop]')]
  let engine: Engine | null = null
  let marks: { top: number; bottom: number; stop: number }[] = []
  const tour = $<HTMLElement>('.tour')

  const measure = () => { marks = stages.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, stop: Number(e.dataset.stop) } }); travel() }
  /** Yeni sahnenin perdesinin tümüyle açıldığı an: motorda perde durağa 0,31 kala kalkar. */
  const clear = 0.7
  /** Kaydırmanın dünyadaki karşılığı. Sahne, önündeki metin ekranı kaplarken değişir; metin bitince eskisi geri görünmez. */
  const position = () => {
    let s = 0
    marks.forEach((m, i) => {
      if (!i) return
      const seen = (scrollY + innerHeight - m.top) / innerHeight, text = (m.top - marks[i - 1].bottom) / innerHeight
      // Arada metin yoksa geçiş ekranda, sahne girerken yaşanır.
      if (text < 0.5) { if (seen > 0) s = m.stop - 1 + Math.min(1, seen); return }
      const start = Math.min(-0.3, Math.max(-1, 1 - text))
      if (seen > start) s = m.stop - 1 + (seen < 0 ? clear * (1 - seen / start) : clear + (1 - clear) * Math.min(1, seen))
    })
    return s
  }
  /** Okunan bölüm: metin sürerken kendi bölümünde kalır. */
  const reading = () => marks.findLast((m) => scrollY + innerHeight / 2 > m.top)?.stop ?? 0
  // Kamera, yeni sahne ekrana girerken yol alır; içerik okunurken yerinde bekler.
  function travel() {
    const y = scrollY, h = innerHeight
    engine?.travel(position(), !marks.some((m) => m.top < y + h - 40 && m.bottom > y + 40))
    if (tour) { const m = marks[stages.indexOf(tour)]; if (m) engine?.walk((y - m.top) / Math.max(1, m.bottom - m.top - h)) }
    place(y > 40 ? stages[reading()]?.closest('[id]')?.id : undefined)
  }
  addEventListener('scroll', travel, { passive: true })
  new ResizeObserver(measure).observe(document.body)
  let width = 0
  const resize = () => {
    // Mobil tarayıcının adres çubuğu yalnızca yüksekliği oynatır; bu, sahneyi yeniden boyutlandırmaz.
    if (innerWidth !== width || matchMedia('(pointer: fine)').matches) { width = innerWidth; engine?.resize() }
    measure()
  }
  addEventListener('resize', resize)
  measure()

  const { hour, mist } = canvas.parentElement!.dataset
  const look = { hour: Number(query.get('hour') ?? hour), mist: Number(mist) }
  const levels: Level[] = ['low', 'medium', 'high']
  const guess = (): Level => {
    const asked = query.get('quality') as Level
    if (levels.includes(asked)) return asked
    const saved = localStorage.getItem('level') as Level
    if (levels.includes(saved)) return saved
    const memory = (navigator as any).deviceMemory ?? 8, cores = navigator.hardwareConcurrency ?? 4
    if (matchMedia('(pointer: coarse)').matches) return memory >= 6 && cores >= 8 ? 'medium' : 'low'
    const gl = document.createElement('canvas').getContext('webgl2')
    const name = String(gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? 0x1f01) ?? '')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    if (!gl || /swiftshader|llvmpipe|software|basic render|u?hd graphics/i.test(name)) return 'low'
    return /nvidia|geforce|rtx|radeon rx|radeon pro|apple m/i.test(name) && cores >= 8 ? 'high' : 'medium'
  }

  let webgl = query.get('renderer') === 'webgl'
  /** Sahneyi yeni bir tuvalde kurar; kurulana kadar sabit görüntü kalır. */
  const reboot = (level: Level) => {
    engine?.dispose(); engine = null
    document.body.classList.remove('scene-on')
    const next = canvas.cloneNode() as HTMLCanvasElement
    canvas.replaceWith(next); canvas = next
    void boot(level)
  }
  const boot = async (level: Level): Promise<void> => {
    const { Engine } = await import('./engine/index.ts')
    let e: Engine
    try { e = await Engine.create(canvas, level, look, still, position(), webgl) } catch (error) {
      if (webgl) { console.warn('3D scene unavailable', error); return }
      webgl = true
      return reboot(level)
    }
    engine = e
    if (query.has('stats')) e.onStats = (x) => { document.body.dataset.stats = JSON.stringify(x) }
    let losses = 0
    e.onLost = () => { if (losses++ || (webgl && level === 'low')) return; const lower = webgl ? 'low' : level; webgl = true; reboot(lower) }
    // En düşük çözünürlük de yetmezse bir alt seviye kalıcı olarak seçilir ve sahne yeniden kurulur.
    e.onSlow = () => {
      const lower = levels[levels.indexOf(level) - 1]
      if (!lower || query.has('quality')) { e.onSlow = undefined; return }
      localStorage.setItem('level', lower)
      reboot(lower)
    }
    measure(); e.jump(position()); travel()
    document.body.classList.add('scene-on')
    if (!document.hidden) e.start()
  }

  addEventListener('pointermove', (e) => engine?.point((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), { passive: true })
  document.addEventListener('pointerleave', () => engine?.leave())
  // Parmak kalkınca ya da dokunuş kaydırmaya dönüşünce kamera ortaya döner.
  for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { if (e.pointerType !== 'mouse') engine?.leave() })
  if (!still) watchTilt((x, y) => engine?.tilt(x, y))
  document.addEventListener('visibilitychange', () => (document.hidden ? engine?.stop() : engine?.start()))

  // Önce sayfa okunur hâle gelir, 3D sonra yüklenir. Veri tasarrufu açıksa sabit görüntü kalır.
  const go = () => { if (!(navigator as any).connection?.saveData || query.has('quality')) void boot(guess()) }
  if (document.readyState === 'complete') setTimeout(go, 60); else addEventListener('load', () => setTimeout(go, 60))
  startLive((load) => engine?.setLoad(load))
}

function startLive(onLoad: (load: number) => void) {
  const box = $<HTMLElement>('.live')
  if (!box) return
  const cores = $<HTMLElement>('.cores', box)!
  const put = (k: string, v: string) => { $(`[data-live="${k}"]`, box)!.textContent = v }
  const pct = (v: number) => `${nf.format(Math.round(v * 100))}%`
  let source: EventSource | null = null
  const open = () => {
    source ??= new EventSource('/api/live')
    source.onmessage = (e) => {
      const s = JSON.parse(e.data) as { cpu: number[]; mem: number; loop: number; rps: number; viewers: number; up: number }
      const cpu = s.cpu.reduce((a, b) => a + b, 0) / s.cpu.length
      while (cores.children.length < s.cpu.length) cores.append(document.createElement('i'))
      s.cpu.forEach((v, i) => (cores.children[i] as HTMLElement).style.setProperty('--v', String(Math.max(0.03, v))))
      put('cpu', pct(cpu)); put('mem', pct(s.mem)); put('loop', `${s.loop.toLocaleString('en-US', { maximumFractionDigits: 1 })} ms`)
      put('rps', nf.format(s.rps)); put('viewers', nf.format(s.viewers)); put('up', s.up > 172800 ? `${nf.format(Math.floor(s.up / 86400))} days` : `${nf.format(Math.floor(s.up / 3600))} h`)
      box.hidden = false
      onLoad(cpu)
    }
  }
  const close = () => { source?.close(); source = null }
  // Bağlantı yalnızca sunucu bölümü yakındayken ve sekme görünürken açık kalır.
  let near = false
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near && !document.hidden) open(); else close() }, { rootMargin: '80% 0px' }).observe(box.closest('.stage')!)
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); else if (near) open() })
}
