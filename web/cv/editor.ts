// CV düzenleyici. Veri sunucudan sayfayla gelir ve yalnızca oraya kaydedilir; tarayıcıda kopyası kalmaz.
export {}
type Item = Record<string, string>
type Cv = { name: string; title: string; tagline: string; profile: string; photoData: string; photoX: number; photoY: number; photoZ: number; [list: string]: any }
type List = { label: string; row?: boolean; fields: [key: string, label: string, long?: boolean][] }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const first = JSON.parse($('data').textContent!) as { csrf: string; rev: number; data: Cv }
const blank: Cv = { name: '', title: '', tagline: '', profile: '', photoData: '', photoX: 50, photoY: 50, photoZ: 1, contact: [], skills: [], it: [], services: [], exp: [], projects: [], extras: [] }
const lists: Record<string, List> = {
  contact: { label: 'Contact', row: true, fields: [['k', 'Label'], ['v', 'Value']] },
  it: { label: 'IT skills', fields: [['t', 'Skill'], ['d', 'Description', true]] },
  exp: { label: 'Experience', fields: [['r', 'Role'], ['o', 'Company'], ['p', 'City'], ['y', 'Years'], ['b', 'Duties (one per line)', true]] },
  skills: { label: 'Expertise', fields: [['a', 'Area'], ['t', 'Tools', true]] },
  services: { label: 'Services', fields: [['t', 'Service'], ['d', 'Description', true]] },
  projects: { label: 'Projects', fields: [['n', 'Project'], ['w', 'What it does', true], ['t', 'Technology']] },
  extras: { label: 'Languages, education and more', row: true, fields: [['k', 'Label'], ['v', 'Value']] },
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const norm = (o: any): Cv => {
  const r = structuredClone(blank)
  for (const k in blank) if (o && typeof o[k] === typeof blank[k] && Array.isArray(o[k]) === Array.isArray(blank[k])) r[k] = structuredClone(o[k])
  return r
}
let S = norm(first.data)
const past: string[] = []
const status = (t: string) => { $('st').textContent = t }
let toastTimer = 0
const toast = (t: string) => { const d = $('dlg'); d.textContent = t; d.style.display = 'block'; clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { d.style.display = 'none' }, 4000) }

// ---- Kayıt
let { csrf, rev } = first, dirty = false, saving = false, force = false, timer = 0
const when = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const later = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => void save(), ms) }
async function save(retried = false): Promise<void> {
  if (saving || !dirty) return
  saving = true; dirty = false; status('Saving')
  let code = 0
  try {
    const r = await fetch('/admin/cv', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ csrf, base: rev, force, data: S }) })
    code = r.status
    if (r.ok) { rev = (await r.json()).rev; force = false }
  } catch { /* bağlantı yok: aşağıda yeniden denenir */ }
  saving = false
  if (code === 200) { status(`Saved ${when()}`); if (dirty) later(300); return }
  dirty = true
  if (code === 409) {
    // İptal: buradaki metin kalır ve yeni sürüm olarak yazılır; öbür sürüm geçmişte durur.
    if (confirm('This CV was changed on another device. Load that version? Cancel keeps the text on this screen.')) { dirty = false; location.reload() } else { force = true; later(0) }
    return
  }
  if (code === 403 && !retried) {
    // Başka sekmede yeniden giriş yapılmış: yeni oturumun anahtarı alınır.
    const s = await fetch('/admin/cv/state').then((r) => (r.ok ? r.json() : null)).catch(() => null)
    if (s) { csrf = s.csrf; return save(true) }
  }
  if (code === 401 || code === 403 || code === 404) { status('Not saved: signed out'); toast('You were signed out. Sign in again in a new tab; this page will then save by itself.') }
  else status(code ? 'Not saved' : 'Not saved: no connection')
  later(8000)
}
addEventListener('beforeunload', (e) => { if (dirty || saving) e.preventDefault() })

