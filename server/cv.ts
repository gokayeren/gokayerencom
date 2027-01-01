// CV düzenleyici: yalnızca admin oturumuyla açılır, veri şifreli saklanır. Bu depo herkese açıktır; buraya kişisel bilgi yazılmaz.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Session } from './auth.ts'
import { all, one, run } from './db.ts'
import { html, json } from './html.ts'
import { assets } from './pages.ts'
import { seal, unseal } from './vault.ts'

const lists: Record<string, string[]> = { contact: ['k', 'v'], skills: ['a', 't'], it: ['t', 'd'], services: ['t', 'd'], exp: ['r', 'o', 'p', 'y', 'b'], projects: ['n', 'w', 't'], extras: ['k', 'v'] }
const text = (v: unknown, max = 6000) => (typeof v === 'string' ? v.slice(0, max) : '')
const within = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d)
/** Yalnızca bilinen alanlar saklanır. */
export function clean(o: any) {
  const photo = text(o?.photoData, 1_500_000)
  return {
    name: text(o?.name, 200), title: text(o?.title, 300), tagline: text(o?.tagline, 300), profile: text(o?.profile),
    photoData: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(photo) ? photo : '',
    photoX: within(o?.photoX, 0, 100, 50), photoY: within(o?.photoY, 0, 100, 50), photoZ: within(o?.photoZ, 1, 3, 1),
    ...Object.fromEntries(Object.entries(lists).map(([k, f]) => [k, (Array.isArray(o?.[k]) ? o[k] : []).slice(0, 60).map((x: any) => Object.fromEntries(f.map((n) => [n, text(x?.[n])])))])),
  }
}

type Row = { id: number; rev: number; started: number; saved: number; data: string }
const latest = () => one<Row>('SELECT * FROM cv ORDER BY rev DESC LIMIT 1')
const open = (r?: Row) => (r ? JSON.parse(unseal(r.data, 'cv')) : clean({}))
/** On dakikadan eski kaydın üstüne yazılmaz, yeni sürüm açılır; son 40 sürüm geri alınabilir. */
function store(data: object, fresh: boolean) {
  const last = latest(), now = Date.now(), rev = (last?.rev ?? 0) + 1, body = seal(JSON.stringify(data), 'cv')
  if (last && !fresh && now - last.started < 600_000) run('UPDATE cv SET rev = ?, saved = ?, data = ? WHERE id = ?', rev, now, body, last.id)
  else run('INSERT INTO cv(rev, started, saved, data) VALUES(?, ?, ?, ?)', rev, now, now, body)
  run('DELETE FROM cv WHERE id NOT IN (SELECT id FROM cv ORDER BY rev DESC LIMIT 40)')
  return rev
}

export function cv(app: FastifyInstance, me: (req: FastifyRequest) => Session) {
  app.get('/cv', async (req, reply: FastifyReply) => {
    const row = latest()
    return reply.type('text/html; charset=utf-8').send('<!doctype html>\n' + html`<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>CV</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${assets.cvCss}"><script type="module" src="${assets.cvJs}"></script></head><body data-v="ed">
<header><div><h1>CV</h1><div class="st" id="st" role="status">Loading</div></div><div class="bar">
<button class="view" id="vEd" type="button">Edit</button><button class="view" id="vPv" type="button">Preview</button>
<button id="undo" type="button">Undo</button><button id="old" type="button">Earlier versions</button><button id="upJson" type="button">Import</button><button id="dlJson" type="button">Export data</button>
<button id="dlDoc" type="button">Word</button><button id="dlHtml" type="button">HTML</button><button id="dlPdf" type="button" class="pri">PDF</button>
<a class="btn" href="/admin">Admin</a><form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${me(req).csrf}"><button>Sign out</button></form></div></header>
<main><section id="ed" aria-label="Editor"></section><section id="pv" aria-label="Preview"><div class="scaler"><div class="cv" id="cv" lang="tr"></div></div></section></main>
<div id="dlg" role="status"></div><dialog id="past"><h2>Earlier versions</h2><div id="list"></div><form method="dialog"><button>Close</button></form></dialog>
<input type="file" id="jsFile" accept="application/json,.json" hidden><input type="file" id="phFile" accept="image/png,image/jpeg,image/webp" hidden>
<script type="application/json" id="data">${json({ csrf: me(req).csrf, rev: row?.rev ?? 0, data: open(row) })}</script></body></html>`)
  })
  app.get('/cv/state', async (req) => ({ csrf: me(req).csrf, rev: latest()?.rev ?? 0 }))
  app.get('/cv/versions', async () => all<Row>('SELECT id, saved FROM cv ORDER BY rev DESC'))
  app.get('/cv/versions/:id', async (req, reply) => {
    const row = one<Row>('SELECT * FROM cv WHERE id = ?', Number((req.params as any).id))
    return row ? open(row) : reply.code(404).send({})
  })
  app.post('/cv', { bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const b = req.body as any, rev = latest()?.rev ?? 0
    if (typeof b.data?.name !== 'string') return reply.code(400).send({})
    // Başka bir cihaz bu arada kaydettiyse sessizce üstüne yazılmaz.
    if (b.base !== rev && !b.force) return reply.code(409).send({ rev })
    return { rev: store(clean(b.data), !!b.force) }
  })
}
