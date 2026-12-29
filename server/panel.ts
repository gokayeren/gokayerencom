import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { clearLimit, limited, login, matchTotp, newTotpSecret, readSession, same, type Session } from './auth.ts'
import { config } from './config.ts'
import { all, audit, one, run, setSetting, setting, type Entry, type Source } from './db.ts'
import { html, type Raw } from './html.ts'
import { assertPublic, runNews, runSource } from './news.ts'
import { assets, date } from './pages.ts'

const cookie = config.secure ? '__Host-panel' : 'panel'
export const topics = ['3D', 'Yapay zekâ', 'Otomasyon', 'Sunucu', 'Güvenlik']
const pending = new Map<string, string>()
type Form = Record<string, string>

const shell = (title: string, body: Raw, s?: Session, note = '') => '<!doctype html>\n' + html`<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${assets.panel}"></head><body>
${s ? html`<header><strong>Panel</strong><nav><a href="/panel">İçerik</a><a href="/panel/kaynaklar">Kaynaklar</a><a href="/panel/ayarlar">Ayarlar</a><a href="/">Site</a></nav><form method="post" action="/panel/cikis"><input type="hidden" name="csrf" value="${s.csrf}"><button>Çıkış</button></form></header>` : ''}
<main><h1>${title}</h1>${note ? html`<p class="note" role="status">${note}</p>` : ''}${body}</main></body></html>`

const notes: Record<string, string> = {
  kaydedildi: 'Kaydedildi.', silindi: 'Silindi.', eklendi: 'Eklendi.', calisti: 'Kaynaklar okundu.', kod: 'Kod doğrulanamadı.',
  adres: 'Adres kabul edilmedi. https ile başlayan, herkese açık bir RSS veya Atom adresi gerekir.', eksik: 'Başlık ve metin gerekli.',
}
const slugify = (s: string) => s.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c]!)
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'yazi'
const pickTopic = (t: string) => (topics.includes(t) ? t : topics[0])
const options = (now?: string) => topics.map((t) => html`<option${t === now ? html` selected` : ''}>${t}</option>`)