// ---- Önizleme. Başlıklar Türkçedir: CV Türkçe yazılır.
const points = (t: string) => { const a = t.split('\n').map((s) => s.trim()).filter(Boolean); return a.length ? `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '' }
const items = (a: Item[]) => { const f = a.filter((x) => x.t); return f.length ? `<ul class="sv">${f.map((x) => `<li><b>${esc(x.t)}${x.d ? ':' : ''}</b> ${esc(x.d)}</li>`).join('')}</ul>` : '' }
const paragraphs = (t: string) => t.split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('')
// Kadraj: konum yüzde, yakınlaştırma kat olarak saklanır; düzenleyici, önizleme, HTML ve PDF aynı stili kullanır.
const photoStyle = () => `object-position:${S.photoX}% ${S.photoY}%;transform:scale(${S.photoZ});transform-origin:${S.photoX}% ${S.photoY}%`
/** inline: indirilen dosya için. Sitede güvenlik kuralı satır içi stili kapatır, kadrajı syncPhoto verir. */
const photo = (inline = false) => `<img src="${esc(S.photoData)}" alt="Fotoğraf" draggable="false"${inline ? ` style="${photoStyle()}"` : ''}>`
function render(inline = false) {
  const dl = (a: Item[]) => a.filter((x) => x.v).map((x) => `<dt>${esc(x.k)}</dt><dd>${esc(x.v)}</dd>`).join('')
  const sec = (h: string, b: string) => (b ? `<h3>${h}</h3>${b}` : '')
  return `<aside>${S.photoData ? `<div class="pic crop">${photo(inline)}</div>` : ''}
    ${sec('İletişim', S.contact.some((x: Item) => x.v) ? `<dl>${dl(S.contact)}</dl>` : '')}
    ${sec('Uzmanlık', S.skills.filter((x: Item) => x.a || x.t).map((x: Item) => `<div class="sk"><b>${esc(x.a)}</b><span>${esc(x.t)}</span></div>`).join(''))}
    ${sec('Ek bilgiler', S.extras.some((x: Item) => x.v) ? `<dl>${dl(S.extras)}</dl>` : '')}</aside>
  <div class="mainc"><h2 class="nm">${esc(S.name)}</h2><div class="tt">${esc(S.title)}</div><p class="tg">${esc(S.tagline)}</p>
    ${sec('Profil', paragraphs(S.profile))}
    ${sec('Bilgi işlem uzmanlığı', items(S.it))}
    ${sec('Deneyim', S.exp.filter((x: Item) => x.r || x.o).map((x: Item) => `<div class="job"><div class="h"><b>${esc(x.r)}</b><span class="y">${esc(x.y)}</span></div><div class="o">${esc([x.o, x.p].filter(Boolean).join(' · '))}</div>${points(x.b)}</div>`).join(''))}
    ${sec('Otellere sunduğum hizmetler', items(S.services))}
    ${sec('Kendi geliştirdiğim sistemler', S.projects.filter((x: Item) => x.n).map((x: Item) => `<div class="pr"><b>${esc(x.n)}</b> — ${esc(x.w)}<div class="tc">${esc(x.t)}</div></div>`).join(''))}</div>`
}
const draw = () => { $('cv').innerHTML = render(); syncPhoto() }

// ---- Fotoğraf
/** Görselin çerçeveden taşan payı (px); pay yoksa o yönde kaydırılacak yer yoktur. */
function slack(box: Element) {
  const im = box.querySelector('img')!, w = im.naturalWidth, h = im.naturalHeight
  if (!w) return { x: 0, y: 0 }
  const d = box.clientWidth || 150, m = Math.min(w, h)
  return { x: d * (w / m * S.photoZ - 1), y: d * (h / m * S.photoZ - 1) }
}
function syncPhoto() {
  for (const im of document.querySelectorAll<HTMLImageElement>('.crop img')) im.style.cssText = photoStyle()
  const box = document.querySelector('#ed .crop')
  if (!box) return
  const room = slack(box)
  for (const k of ['photoX', 'photoY', 'photoZ']) { const el = $<HTMLInputElement>(`f-${k}`); el.value = String(S[k]); if (k !== 'photoZ') el.disabled = room[k === 'photoX' ? 'x' : 'y'] < 1 }
}
const setPhoto = (data: string) => { S.photoData = data; S.photoX = S.photoY = 50; S.photoZ = 1 }
// Hem düzenleyicideki hem önizlemedeki fotoğraf sürüklenebilir.
document.addEventListener('pointerdown', (e) => {
  const box = (e.target as Element).closest?.('.crop')
  if (!box || e.button) return
  e.preventDefault(); remember()
  let x = e.clientX, y = e.clientY, moved = false
  const lim = (v: number) => Math.min(100, Math.max(0, v)), stop = new AbortController()
  addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== e.pointerId) return
    const room = slack(box), dx = ev.clientX - x, dy = ev.clientY - y
    x = ev.clientX; y = ev.clientY
    if (room.x >= 1) S.photoX = lim(S.photoX - dx / room.x * 100)
    if (room.y >= 1) S.photoY = lim(S.photoY - dy / room.y * 100)
    moved = true; syncPhoto()
  }, { signal: stop.signal })
  const end = (ev: PointerEvent) => { if (ev.pointerId !== e.pointerId) return; stop.abort(); if (moved) changed(); else past.pop() }
  addEventListener('pointerup', end, { signal: stop.signal }); addEventListener('pointercancel', end, { signal: stop.signal })
})
document.addEventListener('load', (e) => { if ((e.target as Element).closest?.('#ed .crop')) syncPhoto() }, true)
$('phFile').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement, f = input.files?.[0]
  input.value = ''
  if (!f) return
  try {
    const img = await createImageBitmap(f), s = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas')
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    remember(); setPhoto(c.toDataURL('image/jpeg', 0.88)); changed(true)
  } catch { toast('This image could not be opened.') }
})

// ---- Form
const field = (path: (string | number)[], label: string, value: string, long?: boolean) => {
  const id = `f-${path.join('-')}`, at = `id="${id}" data-p="${path.join('.')}"`
  return `<label for="${id}">${esc(label)}${long ? `<textarea ${at} rows="3">${esc(value)}</textarea>` : `<input ${at} value="${esc(value)}">`}</label>`
}
const range = (k: string, label: string, min: number, max: number, step: number) => `<label for="f-${k}">${label}<input type="range" id="f-${k}" data-p="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}"></label>`
function form() {
  const opened = [...document.querySelectorAll<HTMLElement>('#ed details[open]')].map((d) => d.dataset.s)
  const section = (key: string, title: string, body: string) => `<details data-s="${key}"${(opened.length ? opened.includes(key) : key === 'head') ? ' open' : ''}><summary>${title}</summary><div class="in">${body}</div></details>`
  const has = !!S.photoData
  $('ed').innerHTML = section('head', 'Heading and photo', `<div class="ph">${has ? `<div class="crop">${photo()}</div><div class="pos">${range('photoZ', 'Zoom', 1, 3, 0.01)}${range('photoY', 'Up and down', 0, 100, 1)}${range('photoX', 'Left and right', 0, 100, 1)}</div>` : ''}<button type="button" id="phBtn">${has ? 'Change photo' : 'Add photo'}</button>${has ? '<button type="button" id="phMid">Centre</button><button type="button" id="phDel">Remove</button>' : ''}</div>
    <p class="hint">${has ? 'Drag the photo to place it. If it does not move, zoom in first.' : 'JPEG, PNG or WebP. A square or upright portrait works best.'}</p>${field(['name'], 'Name', S.name)}${field(['title'], 'Title', S.title)}${field(['tagline'], 'Line below the title', S.tagline)}`)
    + section('profile', 'Profile', field(['profile'], 'Summary (leave an empty line between paragraphs)', S.profile, true))
    + Object.entries(lists).map(([k, l]) => section(k, `${l.label} (${S[k].length})`, S[k].map((it: Item, i: number) => {
      const fields = l.fields.map(([f, label, long]) => field([k, i, f], label, it[f], long)).join(''), b = (a: string, text: string, label: string) => `<button type="button" data-a="${a}" data-k="${k}" data-i="${i}" aria-label="${label}">${text}</button>`
      return `<div class="item">${l.row ? `<div class="row">${fields}</div>` : fields}<div class="ctl">${b('up', '↑', 'Move up')}${b('down', '↓', 'Move down')}${b('remove', 'Remove', 'Remove')}</div></div>`
    }).join('') + `<button type="button" class="add" data-a="add" data-k="${k}">Add</button>`)).join('')
}
const remember = () => { past.push(JSON.stringify(S)); if (past.length > 60) past.shift() }
function changed(rebuild = false) { if (rebuild) form(); draw(); dirty = true; status('Editing'); later(800) }

let typing = 0
$('ed').addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement, p = el.dataset.p?.split('.')
  if (!p) return
  if (!typing) remember()
  clearTimeout(typing); typing = window.setTimeout(() => { typing = 0 }, 1200)
  if (p.length === 1) S[p[0]] = el.type === 'range' ? Number(el.value) : el.value
  else S[p[0]][Number(p[1])][p[2]] = el.value
  changed()
})
$('ed').addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button')
  if (!b) return
  if (b.id === 'phBtn') return $('phFile').click()
  if (b.id === 'phDel') { remember(); setPhoto(''); return changed(true) }
  if (b.id === 'phMid') { remember(); setPhoto(S.photoData); return changed() }
  const { a, k } = b.dataset, i = Number(b.dataset.i)
  if (!a || !k) return
  remember()
  const list = S[k] as Item[]
  if (a === 'add') list.push(Object.fromEntries(lists[k].fields.map(([f]) => [f, ''])))
  if (a === 'remove') list.splice(i, 1)
  if (a === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]]
  if (a === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]]
  changed(true)
})
$('undo').onclick = () => { const p = past.pop(); if (!p) return toast('Nothing to undo.'); S = norm(JSON.parse(p)); changed(true) }
$('vEd').onclick = () => { document.body.dataset.v = 'ed' }
$('vPv').onclick = () => { document.body.dataset.v = 'pv' }

// ---- Eski sürümler
$('old').onclick = async () => {
  const rows = await fetch('/admin/cv/versions').then((r) => (r.ok ? r.json() : null)).catch(() => null) as { id: number; saved: number }[] | null
  if (!rows) return toast('The list could not be loaded.')
  $('list').replaceChildren(...rows.map((r) => {
    const b = document.createElement('button')
    b.type = 'button'; b.textContent = new Date(r.saved).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    b.onclick = async () => {
      const o = await fetch(`/admin/cv/versions/${r.id}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)
      if (!o) return toast('This version could not be loaded.')
      remember(); S = norm(o); changed(true); $<HTMLDialogElement>('past').close(); toast('Version restored. Undo brings the current text back.')
    }
    return b
  }))
  $<HTMLDialogElement>('past').showModal()
}

