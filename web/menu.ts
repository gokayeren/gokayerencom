// Menü: geniş ekranda üst çubuk, küçük ekranda başparmağın altındaki çubuk ve alttan açılan sahne kartları.
const $ = <T extends Element>(s: string, root: ParentNode = document) => root.querySelector<T>(s)
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const links = [...document.querySelectorAll<HTMLAnchorElement>('#menu a')]
const sheet = $<HTMLDialogElement>('#sheet')!, cards = [...sheet.querySelectorAll<HTMLAnchorElement>('a')]
const nav = $<HTMLElement>('.top nav')!, glide = $<HTMLElement>('.glide')!
const dock = $<HTMLElement>('.dock')!, opener = $<HTMLButtonElement>('.dock-open')!, label = $<HTMLElement>('.dock-name')!, next = $<HTMLButtonElement>('.dock-next')
const first = label.textContent!
const sections = links.filter((a) => a.hash).map((a) => document.getElementById(a.hash.slice(1))).filter((e) => e !== null)
const cardOf = (a: HTMLAnchorElement) => cards.find((c) => c.href === a.href)

let here: HTMLAnchorElement | null = null
/** Çizgiyi bulunulan bağlantının altına taşır. */
function align() {
  glide.style.opacity = here ? '1' : '0'
  if (here) glide.style.transform = `translateX(${here.offsetLeft}px) scaleX(${here.offsetWidth})`
}
function enter(a: HTMLAnchorElement | null) {
  here = a
  for (const l of [...links, ...cards]) if (l.getAttribute('aria-current') !== 'page') { if (a && l.href === a.href) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current') }
  align()
  label.textContent = a?.textContent ?? first
  if (!still) label.animate([{ opacity: 0, transform: 'translateY(.6em)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' })
  if (next) {
    const last = !!a && a.hash.slice(1) === sections.at(-1)?.id
    next.classList.toggle('up', last)
    next.setAttribute('aria-label', last ? 'Back to top' : 'Next section')
  }
}
/** Bulunulan bölümü ve içindeki ilerlemeyi gösterir. */
export function place(id: string | undefined) {
  const a = links.find((l) => l.hash && l.hash.slice(1) === id) ?? null
  if (a !== here) enter(a)
  let p = 0
  if (a) { const r = document.getElementById(id!)!.getBoundingClientRect(); p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight))) }
  for (const e of [nav, dock]) e.style.setProperty('--p', p.toFixed(3))
}

const fixed = links.find((a) => a.getAttribute('aria-current') === 'page')
if (fixed) { enter(fixed); for (const e of [nav, dock]) e.style.setProperty('--p', '1') }
new ResizeObserver(align).observe($('#menu')!)

next?.addEventListener('click', () => {
  const i = sections.findIndex((e) => e.id === here?.hash.slice(1))
  if (i === sections.length - 1) scrollTo({ top: 0 }); else sections[i + 1].scrollIntoView()
})

// Kartlar: dışına dokunmak, aşağı çekmek, Esc ve telefonun geri tuşu kapatır.
opener.addEventListener('click', () => { sheet.style.translate = ''; sheet.showModal(); opener.setAttribute('aria-expanded', 'true') })
sheet.addEventListener('close', () => opener.setAttribute('aria-expanded', 'false'))
sheet.addEventListener('click', (e) => { if (e.target === sheet || (e.target as Element).closest('a, .sheet-close')) sheet.close() })
matchMedia('(min-width: 861px)').addEventListener('change', (e) => { if (e.matches && sheet.open) sheet.close() })
let from: { x: number; y: number; t: number } | null = null, pull = 0
sheet.addEventListener('touchstart', (e) => { from = e.touches.length === 1 && sheet.scrollTop <= 0 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp } : null; pull = 0 }, { passive: true })
sheet.addEventListener('touchmove', (e) => {
  if (!from) return
  const y = e.touches[0].clientY - from.y
  // Yukarı veya yana başlayan hareket listeyi kaydırmaktır.
  if (!pull && (y <= 0 || Math.abs(e.touches[0].clientX - from.x) > y)) { from = null; return }
  pull = Math.max(0.01, y)
  e.preventDefault()
  sheet.classList.add('held'); sheet.style.translate = `0 ${pull}px`
}, { passive: false })
const release = (e: TouchEvent) => {
  if (!from || !pull) return
  const quick = pull / Math.max(1, e.timeStamp - from.t) > 0.5 && pull > 24
  from = null
  sheet.classList.remove('held'); sheet.style.translate = ''
  if (e.type === 'touchend' && (pull > 110 || quick)) sheet.close()
}
sheet.addEventListener('touchend', release)
sheet.addEventListener('touchcancel', release)

// Önizleme: farenin veya klavyenin üzerinde durduğu bölümün sahnesi ve kısa ayrıntıları.
const peek = $<HTMLElement>('.peek')!, picture = $<HTMLElement>('.peek-pic', peek)!, text = $<HTMLElement>('.peek-text', peek)!
/** Görseller sayfa açıldıktan sonra bir kez yüklenir ve hazır bekler; üzerine gelince indirme beklenmez. */
const pictures = new Map<HTMLAnchorElement, HTMLImageElement>()
function gather() {
  if (pictures.size) return
  for (const a of links) {
    const src = cardOf(a)?.querySelector('img')?.getAttribute('src')
    if (!src) continue
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.src = src
    pictures.set(a, img); picture.append(img)
  }
}
const wide = matchMedia('(min-width: 861px)')
const ready = () => { if (wide.matches && !(navigator as any).connection?.saveData) gather() }
if (document.readyState === 'complete') ready(); else addEventListener('load', ready)
wide.addEventListener('change', ready)
let shown: HTMLAnchorElement | null = null, leave = 0
function preview(a: HTMLAnchorElement) {
  clearTimeout(leave)
  const card = cardOf(a)
  if (!card || a === shown) return
  const cold = !shown
  shown = a
  gather()
  peek.classList.toggle('bare', !pictures.has(a))
  for (const [l, img] of pictures) img.classList.toggle('on', l === a)
  text.replaceChildren(...[...card.children].filter((e) => e.tagName !== 'IMG').map((e) => e.cloneNode(true)))
  const r = a.getBoundingClientRect(), w = peek.offsetWidth, edge = 16
  if (cold) { peek.style.transition = 'none' }
  peek.style.setProperty('--x', `${Math.min(document.documentElement.clientWidth - w - edge, Math.max(edge, r.left + r.width / 2 - w / 2))}px`)
  if (cold) { void peek.offsetWidth; peek.style.transition = '' }
  peek.classList.add('on')
}
const hide = () => { clearTimeout(leave); leave = window.setTimeout(() => { shown = null; peek.classList.remove('on') }, 120) }
for (const a of links) {
  a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') preview(a) })
  a.addEventListener('focus', () => { if (a.matches(':focus-visible')) preview(a) })
  a.addEventListener('blur', hide)
  a.addEventListener('click', hide)
}
$('#menu')!.addEventListener('pointerleave', hide)
addEventListener('keydown', (e) => { if (e.key === 'Escape') hide() })