export async function panel(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow')
    // Form gönderimi yalnızca bu siteden kabul edilir.
    if (req.method === 'POST' && req.headers.origin !== config.siteUrl) return reply.code(403).send('Geçersiz istek kaynağı')
  })
  const page = (reply: FastifyReply, body: string) => reply.type('text/html; charset=utf-8').send(body)
  const session = (req: FastifyRequest) => readSession(req.cookies[cookie])
  const note = (req: FastifyRequest) => notes[(req.query as Form).n] ?? ''

  app.get('/giris', async (req, reply) => {
    if (session(req)) return reply.redirect('/panel')
    return page(reply, loginPage())
  })
  const loginPage = (error = '') => shell('Giriş', html`<form class="box" method="post" action="/panel/giris">
<label>Kullanıcı adı<input name="user" autocomplete="username" required autofocus></label>
<label>Parola<input name="password" type="password" autocomplete="current-password" required></label>
<label>Doğrulama kodu<input name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="Açıksa 6 hane"></label>
<button>Giriş yap</button></form>`, undefined, error)

  app.post('/giris', async (req, reply) => {
    const f = (req.body ?? {}) as Form
    const key = `giris:${req.ip}`
    if (limited(key, 6, 15 * 60_000) || limited('giris', 60, 15 * 60_000))
      return page(reply.code(429).header('retry-after', '900'), loginPage('Çok fazla deneme yapıldı. 15 dakika sonra yeniden deneyin.'))
    const token = await login(String(f.user ?? '').slice(0, 80), String(f.password ?? '').slice(0, 200), String(f.code ?? '').slice(0, 10))
    if (!token) { audit('giris-hata'); return page(reply.code(401), loginPage('Bilgiler doğrulanamadı.')) }
    clearLimit(key)
    audit('giris')
    reply.setCookie(cookie, token, { path: '/', httpOnly: true, secure: config.secure, sameSite: 'strict', maxAge: 12 * 3600 })
    return reply.redirect('/panel', 303)
  })

  await app.register(async (inner) => {
    inner.decorateRequest('panel', null as any)
    inner.addHook('preHandler', async (req, reply) => {
      const s = session(req)
      if (!s) return reply.redirect('/panel/giris', 303)
      if (req.method === 'POST' && !same(String((req.body as Form)?.csrf ?? ''), s.csrf)) return reply.code(403).send('Oturum doğrulanamadı')
      ;(req as any).panel = s
    })
    const me = (req: FastifyRequest) => (req as any).panel as Session
    const token = (req: FastifyRequest) => html`<input type="hidden" name="csrf" value="${me(req).csrf}">`
    const id = (req: FastifyRequest) => Number((req.params as Form).id)

    inner.get('/', async (req, reply) => {
      const status = ['yayinda', 'bekliyor', 'gizli'].includes((req.query as Form).durum) ? (req.query as Form).durum : ''
      const rows = all<Entry>(`SELECT * FROM entry ${status ? 'WHERE status = ?' : ''} ORDER BY published DESC LIMIT 100`, ...(status ? [status] : []))
      const count = Object.fromEntries(all<{ status: string; n: number }>('SELECT status, COUNT(*) n FROM entry GROUP BY status').map((r) => [r.status, r.n]))
      return page(reply, shell('İçerik', html`<p class="tabs"><a href="/panel">Tümü</a><a href="/panel?durum=yayinda">Yayında ${count.yayinda ?? 0}</a><a href="/panel?durum=bekliyor">Bekleyen ${count.bekliyor ?? 0}</a><a href="/panel?durum=gizli">Gizli ${count.gizli ?? 0}</a><a class="go" href="/panel/yazi/yeni">Yazı ekle</a></p>
<table><thead><tr><th>Başlık</th><th>Kaynak</th><th>Tarih</th><th>Durum</th></tr></thead><tbody>${rows.map((e) => html`<tr><td>${e.kind === 'yazi' ? html`<a href="/panel/yazi/${e.id}">${e.title}</a>` : html`<a href="${e.url}" rel="noopener noreferrer">${e.title}</a>`}</td><td>${e.source_name ?? 'Yazı'}</td><td>${date(e.published)}</td>
<td><form method="post" action="/panel/kayit/${e.id}">${token(req)}<select name="status" aria-label="Durum">${[['yayinda', 'Yayında'], ['bekliyor', 'Bekliyor'], ['gizli', 'Gizli']].map(([v, t]) => html`<option value="${v}"${v === e.status ? html` selected` : ''}>${t}</option>`)}</select><button>Uygula</button></form></td></tr>`)}</tbody></table>`, me(req), note(req)))
    })
    inner.post('/kayit/:id', async (req, reply) => {
      const status = (req.body as Form).status
      if (['yayinda', 'bekliyor', 'gizli'].includes(status)) { run('UPDATE entry SET status = ? WHERE id = ?', status, id(req)); audit('durum', `${id(req)} ${status}`) }
      return reply.redirect('/panel?n=kaydedildi', 303)
    })

    inner.get('/yazi/:id', async (req, reply) => {
      const raw = (req.params as Form).id
      const e = raw === 'yeni' ? undefined : one<Entry>(`SELECT * FROM entry WHERE id = ? AND kind = 'yazi'`, Number(raw))
      if (raw !== 'yeni' && !e) return reply.callNotFound()
      return page(reply, shell(e ? 'Yazıyı düzenle' : 'Yeni yazı', html`<form class="box wide" method="post" action="/panel/yazi/${raw}">${token(req)}
<label>Başlık<input name="title" maxlength="160" required value="${e?.title}"></label><label>Kısa tanıtım<input name="summary" maxlength="200" value="${e?.summary}"></label>
<label>Konu<select name="topic">${options(e?.topic)}</select></label>
<label>Metin<textarea name="body" rows="16" required>${e?.body}</textarea></label><p>Biçim: ## başlık, - liste, **kalın**, [bağlantı](https://adres)</p>
<label>Durum<select name="status"><option value="gizli">Taslak</option><option value="yayinda"${e?.status === 'yayinda' ? html` selected` : ''}>Yayında</option></select></label><button>Kaydet</button></form>
${e ? html`<form method="post" action="/panel/yazi/${e.id}/sil">${token(req)}<button class="danger">Yazıyı kalıcı olarak sil</button></form>` : ''}`, me(req), note(req)))
    })
    inner.post('/yazi/:id', async (req, reply) => {
      const raw = (req.params as Form).id, f = req.body as Form
      const title = f.title?.trim().slice(0, 160), body = f.body?.trim().slice(0, 100_000)
      if (!title || !body) return reply.redirect(`/panel/yazi/${encodeURIComponent(raw)}?n=eksik`, 303)
      const status = f.status === 'yayinda' ? 'yayinda' : 'gizli'
      if (raw === 'yeni') {
        const base = slugify(title)
        let slug = base
        for (let n = 2; one('SELECT 1 FROM entry WHERE slug = ?', slug); n++) slug = `${base}-${n}`
        run(`INSERT INTO entry(kind, slug, title, summary, body, topic, lang, status, published, created) VALUES('yazi', ?, ?, ?, ?, ?, 'tr', ?, ?, ?)`,
          slug, title, (f.summary ?? '').slice(0, 200), body, pickTopic(f.topic), status, Date.now(), Date.now())
      } else run(`UPDATE entry SET title = ?, summary = ?, body = ?, topic = ?, status = ? WHERE id = ? AND kind = 'yazi'`, title, (f.summary ?? '').slice(0, 200), body, pickTopic(f.topic), status, Number(raw))
      audit('yazi', title)
      return reply.redirect('/panel?n=kaydedildi', 303)
    })
    inner.post('/yazi/:id/sil', async (req, reply) => {
      run(`DELETE FROM entry WHERE id = ? AND kind = 'yazi'`, id(req)); audit('yazi-sil', String(id(req)))
      return reply.redirect('/panel?n=silindi', 303)
    })

    inner.get('/kaynaklar', async (req, reply) => {
      const rows = all<Source>('SELECT * FROM source ORDER BY topic, name')
      return page(reply, shell('Haber kaynakları', html`<form method="post" action="/panel/kaynaklar/calistir">${token(req)}<button>Şimdi oku</button></form>
<table><thead><tr><th>Kaynak</th><th>Konu</th><th>Son okuma</th><th>Çalışma</th></tr></thead><tbody>${rows.map((s) => html`<tr><td>${s.name}<small>${s.url}</small>${s.last_error ? html`<small class="err">${s.last_error}</small>` : ''}</td><td>${s.topic}</td><td>${s.last_run ? new Date(s.last_run).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) : 'Henüz okunmadı'}</td>
<td><form method="post" action="/panel/kaynaklar/${s.id}">${token(req)}<label class="check"><input type="checkbox" name="active"${s.active ? html` checked` : ''}>Açık</label><label class="check"><input type="checkbox" name="auto"${s.auto ? html` checked` : ''}>Onaysız yayınla</label><button>Kaydet</button><button name="remove" value="1" class="danger">Kaldır</button></form></td></tr>`)}</tbody></table>
<h2>Kaynak ekle</h2><form class="box" method="post" action="/panel/kaynaklar">${token(req)}<label>Ad<input name="name" maxlength="60" required></label><label>RSS veya Atom adresi<input name="url" type="url" maxlength="400" placeholder="https://" required></label><label>Konu<select name="topic">${options()}</select></label><button>Ekle</button></form>`, me(req), note(req)))
    })
    inner.post('/kaynaklar', async (req, reply) => {
      const f = req.body as Form
      try {
        const url = (await assertPublic(String(f.url).trim().slice(0, 400))).href
        run('INSERT INTO source(name, url, topic, auto) VALUES(?, ?, ?, 0)', String(f.name || new URL(url).hostname).slice(0, 60), url, pickTopic(f.topic))
        audit('kaynak-ekle', url)
        void runSource(one<Source>('SELECT * FROM source WHERE url = ?', url)!)
      } catch { return reply.redirect('/panel/kaynaklar?n=adres', 303) }
      return reply.redirect('/panel/kaynaklar?n=eklendi', 303)
    })
    inner.post('/kaynaklar/calistir', async (_req, reply) => { await runNews(); return reply.redirect('/panel/kaynaklar?n=calisti', 303) })
    inner.post('/kaynaklar/:id', async (req, reply) => {
      const f = req.body as Form
      if (f.remove) run('DELETE FROM source WHERE id = ?', id(req))
      else run('UPDATE source SET active = ?, auto = ? WHERE id = ?', f.active ? 1 : 0, f.auto ? 1 : 0, id(req))
      audit(f.remove ? 'kaynak-sil' : 'kaynak', String(id(req)))
      return reply.redirect(`/panel/kaynaklar?n=${f.remove ? 'silindi' : 'kaydedildi'}`, 303)
    })

    inner.get('/ayarlar', async (req, reply) => {
      const s = me(req)
      if (!s.totp && !pending.has(s.id)) { if (pending.size > 50) pending.clear(); pending.set(s.id, newTotpSecret()) }
      const log = all<{ at: number; action: string; detail: string }>('SELECT * FROM audit ORDER BY id DESC LIMIT 40')
      return page(reply, shell('Ayarlar', html`<form class="box" method="post" action="/panel/ayarlar">${token(req)}
<label class="check"><input type="checkbox" name="telemetry"${setting('telemetry') === '1' ? html` checked` : ''}>Canlı sunucu ölçümünü sitede göster</label>
<label class="check"><input type="checkbox" name="news"${setting('news') === '1' ? html` checked` : ''}>Haberleri kendiliğinden oku</label>
<label>Haber saklama süresi (gün)<input name="keepDays" type="number" min="7" max="365" value="${setting('keepDays')}"></label><button>Kaydet</button></form>
<h2>İki adımlı doğrulama</h2>${s.totp ? html`<p>Açık. Girişte doğrulama kodu istenir.</p>` : html`<p>Anahtarı doğrulama uygulamanıza elle ekleyin, sonra ürettiği kodu yazın.</p><p><code>${pending.get(s.id)!.match(/.{4}/g)!.join(' ')}</code></p><form class="box" method="post" action="/panel/dogrulama">${token(req)}<label>Kod<input name="code" inputmode="numeric" maxlength="7" required></label><button>Aç</button></form>`}
<h2>İşlem kaydı</h2><table><tbody>${log.map((l) => html`<tr><td>${new Date(l.at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</td><td>${l.action}</td><td>${l.detail}</td></tr>`)}</tbody></table>`, s, note(req)))
    })
    inner.post('/ayarlar', async (req, reply) => {
      const f = req.body as Form
      setSetting('telemetry', f.telemetry ? '1' : '0'); setSetting('news', f.news ? '1' : '0')
      setSetting('keepDays', String(Math.min(365, Math.max(7, Math.round(Number(f.keepDays)) || 120))))
      audit('ayar')
      return reply.redirect('/panel/ayarlar?n=kaydedildi', 303)
    })
    inner.post('/dogrulama', async (req, reply) => {
      const s = me(req), secret = pending.get(s.id)
      const step = secret && !s.totp ? matchTotp(secret, String((req.body as Form).code ?? '').replace(/\s/g, ''), 0) : 0
      if (!step) return reply.redirect('/panel/ayarlar?n=kod', 303)
      run('UPDATE admin SET totp = ?, totp_step = ? WHERE id = ?', secret!, step, s.admin_id)
      pending.delete(s.id); audit('2fa', 'açıldı')
      return reply.redirect('/panel/ayarlar?n=kaydedildi', 303)
    })
    inner.post('/cikis', async (req, reply) => {
      run('DELETE FROM session WHERE id = ?', me(req).id)
      reply.clearCookie(cookie, { path: '/', secure: config.secure, sameSite: 'strict', httpOnly: true })
      return reply.redirect('/panel/giris', 303)
    })
  })
}
