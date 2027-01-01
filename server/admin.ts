import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import qrcode from 'qrcode-generator'
import { clearLimit, doorFits, limited, login, matchTotp, newTotpSecret, readSession, same, saveTotp, type Session } from './auth.ts'
import { config } from './config.ts'
import { cv } from './cv.ts'
import { all, audit, one, run, setSetting, setting, type Entry, type Source } from './db.ts'
import { html, Raw } from './html.ts'
import { assertPublic, runNews, runSource } from './news.ts'
import { assets, date } from './pages.ts'

const cookie = config.secure ? '__Host-admin' : 'admin', door = config.secure ? '__Host-door' : 'door'
export const topics = ['3D', 'AI', 'Automation', 'Servers', 'Security']
const pending = new Map<string, string>()
type Form = Record<string, string>

const shell = (title: string, body: Raw, s?: Session, note = '') => '<!doctype html>\n' + html`<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${assets.admin}"></head><body>
${s ? html`<header><strong>Admin</strong><nav><a href="/admin/cv">CV</a><a href="/admin">Content</a><a href="/admin/sources">Sources</a><a href="/admin/settings">Settings</a><a href="/">Site</a></nav><form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${s.csrf}"><button>Sign out</button></form></header>` : ''}
<main><h1>${title}</h1>${note ? html`<p class="note" role="status">${note}</p>` : ''}${body}</main></body></html>`

const notes: Record<string, string> = {
  saved: 'Saved.', deleted: 'Deleted.', added: 'Added.', read: 'Sources read.', code: 'The code did not match.',
  address: 'Address not accepted. Use a public RSS or Atom address that starts with https.', missing: 'A title and text are required.',
}
const slugify = (s: string) => s.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c]!)
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'post'
const clock = (v: string) => { const n = Math.round(Number(v) * 60); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}` }
const pickTopic = (t: string) => (topics.includes(t) ? t : topics[0])
const options = (now?: string) => topics.map((t) => html`<option${t === now ? html` selected` : ''}>${t}</option>`)

