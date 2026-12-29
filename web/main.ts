import './style.css'
import type { Engine, Level } from './engine/index.ts'

const $ = <T extends Element>(s: string, root: ParentNode = document) => root.querySelector<T>(s)
const menu = $<HTMLButtonElement>('.menu')!
const setMenu = (open: boolean) => { menu.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('menu-open', open) }
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'))
$('#menu')!.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) setMenu(false) })
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { setMenu(false); menu.focus() } })

const nf = new Intl.NumberFormat('tr-TR')
const canvas = $<HTMLCanvasElement>('.scene canvas')
if (canvas) startScene(canvas)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}))

function startScene(canvas: HTMLCanvasElement) {
  const query = new URLSearchParams(location.search)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const stages = [...document.querySelectorAll<HTMLElement>('[data-stop]')]
  let engine: Engine | null = null
  let marks: { top: number; bottom: number; stop: number }[] = []
  const links = new Map([...document.querySelectorAll<HTMLAnchorElement>('#menu a[href^="/#"]')].map((a) => [a.hash.slice(1), a]))

  const measure = () => { marks = stages.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, stop: Number(e.dataset.stop) } }); travel() }
  /** Kaydırmanın dünyadaki karşılığı. Ekrana henüz girmemiş sahneler hesaba katılmaz. */
  const position = () => {
    let s = 0
    for (const m of marks) { const seen = (scrollY + innerHeight - m.top) / innerHeight; if (m.stop > 0 && seen > 0) s = m.stop - 1 + Math.min(1, seen) }
    return s
  }
  // Kamera, yeni sahne ekrana girerken yol alır; içerik okunurken yerinde bekler.
  function travel() {
    const y = scrollY, h = innerHeight, s = position()
    engine?.travel(s)
    engine?.setIdle(!marks.some((m) => m.top < y + h - 40 && m.bottom > y + 40))
    const here = stages[Math.round(s)]?.closest('[id]')?.id
    for (const [id, a] of links) if (id === here && y > 40) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current')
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

  const levels: Level[] = ['hafif', 'orta', 'yuksek']
  const guess = (): Level => {
    const asked = query.get('kalite') as Level
    if (levels.includes(asked)) return asked
    const saved = localStorage.getItem('kalite') as Level
    if (levels.includes(saved)) return saved
    const memory = (navigator as any).deviceMemory ?? 8, cores = navigator.hardwareConcurrency ?? 4
    if (matchMedia('(pointer: coarse)').matches) return memory >= 6 && cores >= 8 ? 'orta' : 'hafif'
    const gl = document.createElement('canvas').getContext('webgl2')
    const name = String(gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? 0x1f01) ?? '')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    if (!gl || /swiftshader|llvmpipe|software|basic render|u?hd graphics/i.test(name)) return 'hafif'
    return /nvidia|geforce|rtx|radeon rx|radeon pro|apple m/i.test(name) && cores >= 8 ? 'yuksek' : 'orta'
  }

  let webgl = query.get('arayuz') === 'webgl'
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
    try { e = await Engine.create(canvas, level, still, webgl) } catch (error) {
      if (webgl) { console.warn('3D sahne açılamadı', error); return }
      webgl = true
      return reboot(level)
    }
    engine = e
    e.onStats = showStats
    let losses = 0
    e.onLost = () => { if (losses++ || (webgl && level === 'hafif')) return; const lower = webgl ? 'hafif' : level; webgl = true; reboot(lower) }
    // En düşük çözünürlük de yetmezse bir alt seviye kalıcı olarak seçilir ve sahne yeniden kurulur.
    e.onSlow = () => {
      const lower = levels[levels.indexOf(level) - 1]
      if (!lower || query.has('kalite')) { e.onSlow = undefined; return }
      localStorage.setItem('kalite', lower)
      reboot(lower)
    }
    measure(); e.jump(position()); travel()
    apply()
    document.body.classList.add('scene-on')
    if (panel) panel.hidden = false
    if (!document.hidden) e.start()
  }

  const panel = $<HTMLFormElement>('.console')
  const stat = (k: string, v: string) => { const el = $(`[data-stat="${k}"]`); if (el) el.textContent = v }
  const showStats = (s: import('./engine/index.ts').Stats) => {
    stat('fps', nf.format(Math.round(s.fps))); stat('triangles', nf.format(Math.round(s.triangles))); stat('particles', nf.format(s.particles)); stat('backend', s.backend)
  }
  let hour: number | null = null
  const apply = () => {
    if (!panel || !engine) return
    const f = new FormData(panel)
    engine.setStage(Number(f.get('stage'))); engine.setMist(Number(f.get('mist'))); engine.setHour(hour)
    ;(panel.elements.namedItem('fog') as HTMLOutputElement).value = Number(f.get('mist')).toFixed(1).replace('.', ',')
    ;(panel.elements.namedItem('clock') as HTMLOutputElement).value = hour === null ? 'Otomatik' : `${String(Math.floor(hour) % 24).padStart(2, '0')}.${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
  }
  panel?.addEventListener('submit', (e) => e.preventDefault())
  panel?.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.name === 'hour') hour = Number(t.value); apply() })

  addEventListener('pointermove', (e) => engine?.point((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), { passive: true })
  document.addEventListener('pointerleave', () => engine?.leave())
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') engine?.leave() })
  document.addEventListener('visibilitychange', () => (document.hidden ? engine?.stop() : engine?.start()))

  // Önce sayfa okunur hâle gelir, 3D sonra yüklenir. Veri tasarrufu açıksa sabit görüntü kalır.
  const go = () => { if (!(navigator as any).connection?.saveData || query.has('kalite')) void boot(guess()) }
  if (document.readyState === 'complete') setTimeout(go, 60); else addEventListener('load', () => setTimeout(go, 60))
  startLive((load) => engine?.setLoad(load))
}

function startLive(onLoad: (load: number) => void) {
  const box = $<HTMLElement>('.live')
  if (!box) return
  const cores = $<HTMLElement>('.cores', box)!
  const put = (k: string, v: string) => { $(`[data-live="${k}"]`, box)!.textContent = v }
  const pct = (v: number) => `%${nf.format(Math.round(v * 100))}`
  let source: EventSource | null = null
  const open = () => {
    source ??= new EventSource('/api/canli')
    source.onmessage = (e) => {
      const s = JSON.parse(e.data) as { cpu: number[]; mem: number; loop: number; rps: number; viewers: number; up: number }
      const cpu = s.cpu.reduce((a, b) => a + b, 0) / s.cpu.length
      while (cores.children.length < s.cpu.length) cores.append(document.createElement('i'))
      s.cpu.forEach((v, i) => (cores.children[i] as HTMLElement).style.setProperty('--v', String(Math.max(0.03, v))))
      put('cpu', pct(cpu)); put('mem', pct(s.mem)); put('loop', `${s.loop.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ms`)
      put('rps', nf.format(s.rps)); put('viewers', nf.format(s.viewers)); put('up', s.up > 172800 ? `${nf.format(Math.floor(s.up / 86400))} gün` : `${nf.format(Math.floor(s.up / 3600))} saat`)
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
