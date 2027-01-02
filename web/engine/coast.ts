// Sahil turu: CPIG'in kendi motoru. Tur her cihazda çekilmiş filmiyle anında açılır; güçlü kartta canlı motor
// hazır olunca aynı yerden devralır, yavaş kalırsa film geri gelir.
import { file, sizeFor, type Tier } from './common.ts'

type View = {
  /** Görünürlük, 0..1 */ show(v: number): void
  /** Tur ilerlemesi, 0..1 */ travel(p: number): void
  point(x: number, y: number): void
  /** Telefonun eğimi, -1..1 */ tilt(x: number, y: number): void
  frame(dt: number): void
  run(on: boolean): void
  /** Yerini canlı motora bırakırken söner */ leave?(): void
  resize(w: number, h: number): void
  dispose(): void
  fps: number
}
export type Coast = View & { live: boolean }
type Options = { tier: Tier; beside: HTMLElement; at: number; /** Turun başladığı saat */ start: number }
type Live = Options & { onWeak: () => void }

export function openCoast(o: Options): Coast {
  let view: View = film(o), real: View | null = null, seen = 0, at = o.at, on = false, gone = false
  if (o.tier.level === 'high' && 'OffscreenCanvas' in window && 'transferControlToOffscreen' in HTMLCanvasElement.prototype) {
    const onWeak = () => { if (gone) return; real = null; view = film({ ...o, at }); view.show(seen) }
    live({ ...o, onWeak }).then((l) => {
      if (gone) return l.dispose()
      const old = view
      view = real = l
      l.resize(o.beside.clientWidth, o.beside.clientHeight); l.travel(at); l.show(seen); l.run(on)
      // Film canlı sahnenin üstünde söner; kamera aynı yerdedir.
      setTimeout(() => { old.leave?.(); setTimeout(old.dispose, 700) }, 250)
    }).catch((e) => console.warn('Live coast unavailable', e))
  }
  return {
    get live() { return !!real }, get fps() { return view.fps },
    show(v) { seen = v; view.show(v) }, travel(p) { at = p; view.travel(p) }, point: (x, y) => view.point(x, y), tilt: (x, y) => view.tilt(x, y),
    frame: (dt) => view.frame(dt), run(v) { on = v; view.run(v) }, resize: (w, h) => view.resize(w, h),
    dispose() { gone = true; view.dispose() },
  }
}

function live(o: Live) {
  return new Promise<View>((done, fail) => {
    const canvas = document.createElement('canvas'), w = o.beside.clientWidth, h = o.beside.clientHeight
    canvas.className = 'coast'
    o.beside.after(canvas)
    const worker = new Worker(new URL('../coast/coast.js', import.meta.url), { type: 'module' })
    let scale = 1, width = w, height = h, slow = 0, running = false, sent = -1, up = false
    const dpr = () => sizeFor(o.tier, width, height) * scale
    const close = () => { worker.terminate(); canvas.remove() }
    const coast: View = {
      fps: 0,
      show(v) { canvas.style.opacity = String(v); canvas.style.visibility = v > 0 ? 'visible' : 'hidden' },
      travel(p) { if (Math.abs(p - sent) > 0.0004) worker.postMessage({ type: 'travel', at: (sent = p) }) },
      point: (x, y) => worker.postMessage({ type: 'point', x, y: -y }),
      tilt(x, y) { if (x || y) coast.point(x, y) },
      frame() {},
      run(on) { if (on !== running) { running = on; slow = 0; worker.postMessage({ type: 'run', on }) } },
      resize(a, b) { width = a; height = b; worker.postMessage({ type: 'size', w: a, h: b, dpr: dpr() }) },
      dispose: close,
    }
    worker.onerror = (e) => { e.preventDefault(); close(); if (up) o.onWeak(); else fail(new Error(e.message)) }
    worker.onmessage = ({ data: m }) => {
      if (m.type === 'ready') { up = true; done(coast) }
      if (m.type === 'failed') { close(); if (up) o.onWeak(); else fail(new Error(m.reason)) }
      if (m.type === 'fps') {
        coast.fps = m.fps
        slow = m.fps < 42 ? slow + 1 : 0
        if (slow < 3) return
        slow = 0
        if (scale > 0.6) { scale -= 0.17; worker.postMessage({ type: 'size', w: width, h: height, dpr: dpr() }) } else { close(); o.onWeak() }
      }
    }
    const screen = canvas.transferControlToOffscreen()
    worker.postMessage({ type: 'init', canvas: screen, data: '/coast/', w, h, dpr: dpr(), at: o.at, start: o.start * 60 }, [screen])
  })
}

/** Film kaydırmayla, canlı kameranın yumuşaklığında ileri geri sarılır; sık anahtar kareli olduğu için her kareye anında gidilir. */
function film(o: Options): View {
  const video = document.createElement('video'), tall = o.beside.clientWidth < o.beside.clientHeight
  video.className = 'coast'
  video.muted = video.playsInline = true
  video.preload = 'none'
  video.poster = file(`/coast/tour-${tall ? 'tall' : 'wide'}.webp`)
  video.src = file(`/coast/tour-${tall ? 'tall' : 'wide'}.mp4`)
  o.beside.after(video)
  let goal = o.at, at = o.at, zoom = 0
  const seek = () => {
    const end = video.duration
    if (!end || video.seeking) return
    const t = at * (end - 0.05)
    if (Math.abs(t - video.currentTime) > 0.02) video.currentTime = t
  }
  video.addEventListener('loadeddata', seek)
  let asked = false
  return {
    fps: 60,
    show(v) { if (v > 0 && !asked) { asked = true; video.preload = 'auto'; video.load() } video.style.opacity = String(v); video.style.visibility = v > 0 ? 'visible' : 'hidden' },
    travel(p) { goal = p },
    point() {},
    // Film eğimle kayar; kenarı görünmesin diye ilk eğimle birlikte yavaşça biraz büyür.
    tilt(x, y) {
      if (!zoom && !x && !y) return
      zoom += (0.08 - zoom) * 0.06
      video.style.transform = `translate(${(-x * zoom * 50).toFixed(3)}%, ${(y * zoom * 50).toFixed(3)}%) scale(${(1 + zoom).toFixed(4)})`
    },
    frame(dt) { at += (goal - at) * (1 - Math.exp(-dt * 2.6)); seek() },
    run() {}, resize() {},
    leave() { video.classList.add('leaving'); video.style.opacity = '0'; video.style.visibility = 'hidden' },
    dispose() { video.removeAttribute('src'); video.load(); video.remove() },
  }
}
