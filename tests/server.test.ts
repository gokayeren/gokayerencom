import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

const dir = mkdtempSync(join(tmpdir(), 'site-'))
process.env.DATA_DIR = dir
process.env.SITE_URL = 'http://localhost:5999'
process.env.BEHIND_PROXY = '1'
const { build } = await import('../server/app.ts')
const { db, one, run } = await import('../server/db.ts')
const { hashPassword, newTotpSecret, totp, matchTotp } = await import('../server/auth.ts')
const { balance, parseFeed, assertPublic } = await import('../server/news.ts')
const { html, prose } = await import('../server/html.ts')

const origin = 'http://localhost:5999'
const type = 'application/x-www-form-urlencoded'
let app: Awaited<ReturnType<typeof build>>
before(async () => { app = await build(false); run('INSERT INTO admin(username, password) VALUES(?, ?)', 'deneme', await hashPassword('yalniz-test-parolasi')) })
after(async () => { await app.close(); db.close(); rmSync(dir, { recursive: true }) })
const send = (url: string, form: Record<string, string>, headers: Record<string, string> = {}, ip = '10.1.1.1') =>
  app.inject({ method: 'POST', url, payload: new URLSearchParams(form).toString(), headers: { 'content-type': type, origin, ...headers }, remoteAddress: ip })
const enter = async (extra = {}, ip?: string) => {
  const r = await send('/admin/login', { user: 'deneme', password: 'yalniz-test-parolasi', ...extra }, {}, ip)
  return { code: r.statusCode, cookie: String(r.headers['set-cookie'] ?? '').split(';')[0] }
}
const csrfOf = async (cookie: string) => (await app.inject({ url: '/admin', headers: { cookie } })).body.match(/name="csrf" value="([^"]+)"/)![1]