// ---- Dosyalar
const fileBase = () => `${(S.name || 'CV').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}-CV`
function download(name: string, type: string, body: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
/** İndirilen HTML, sayfanın kendi CV ve yazdırma kurallarını taşır. */
function sheet() {
  const own = (rules: CSSRuleList) => [...rules].filter((r) => r instanceof CSSStyleRule && r.selectorText.startsWith('.cv') || r instanceof CSSPageRule).map((r) => r.cssText).join('\n')
  return [...document.styleSheets].map((s) => own(s.cssRules) + [...s.cssRules].filter((r): r is CSSMediaRule => r instanceof CSSMediaRule && r.media.mediaText === 'print').map((r) => `@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}${own(r.cssRules)}}`).join('')).join('').replace(/var\(--acc\)/g, '#ff5a3c')
}
const page = (css: string, body: string, head = '') => `\ufeff<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${esc(fileBase())}</title>${head}<style>*{box-sizing:border-box}body{margin:0;background:#fff}${css}</style></head><body>${body}</body></html>`
/** Word CSS kadrajını tanımaz; aynı kadraj kare görsel olarak kesilir. */
async function cropped() {
  if (!S.photoData) return ''
  const im = new Image(); im.src = S.photoData; await im.decode()
  const w = im.naturalWidth, h = im.naturalHeight, m = Math.min(w, h) / S.photoZ, c = document.createElement('canvas')
  c.width = c.height = 440
  c.getContext('2d')!.drawImage(im, (w - m) * S.photoX / 100, (h - m) * S.photoY / 100, m, m, 0, 0, 440, 440)
  return c.toDataURL('image/jpeg', 0.9)
}
function word(ph: string) {
  const c = '#ff5a3c', d = '#1b1424'
  const sec = (t: string, b: string) => (b ? `<h3 style="font-family:Arial;color:${d};font-size:14pt;border-bottom:2px solid ${c};margin:14pt 0 6pt">${t}</h3>${b}` : '')
  const rows = (a: Item[], k: string, v: string) => { const r = a.filter((x) => x[v]).map((x) => `<tr><td style="color:#666;padding:2pt 8pt 2pt 0;width:130pt;vertical-align:top">${esc(x[k])}</td><td>${esc(x[v])}</td></tr>`).join(''); return r && `<table>${r}</table>` }
  return `<div style="font-family:Arial;font-size:10.5pt;color:#1d1822"><table style="width:100%"><tr>${ph ? `<td style="width:120pt"><img src="${ph}" width="110" height="110"></td>` : ''}<td>
  <div style="font-size:26pt;font-weight:bold;color:${d}">${esc(S.name)}</div><div style="font-size:13pt;color:${c};font-weight:bold">${esc(S.title)}</div><div style="color:#666">${esc(S.tagline)}</div></td></tr></table>
  ${sec('İletişim', rows(S.contact, 'k', 'v'))}${sec('Profil', paragraphs(S.profile))}${sec('Bilgi işlem uzmanlığı', items(S.it))}${sec('Uzmanlık alanları', rows(S.skills, 'a', 't'))}
  ${sec('Deneyim', S.exp.filter((x: Item) => x.r || x.o).map((x: Item) => `<p style="margin:8pt 0 0"><b>${esc(x.r)}</b> — ${esc([x.o, x.p].filter(Boolean).join(', '))} <span style="color:#666">${esc(x.y)}</span></p>${points(x.b)}`).join(''))}
  ${sec('Otellere sunduğum hizmetler', items(S.services))}
  ${sec('Kendi geliştirdiğim sistemler', S.projects.filter((x: Item) => x.n).map((x: Item) => `<p><b>${esc(x.n)}</b> — ${esc(x.w)}<br><span style="color:${c}">${esc(x.t)}</span></p>`).join(''))}
  ${sec('Ek bilgiler', rows(S.extras, 'k', 'v'))}</div>`
}
// Metni seçilebilir gerçek PDF'i tarayıcı üretir; dosya adı sayfa başlığından gelir.
$('dlPdf').onclick = async () => {
  await document.fonts.ready
  const title = document.title
  addEventListener('afterprint', () => { document.title = title }, { once: true })
  document.title = fileBase()
  print()
}
$('dlHtml').onclick = () => download(`${fileBase()}.html`, 'text/html', page(sheet(), `<div class="cv">${render(true)}</div>`, '<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700&amp;family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">'))
$('dlDoc').onclick = async () => download(`${fileBase()}.doc`, 'application/msword', page('@page{size:A4;margin:1.6cm}', word(await cropped())))
$('dlJson').onclick = () => download('cv-data.json', 'application/json', JSON.stringify(S, null, 2))
$('upJson').onclick = () => $('jsFile').click()
$('jsFile').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement, f = input.files?.[0]
  input.value = ''
  if (!f) return
  try {
    const o = JSON.parse(await f.text())
    if (typeof o?.name !== 'string') throw 0
    remember(); S = norm(o); changed(true); toast('Imported.')
  } catch { toast('This is not a CV data file.') }
})

form(); draw(); status(rev ? 'Saved' : 'Empty. Import your data file or start typing.')
