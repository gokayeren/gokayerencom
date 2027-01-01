import cookie from '@fastify/cookie'
import formbody from '@fastify/formbody'
import statics from '@fastify/static'
import Fastify from 'fastify'
import { createHash } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'
import { limited } from './auth.ts'
import { config } from './config.ts'
import { domains, site } from './content.ts'
import { all, one, setting, type Entry } from './db.ts'
import { html } from './html.ts'
import { agenda, failure, file, home, manifest, post, privacy } from './pages.ts'
import { admin, topics } from './admin.ts'
import { closeAll, countRequest, join as watch } from './telemetry.ts'

const br = promisify(brotliCompress), gz = promisify(gzip)
const started = new Date()
const csp = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "media-src 'self'",
  "worker-src 'self'", "manifest-src 'self'", "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'", ...(config.secure ? ['upgrade-insecure-requests'] : [])].join('; ')

export async function build(logger = true) {
  const app = Fastify({
    logger: logger && { level: 'warn' }, trustProxy: config.trusted,
    bodyLimit: 256 * 1024, requestTimeout: 30_000, routerOptions: { ignoreTrailingSlash: true, maxParamLength: 120 },
  })
  app.decorateReply('secret', false)
  app.addHook('onRequest', async (req, reply) => {
    countRequest()
    // Şifresiz gelen ziyaretçi https adresine taşınır. Cloudflare ziyaretçinin asıl bağlantısını cf-visitor ile bildirir.
    const via = req.headers['cf-visitor']
    if (config.secure && (via ? String(via).includes('"http"') : req.headers['x-forwarded-proto'] === 'http')) return reply.code(301).header('cache-control', 'no-store').redirect(config.siteUrl + req.url, 301)
    reply.headers({
      'content-security-policy': csp, 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': req.url.split('?')[0] === '/og.jpg' ? 'cross-origin' : 'same-origin',
      ...(config.secure ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
    })
    if (limited(`request:${req.ip}`, 600, 60_000)) return reply.code(429).header('retry-after', '60').type('text/plain; charset=utf-8').send('Too many requests')
  })
  // Admin sayfaları sıkıştırılmaz: gizli değer ile kullanıcı girdisi aynı yanıtta bulunabilir.
  app.addHook('onSend', async (req, reply, body) => {
    if (typeof body !== 'string' || body.length < 1000 || (reply as any).secret || reply.hasHeader('content-encoding')) return body
    const accept = String(req.headers['accept-encoding'] ?? '')
    const kind = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : ''
    reply.header('vary', 'accept-encoding')
    if (!kind) return body
    reply.header('content-encoding', kind).removeHeader('content-length')
    return kind === 'br' ? br(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : gz(body)
  })
  await app.register(cookie)
  await app.register(formbody)
  await app.register(statics, {
    root: config.dist, preCompressed: true, wildcard: false, index: false, dotfiles: 'ignore', cacheControl: false,
    globIgnore: ['.vite/**'],
    setHeaders: (res, path) => { res.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400') },
  })

  const page = (reply: any, body: string) => {
    const tag = `W/"${createHash('sha1').update(body).digest('base64url')}"`
    reply.header('cache-control', 'public, max-age=0, must-revalidate').header('etag', tag).type('text/html; charset=utf-8')
    return reply.request.headers['if-none-match'] === tag ? reply.code(304).send() : reply.send(body)
  }
  const live = `status = 'published'`

  // Ana sayfa: beş alanın her birinden en yeni kayıt, böylece tek kaynak listeyi doldurmaz.
  app.get('/', async (_q, reply) => page(reply, home(all<Entry>(`SELECT * FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY topic ORDER BY published DESC) n FROM entry WHERE ${live}) WHERE n = 1 ORDER BY published DESC LIMIT 5`), setting('telemetry') === '1', { hour: setting('hour'), mist: setting('mist') })))
  app.get('/news', async (req, reply) => {
    const q = req.query as Record<string, string>
    const topic = topics.includes(q.topic) ? q.topic : ''
    const n = Math.min(500, Math.max(1, Math.floor(Number(q.page)) || 1)), size = 20
    const rows = all<Entry>(`SELECT * FROM entry WHERE ${live} ${topic ? 'AND topic = ?' : ''} ORDER BY published DESC LIMIT ? OFFSET ?`, ...(topic ? [topic] : []), size + 1, (n - 1) * size)
    return page(reply, agenda(rows.slice(0, size), topics, topic, n, rows.length > size))
  })
  app.get('/news/:slug', async (req, reply) => {
    const e = one<Entry>(`SELECT * FROM entry WHERE slug = ? AND kind = 'post' AND ${live}`, (req.params as any).slug)
    return e ? page(reply, post(e)) : reply.callNotFound()
  })
  app.get('/privacy', async (_q, reply) => page(reply, privacy()))
  app.get('/offline', async (_q, reply) => page(reply, failure(0, 'You are offline', 'Reconnect to the internet and try again.')))
  app.get('/health', async (_q, reply) => { one('SELECT 1'); return reply.header('cache-control', 'no-store').send({ ok: true }) })
  app.get('/api/live', (req, reply) => {
    if (setting('telemetry') !== '1') return reply.code(404).send()
    for (const [k, v] of Object.entries(reply.getHeaders())) reply.raw.setHeader(k, v as string)
    if (!watch(reply.raw as ServerResponse, req.ip)) return reply.code(503).header('retry-after', '30').send()
    reply.hijack()
  })

  app.get('/robots.txt', async (_q, reply) => reply.type('text/plain; charset=utf-8').send(`User-agent: *\nDisallow: /api/\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`))
  app.get('/.well-known/security.txt', async (_q, reply) => reply.type('text/plain; charset=utf-8').send(`Contact: mailto:${site.email}\nExpires: ${new Date(started.getTime() + 300 * 86400_000).toISOString()}\nPreferred-Languages: en, tr\nCanonical: ${config.siteUrl}/.well-known/security.txt\n`))
  app.get('/sitemap.xml', async (_q, reply) => {
    const posts = all<Entry>(`SELECT * FROM entry WHERE kind = 'post' AND ${live} ORDER BY published DESC LIMIT 1000`)
    return reply.type('application/xml; charset=utf-8').send('<?xml version="1.0" encoding="UTF-8"?>\n' + html`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/news', '/privacy'].map((p) => html`<url><loc>${config.siteUrl}${p}</loc></url>`)}${posts.map((p) => html`<url><loc>${config.siteUrl}/news/${p.slug}</loc><lastmod>${new Date(p.published).toISOString()}</lastmod></url>`)}</urlset>`)
  })
  app.get('/feed.xml', async (_q, reply) => {
    const rows = all<Entry>(`SELECT * FROM entry WHERE ${live} ORDER BY published DESC LIMIT 30`)
    return reply.type('application/rss+xml; charset=utf-8').send('<?xml version="1.0" encoding="UTF-8"?>\n' + html`<rss version="2.0"><channel><title>${site.name} news</title><link>${config.siteUrl}/news</link><description>${site.description}</description><language>en</language>${rows.map((e) => { const u = e.url ?? `${config.siteUrl}/news/${e.slug}`; return html`<item><title>${e.title}</title><link>${u}</link><guid>${u}</guid><category>${e.topic}</category><pubDate>${new Date(e.published).toUTCString()}</pubDate></item>` })}</channel></rss>`)
  })
  app.get('/manifest.webmanifest', async (_q, reply) => reply.type('application/manifest+json; charset=utf-8').send(JSON.stringify({
    id: '/', name: site.name, short_name: 'gokayeren', description: site.description, lang: 'en', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#0b1518', theme_color: '#0b1518',
    icons: [{ src: file('/icon-192.png'), sizes: '192x192', type: 'image/png' }, { src: file('/icon-512.png'), sizes: '512x512', type: 'image/png' }, { src: file('/icon-maskable.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'News', url: '/news' }, { name: domains[0].title, url: `/#${domains[0].id}` }],
  })))
  const version = createHash('sha256').update(JSON.stringify(manifest)).digest('hex').slice(0, 12)
  app.get('/sw.js', async (_q, reply) => reply.header('cache-control', 'no-cache').type('text/javascript; charset=utf-8').send(worker(version)))

  await app.register(admin, { prefix: '/admin' })

  app.setNotFoundHandler((req, reply) => reply.code(404).header('cache-control', 'no-store').type('text/html; charset=utf-8').send(failure(404, 'Page not found', 'The address may have changed or never existed.')))
  app.setErrorHandler((e: any, req, reply) => {
    const code = e.statusCode >= 400 && e.statusCode < 500 ? e.statusCode : 500
    if (code === 500) req.log.error(e)
    reply.code(code).header('cache-control', 'no-store').type('text/html; charset=utf-8')
      .send(code === 500 ? failure(500, 'Something went wrong', 'The error was logged. Please try again shortly.') : failure(code, 'Bad request', 'The request could not be processed.'))
  })
  app.addHook('preClose', async () => closeAll())
  return app
}

// Sürümlü dosyalar önbellekten, sayfalar önce ağdan gelir. Panel ve API hiç saklanmaz.
const worker = (v: string) => `const C='site-${v}';
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.add('/offline')).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/admin')||u.pathname.startsWith('/api/'))return;
if(u.pathname.startsWith('/assets/')){e.respondWith(caches.open(C).then(async c=>{const h=await c.match(e.request);if(h)return h;const r=await fetch(e.request);if(r.ok)e.waitUntil(c.put(e.request,r.clone()));return r}));return}
if(e.request.mode==='navigate')e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(C).then(c=>c.put(e.request,k)))}return r}).catch(async()=>(await caches.match(e.request))||(await caches.match('/offline'))||Response.error()))});`