test('ana sayfa güvenlik başlıkları, tek h1 ve arama verisiyle gelir', async () => {
  const r = await app.inject('/')
  assert.equal(r.statusCode, 200)
  assert.match(String(r.headers['content-security-policy']), /default-src 'none'.*script-src 'self'.*frame-ancestors 'none'/)
  assert.doesNotMatch(String(r.headers['content-security-policy']), /unsafe/)
  assert.equal(r.headers['x-content-type-options'], 'nosniff')
  assert.equal(r.body.match(/<h1[ >]/g)!.length, 1)
  assert.match(r.body, /rel="canonical" href="http:\/\/localhost:5999\/"/)
  const ld = JSON.parse(r.body.match(/ld\+json">(.*?)<\/script>/s)![1])
  assert.equal(ld['@graph'].length, 2)
  assert.doesNotMatch(r.body, / style="| onclick=/)
  assert.equal((await app.inject({ url: '/', headers: { 'if-none-match': String(r.headers.etag) } })).statusCode, 304)
})
test('bilinmeyen adres 404 verir, dizine girmez ve dosya sızdırmaz', async () => {
  for (const url of ['/yok', '/news/yok', '/../package.json', '/%2e%2e/server/db.ts', '/.vite/manifest.json', '/data/site.db', '/.env']) {
    const r = await app.inject(url)
    assert.equal(r.statusCode, 404, url)
    assert.match(r.body, /noindex/)
  }
})
test('manifest, robots, site haritası, akış, güvenlik ve çevrimdışı uçları çalışır', async () => {
  const m = (await app.inject('/manifest.webmanifest')).json()
  for (const i of m.icons) assert.equal((await app.inject(i.src)).statusCode, 200, i.src)
  for (const u of ['/favicon.ico', '/favicon.svg', '/apple-touch-icon.png', '/og.jpg', '/work/coast-golden.webp', '/menu/engine.webp', '/coast/tour-wide.mp4', '/coast/scene.json', '/world/globe-0-4k.webp', '/polar/land-4k.webp', '/polar/height.bin', '/offline', '/health', '/privacy'])
    assert.equal((await app.inject(u)).statusCode, 200, u)
  assert.match((await app.inject('/robots.txt')).body, /Disallow: \/admin/)
  assert.match((await app.inject('/sitemap.xml')).body, /<loc>http:\/\/localhost:5999\/news<\/loc>/)
  assert.match((await app.inject('/feed.xml')).body, /<rss version="2.0">/)
  assert.match((await app.inject('/.well-known/security.txt')).body, /^Contact: mailto:/)
  assert.match((await app.inject('/sw.js')).body, /offline/)
})
test('panel oturumsuz açılmaz; başka kaynaktan ve jetonsuz istek reddedilir', async () => {
  assert.equal((await app.inject('/admin')).statusCode, 303)
  assert.equal((await send('/admin/login', {}, { origin: 'https://baska.example' })).statusCode, 403)
  const { cookie } = await enter()
  assert.equal((await send('/admin/post/new', { title: 'a', body: 'b' }, { cookie })).statusCode, 403)
})
test('yazı eklenir, kaçışlanarak yayınlanır, taslağa alınır ve silinir', async () => {
  const { cookie } = await enter()
  const csrf = await csrfOf(cookie)
  await send('/admin/post/new', { csrf, title: 'Güçlü Işık <b>', body: '## Başlık\n\n<script>x</script> [adres](https://example.com) [kötü](javascript:alert(1))', topic: '3D', status: 'published' }, { cookie })
  const page = await app.inject('/news/guclu-isik-b')
  assert.equal(page.statusCode, 200)
  assert.match(page.body, /&lt;script&gt;x/)
  assert.doesNotMatch(page.body, /href="javascript/)
  assert.match((await app.inject('/sitemap.xml')).body, /guclu-isik-b/)
  const id = String(one<{ id: number }>(`SELECT id FROM entry WHERE kind = 'post'`)!.id)
  await send(`/admin/entry/${id}`, { csrf, status: 'hidden' }, { cookie })
  assert.equal((await app.inject('/news/guclu-isik-b')).statusCode, 404)
  await send(`/admin/post/${id}/delete`, { csrf }, { cookie })
  assert.equal(one('SELECT 1 FROM entry WHERE id = ?', Number(id)), undefined)
})
test('sahne saati ve sisi admin ayarından gelir, geçersiz değer yazılmaz', async () => {
  assert.match((await app.inject('/')).body, /data-hour="19.25" data-mist="3"/)
  const { cookie } = await enter()
  const csrf = await csrfOf(cookie)
  await send('/admin/settings', { csrf, hour: '06:30', mist: '1.5', keepDays: '120', telemetry: 'on' }, { cookie })
  assert.match((await app.inject('/')).body, /data-hour="6.5" data-mist="1.5"/)
  await send('/admin/settings', { csrf, hour: '99:00', mist: '80', keepDays: '120', telemetry: 'on' }, { cookie })
  assert.match((await app.inject('/')).body, /data-hour="6.5" data-mist="1.5"/)
})
test('site tümüyle İngilizcedir; logo, ayar kutusu ve GitHub bağlantısı yoktur', async () => {
  for (const u of ['/', '/news', '/privacy', '/yok', '/offline', '/admin/login']) {
    const { body } = await app.inject(u)
    assert.match(body, /<html lang="en">/)
    assert.doesNotMatch(body.replace('Gökay Eren', ''), /[çğıöşüÇĞİÖŞÜ]|github|class="console"|class="brand"/i, u)
  }
})
test('çıkıştan sonra eski çerez geçmez', async () => {
  const { cookie } = await enter()
  await send('/admin/logout', { csrf: await csrfOf(cookie) }, { cookie })
  assert.equal((await app.inject({ url: '/admin', headers: { cookie } })).statusCode, 303)
})
test('iki adımlı doğrulama açılınca kodsuz ve aynı kodla ikinci giriş olmaz', async () => {
  const secret = newTotpSecret()
  run('UPDATE admin SET totp = ?, totp_step = 0', secret)
  const code = totp(secret, Math.floor(Date.now() / 30_000))
  assert.equal((await enter({}, '10.1.1.2')).code, 401)
  assert.equal((await enter({ code }, '10.1.1.2')).code, 303)
  assert.equal((await enter({ code }, '10.1.1.2')).code, 401)
  run('UPDATE admin SET totp = NULL')
})
test('doğrulama kodu RFC 6238 değerini üretir', () => {
  const rfc = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  assert.equal(totp(rfc, 1), '287082')
  assert.equal(matchTotp(rfc, '287082', 0, 59_000), 1)
  assert.equal(matchTotp(rfc, '287082', 1, 59_000), 0)
})
test('çok sayıda hatalı giriş kilitlenir', async () => {
  let last = 0
  for (let i = 0; i < 7; i++) last = (await enter({ password: 'yanlis' }, '10.1.1.3')).code
  assert.equal(last, 429)
})
test('akış okuyucu Atom ve RSS anlar, tehlikeli bağlantıyı atar', () => {
  const atom = parseFeed('<feed><entry><title>A &amp; B</title><link rel="alternate" href="https://a.example/1"/><updated>2026-01-02T00:00:00Z</updated></entry></feed>')
  assert.deepEqual([atom[0].title, atom[0].url], ['A & B', 'https://a.example/1'])
  const rss = parseFeed('<rss><channel><item><title>X</title><link>https://a.example/2</link><pubDate>Fri, 02 Jan 2026 00:00:00 GMT</pubDate><description>&lt;p&gt;Metin&lt;/p&gt;</description></item><item><title>Y</title><link>javascript:alert(1)</link><pubDate>Fri, 02 Jan 2026 00:00:00 GMT</pubDate></item></channel></rss>')
  assert.equal(rss.length, 1)
  assert.equal(rss[0].summary, 'Metin')
  assert.throws(() => parseFeed('<html></html>'))
})
test('tek kaynak bir günde en çok iki kayıt verir', () => {
  const at = (h: number) => ({ title: String(h), url: 'https://a.example/', summary: '', published: Date.UTC(2026, 0, 2, h) })
  assert.deepEqual(balance([at(1), at(5), at(3)]).map((i) => i.title), ['5', '3'])
})
test('haber kaynağı iç ağa yönelemez', async () => {
  for (const u of ['http://example.com/', 'https://127.0.0.1/', 'https://10.0.0.5/', 'https://169.254.169.254/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://localhost/', 'https://example.com:8443/'])
    await assert.rejects(assertPublic(u), u)
})
test('HTML her değeri kaçışlar', () => {
  assert.equal(String(html`<a title="${'"><img>'}">`), '<a title="&quot;&gt;&lt;img&gt;">')
  assert.equal(String(prose('- bir\n- iki')), '<ul><li>bir</li><li>iki</li></ul>')
})

test('uydurma adres göndermek giriş sınırını aşmaz', async () => {
  // Cloudflare → sunucudaki vekil → uygulama. Baştaki adresi ziyaretçi uydurur; gerçek adres Cloudflare'in eklediğidir.
  const attempt = (claimed: string, visitor: string) => send('/admin/login', { username: 'nobody', password: 'yanlis' },
    { 'x-forwarded-for': `${claimed}, ${visitor}, 173.245.48.5` }, '172.18.0.2')
  let last = 0
  for (let i = 0; i < 7; i++) last = (await attempt(`203.0.113.${i}`, '198.51.100.7')).statusCode
  assert.equal(last, 429)
  assert.equal((await attempt('203.0.113.1', '198.51.100.8')).statusCode, 401)
})