export async function admin(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    // Gizli bağlantıyı açmamış tarayıcı için bu bölüm yoktur: yanıt, var olmayan herhangi bir adresle aynıdır.
    if (!doorFits(req.routeOptions.url === '/admin/open/:key' ? (req.params as Form).key : req.cookies[door])) return reply.callNotFound()
    ;(reply as any).secret = true
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow').header('referrer-policy', 'same-origin')
    // Değişiklik yalnızca bu siteden kabul edilir.
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== config.siteUrl) return reply.code(403).send('Invalid request origin')
  })
  const page = (reply: FastifyReply, body: string) => reply.type('text/html; charset=utf-8').send(body)
  const session = (req: FastifyRequest) => readSession(req.cookies[cookie])
  const note = (req: FastifyRequest) => notes[(req.query as Form).n] ?? ''

  app.get('/open/:key', async (req, reply) => {
    reply.setCookie(door, (req.params as Form).key, { path: '/', httpOnly: true, secure: config.secure, sameSite: 'lax', maxAge: 180 * 86400 })
    return reply.header('referrer-policy', 'no-referrer').redirect('/admin/cv', 303)
  })
  app.get('/login', async (req, reply) => {
    if (session(req)) return reply.redirect('/admin/cv')
    return page(reply, loginPage())
  })
  const loginPage = (error = '') => shell('Sign in', html`<form class="box" method="post" action="/admin/login">
<label>Username<input name="user" autocomplete="username" required autofocus></label>
<label>Password<input name="password" type="password" autocomplete="current-password" required></label>
${one('SELECT 1 FROM admin WHERE totp IS NOT NULL') ? html`<label>Verification code<input name="code" inputmode="numeric" autocomplete="one-time-code" required placeholder="6 digits from your app"></label>` : html`<p>First sign-in: the next page shows a QR code to pair your phone.</p>`}
<button>Sign in</button></form>`, undefined, error)

  app.post('/login', async (req, reply) => {
    const f = (req.body ?? {}) as Form
    const key = `login:${req.ip}`
    if (limited(key, 6, 15 * 60_000) || limited('login', 60, 15 * 60_000))
      return page(reply.code(429).header('retry-after', '900'), loginPage('Too many attempts. Try again in 15 minutes.'))
    const token = await login(String(f.user ?? '').slice(0, 80), String(f.password ?? '').slice(0, 200), String(f.code ?? '').slice(0, 10))
    if (!token) { audit('login-failed', req.ip); return page(reply.code(401), loginPage('Those details did not match.')) }
    clearLimit(key)
    audit('login', req.ip)
    reply.setCookie(cookie, token, { path: '/', httpOnly: true, secure: config.secure, sameSite: 'strict', maxAge: 12 * 3600 })
    return reply.redirect('/admin/cv', 303)
  })

  await app.register(async (inner) => {
    inner.decorateRequest('session', null as any)
    // Oturum, istek gövdesi okunmadan önce denetlenir.
    inner.addHook('onRequest', async (req, reply) => {
      const s = session(req)
      if (!s) return req.url.startsWith('/admin/cv/') || req.headers['content-type'] === 'application/json' ? reply.code(401).send({}) : reply.redirect('/admin/login', 303)
      // İki adımlı giriş kurulmadan hiçbir sayfa açılmaz.
      if (!s.totp && !['/admin/two-step', '/admin/logout'].includes(req.routeOptions.url ?? '')) return reply.redirect('/admin/two-step', 303)
      ;(req as any).session = s
    })
    inner.addHook('preHandler', async (req, reply) => {
      const s = me(req)
      if (req.method !== 'GET' && req.method !== 'HEAD' && !same(String((req.body as Form)?.csrf ?? ''), s.csrf)) return reply.code(403).send('The session could not be verified')
    })
    const me = (req: FastifyRequest) => (req as any).session as Session
    const token = (req: FastifyRequest) => html`<input type="hidden" name="csrf" value="${me(req).csrf}">`
    const id = (req: FastifyRequest) => Number((req.params as Form).id)
    cv(inner, me)

    inner.get('/', async (req, reply) => {
      const status = ['published', 'pending', 'hidden'].includes((req.query as Form).status) ? (req.query as Form).status : ''
      const rows = all<Entry>(`SELECT * FROM entry ${status ? 'WHERE status = ?' : ''} ORDER BY published DESC LIMIT 100`, ...(status ? [status] : []))
      const count = Object.fromEntries(all<{ status: string; n: number }>('SELECT status, COUNT(*) n FROM entry GROUP BY status').map((r) => [r.status, r.n]))
      return page(reply, shell('Content', html`<p class="tabs"><a href="/admin">All</a><a href="/admin?status=published">Published ${count.published ?? 0}</a><a href="/admin?status=pending">Pending ${count.pending ?? 0}</a><a href="/admin?status=hidden">Hidden ${count.hidden ?? 0}</a><a class="go" href="/admin/post/new">Add post</a></p>
<table><thead><tr><th>Title</th><th>Source</th><th>Date</th><th>Status</th></tr></thead><tbody>${rows.map((e) => html`<tr><td>${e.kind === 'post' ? html`<a href="/admin/post/${e.id}">${e.title}</a>` : html`<a href="${e.url}" rel="noopener noreferrer">${e.title}</a>`}</td><td>${e.source_name ?? 'Post'}</td><td>${date(e.published)}</td>
<td><form method="post" action="/admin/entry/${e.id}">${token(req)}<select name="status" aria-label="Status">${[['published', 'Published'], ['pending', 'Pending'], ['hidden', 'Hidden']].map(([v, t]) => html`<option value="${v}"${v === e.status ? html` selected` : ''}>${t}</option>`)}</select><button>Apply</button></form></td></tr>`)}</tbody></table>`, me(req), note(req)))
    })
    inner.post('/entry/:id', async (req, reply) => {
      const status = (req.body as Form).status
      if (['published', 'pending', 'hidden'].includes(status)) { run('UPDATE entry SET status = ? WHERE id = ?', status, id(req)); audit('status', `${id(req)} ${status}`) }
      return reply.redirect('/admin?n=saved', 303)
    })

    inner.get('/post/:id', async (req, reply) => {
      const raw = (req.params as Form).id
      const e = raw === 'new' ? undefined : one<Entry>(`SELECT * FROM entry WHERE id = ? AND kind = 'post'`, Number(raw))
      if (raw !== 'new' && !e) return reply.callNotFound()
      return page(reply, shell(e ? 'Edit post' : 'New post', html`<form class="box wide" method="post" action="/admin/post/${raw}">${token(req)}
<label>Title<input name="title" maxlength="160" required value="${e?.title}"></label><label>Summary<input name="summary" maxlength="200" value="${e?.summary}"></label>
<label>Topic<select name="topic">${options(e?.topic)}</select></label>
<label>Text<textarea name="body" rows="16" required>${e?.body}</textarea></label><p>Format: ## heading, - list, **bold**, [link](https://address)</p>
<label>Status<select name="status"><option value="hidden">Draft</option><option value="published"${e?.status === 'published' ? html` selected` : ''}>Published</option></select></label><button>Save</button></form>
${e ? html`<form method="post" action="/admin/post/${e.id}/delete">${token(req)}<button class="danger">Delete this post permanently</button></form>` : ''}`, me(req), note(req)))
    })
    inner.post('/post/:id', async (req, reply) => {
      const raw = (req.params as Form).id, f = req.body as Form
      const title = f.title?.trim().slice(0, 160), body = f.body?.trim().slice(0, 100_000)
      if (!title || !body) return reply.redirect(`/admin/post/${encodeURIComponent(raw)}?n=missing`, 303)
      const status = f.status === 'published' ? 'published' : 'hidden'
      if (raw === 'new') {
        const base = slugify(title)
        let slug = base
        for (let n = 2; one('SELECT 1 FROM entry WHERE slug = ?', slug); n++) slug = `${base}-${n}`
        run(`INSERT INTO entry(kind, slug, title, summary, body, topic, lang, status, published, created) VALUES('post', ?, ?, ?, ?, ?, 'en', ?, ?, ?)`,
          slug, title, (f.summary ?? '').slice(0, 200), body, pickTopic(f.topic), status, Date.now(), Date.now())
      } else run(`UPDATE entry SET title = ?, summary = ?, body = ?, topic = ?, status = ? WHERE id = ? AND kind = 'post'`, title, (f.summary ?? '').slice(0, 200), body, pickTopic(f.topic), status, Number(raw))
      audit('post', title)
      return reply.redirect('/admin?n=saved', 303)
    })
    inner.post('/post/:id/delete', async (req, reply) => {
      run(`DELETE FROM entry WHERE id = ? AND kind = 'post'`, id(req)); audit('post-delete', String(id(req)))
      return reply.redirect('/admin?n=deleted', 303)
    })

    inner.get('/sources', async (req, reply) => {
      const rows = all<Source>('SELECT * FROM source ORDER BY topic, name')
      return page(reply, shell('News sources', html`<form method="post" action="/admin/sources/run">${token(req)}<button>Read now</button></form>
<table><thead><tr><th>Source</th><th>Topic</th><th>Last read</th><th>Mode</th></tr></thead><tbody>${rows.map((s) => html`<tr><td>${s.name}<small>${s.url}</small>${s.last_error ? html`<small class="err">${s.last_error}</small>` : ''}</td><td>${s.topic}</td><td>${s.last_run ? new Date(s.last_run).toLocaleString('en-GB', { timeZone: 'Europe/Istanbul' }) : 'Not read yet'}</td>
<td><form method="post" action="/admin/sources/${s.id}">${token(req)}<label class="check"><input type="checkbox" name="active"${s.active ? html` checked` : ''}>On</label><label class="check"><input type="checkbox" name="auto"${s.auto ? html` checked` : ''}>Publish without review</label><button>Save</button><button name="remove" value="1" class="danger">Remove</button></form></td></tr>`)}</tbody></table>
<h2>Add a source</h2><form class="box" method="post" action="/admin/sources">${token(req)}<label>Name<input name="name" maxlength="60" required></label><label>RSS or Atom address<input name="url" type="url" maxlength="400" placeholder="https://" required></label><label>Topic<select name="topic">${options()}</select></label><button>Add</button></form>`, me(req), note(req)))
    })
    inner.post('/sources', async (req, reply) => {
      const f = req.body as Form
      try {
        const url = (await assertPublic(String(f.url).trim().slice(0, 400))).href
        run('INSERT INTO source(name, url, topic, auto) VALUES(?, ?, ?, 0)', String(f.name || new URL(url).hostname).slice(0, 60), url, pickTopic(f.topic))
        audit('source-add', url)
        void runSource(one<Source>('SELECT * FROM source WHERE url = ?', url)!)
      } catch { return reply.redirect('/admin/sources?n=address', 303) }
      return reply.redirect('/admin/sources?n=added', 303)
    })
    inner.post('/sources/run', async (_req, reply) => { await runNews(); return reply.redirect('/admin/sources?n=read', 303) })
    inner.post('/sources/:id', async (req, reply) => {
      const f = req.body as Form
      if (f.remove) run('DELETE FROM source WHERE id = ?', id(req))
      else run('UPDATE source SET active = ?, auto = ? WHERE id = ?', f.active ? 1 : 0, f.auto ? 1 : 0, id(req))
      audit(f.remove ? 'source-remove' : 'source', String(id(req)))
      return reply.redirect(`/admin/sources?n=${f.remove ? 'deleted' : 'saved'}`, 303)
    })

    inner.get('/settings', async (req, reply) => {
      const s = me(req)
      const log = all<{ at: number; action: string; detail: string }>('SELECT * FROM audit ORDER BY id DESC LIMIT 40')
      return page(reply, shell('Settings', html`<form class="box" method="post" action="/admin/settings">${token(req)}
<label class="check"><input type="checkbox" name="telemetry"${setting('telemetry') === '1' ? html` checked` : ''}>Show live server data on the site</label>
<label class="check"><input type="checkbox" name="news"${setting('news') === '1' ? html` checked` : ''}>Read news automatically</label>
<label>Start time of the coast walk<input name="hour" type="time" step="900" required value="${clock(setting('hour'))}"></label>
<label>Fog (0 to 5)<input name="mist" type="number" min="0" max="5" step="0.1" required value="${setting('mist')}"></label>
<label>Keep news for (days)<input name="keepDays" type="number" min="7" max="365" value="${setting('keepDays')}"></label><button>Save</button></form>
<h2>Activity log</h2><table><tbody>${log.map((l) => html`<tr><td>${new Date(l.at).toLocaleString('en-GB', { timeZone: 'Europe/Istanbul' })}</td><td>${l.action}</td><td>${l.detail}</td></tr>`)}</tbody></table>`, s, note(req)))
    })
    inner.post('/settings', async (req, reply) => {
      const f = req.body as Form
      setSetting('telemetry', f.telemetry ? '1' : '0'); setSetting('news', f.news ? '1' : '0')
      setSetting('keepDays', String(Math.min(365, Math.max(7, Math.round(Number(f.keepDays)) || 120))))
      const [h, m] = String(f.hour ?? '').split(':').map(Number)
      if (h >= 0 && h < 24 && m >= 0 && m < 60) setSetting('hour', String(h + m / 60))
      const mist = Number(f.mist)
      if (f.mist && mist >= 0 && mist <= 5) setSetting('mist', String(mist))
      audit('settings')
      return reply.redirect('/admin/settings?n=saved', 303)
    })
    inner.get('/two-step', async (req, reply) => {
      const s = me(req)
      if (s.totp) return reply.redirect('/admin/cv')
      if (!pending.has(s.id)) { if (pending.size > 50) pending.clear(); pending.set(s.id, newTotpSecret()) }
      const secret = pending.get(s.id)!, qr = qrcode(0, 'M')
      qr.addData(`otpauth://totp/gokayeren.com:${encodeURIComponent(s.username)}?secret=${secret}&issuer=gokayeren.com`); qr.make()
      return page(reply, shell('Two-step sign-in', html`<p>Scan this with your authenticator app, then enter the code it shows. Every sign-in will ask for a new code.</p><div class="qr">${new Raw(qr.createSvgTag({ cellSize: 5, margin: 20, scalable: true }))}</div>
<p>No camera? Type this key: <code>${secret.match(/.{4}/g)!.join(' ')}</code></p><form class="box" method="post" action="/admin/two-step">${token(req)}<label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required autofocus></label><button>Turn on</button></form>`, undefined, note(req)))
    })
    inner.post('/two-step', async (req, reply) => {
      const s = me(req), secret = pending.get(s.id)
      const step = secret && !s.totp ? matchTotp(secret, String((req.body as Form).code ?? '').replace(/\s/g, ''), 0) : 0
      if (!step) return reply.redirect('/admin/two-step?n=code', 303)
      saveTotp(s.admin_id, secret!, step)
      pending.delete(s.id); audit('2fa', 'turned on')
      return reply.redirect('/admin/cv', 303)
    })
    inner.post('/logout', async (req, reply) => {
      run('DELETE FROM session WHERE id = ?', me(req).id)
      reply.clearCookie(cookie, { path: '/', secure: config.secure, sameSite: 'strict', httpOnly: true })
      return reply.redirect('/admin/login', 303)
    })
  })
}
