import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'
import { domains, facts, hero, method, site, type Domain, type System } from './content.ts'
import type { Entry } from './db.ts'
import { html, json, prose, type Raw } from './html.ts'

type Manifest = Record<string, { file: string; css?: string[]; imports?: string[] }>
export const manifest: Manifest = JSON.parse(readFileSync(join(config.dist, '.vite', 'manifest.json'), 'utf8'))
const main = manifest['main.ts']
export const assets = { js: `/${main.file}`, css: `/${main.css![0]}`, admin: `/${manifest['admin.css'].file}`, wide: `/${manifest['scene.webp'].file}`, tall: `/${manifest['scene-narrow.webp'].file}`, cvJs: `/${manifest['cv/editor.ts'].file}`, cvCss: `/${manifest['cv/editor.css'].file}` }

/** Görselin içeriğine bağlı adresi: görsel değişince adresi de değişir. */
const file = (path: string) => `${path}?v=${createHash('sha1').update(readFileSync(join(config.dist, path))).digest('hex').slice(0, 8)}`

/** Menüdeki sahne görselleri (üretim: scripts/menu.mjs) */
const thumbs = Object.fromEntries([...domains.map((d) => d.id), 'contact'].map((id) => [id, file(`/menu/${id}.webp`)]))

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' })
export const date = (t: number) => html`<time datetime="${new Date(t).toISOString()}">${day.format(t)}</time>`

const thumb = (id: string) => html`<img src="${thumbs[id]}" width="800" height="450" alt="" loading="lazy" decoding="async">`

type Page = { title: string; description: string; path: string; body: Raw; scene?: boolean; index?: boolean; ld?: unknown; type?: string }
export function layout(p: Page) {
  const url = config.siteUrl + p.path
  const image = `${config.siteUrl}/og.jpg`
  const onNews = p.path.startsWith('/news')
  return '<!doctype html>\n' + html`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${p.title}</title>
<meta name="description" content="${p.description}">
${p.index === false ? html`<meta name="robots" content="noindex">` : html`<link rel="canonical" href="${url}"><meta name="robots" content="index, follow, max-image-preview:large">`}
<meta name="theme-color" content="#0b1518">
<meta name="color-scheme" content="dark">
<meta property="og:type" content="${p.type ?? 'website'}"><meta property="og:locale" content="en_US"><meta property="og:site_name" content="${site.name}">
<meta property="og:title" content="${p.title}"><meta property="og:description" content="${p.description}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="The Earth from space at sunrise with city lights and the Milky Way, a real-time 3D scene">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/rss+xml" title="${site.name} news" href="/feed.xml">
${p.scene ? html`<link rel="preload" as="image" href="${assets.wide}" media="(min-width: 700px)" fetchpriority="high"><link rel="preload" as="image" href="${assets.tall}" media="(max-width: 699px)" fetchpriority="high">` : ''}
<link rel="stylesheet" href="${assets.css}">
<script type="module" src="${assets.js}"></script>
${p.ld ? html`<script type="application/ld+json">${json(p.ld)}</script>` : ''}
</head>
<body${p.scene ? html` class="has-scene"` : ''}>
<a class="skip" href="#content">Skip to content</a>
<header class="top">
<nav aria-label="Main menu"><ul id="menu">${p.scene ? '' : html`<li><a href="/">Home</a></li>`}${domains.map((d) => html`<li><a href="/#${d.id}">${d.nav}</a></li>`)}<li><a href="/news"${onNews ? html` aria-current="page"` : ''}>News</a></li><li><a href="/#contact">Contact</a></li></ul><span class="glide" aria-hidden="true"><i></i></span></nav>
<div class="peek" aria-hidden="true"><div class="peek-pic"></div><p></p></div>
</header>
<div class="dock"><button class="dock-open" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="sheet"><span class="dock-icon" aria-hidden="true"></span><span class="dock-name">Menu</span><span class="sr">, open menu</span></button>${p.scene ? html`<button class="dock-next" type="button" aria-label="Next section"></button>` : html`<a class="dock-home" href="/">Home</a>`}</div>
<dialog class="cards" id="sheet" aria-label="Menu"><nav aria-label="Sections"><ul>${domains.map((d) => html`<li><a href="/#${d.id}">${thumb(d.id)}<span class="name">${d.nav}</span><span class="lead">${d.lead.split('. ')[0].replace(/\.?$/, '.')}</span></a></li>`)}<li><a href="/news"${onNews ? html` aria-current="page"` : ''}><span class="name">News</span><span class="lead">Tech news from official sources.</span></a></li><li><a href="/#contact">${thumb('contact')}<span class="name">Contact</span><span class="lead">Have a project? Tell me about it.</span></a></li></ul></nav><button class="sheet-close" type="button">Close</button></dialog>
<main id="content">${p.body}</main>
<footer class="foot"><ul><li><a href="mailto:${site.email}">${site.email}</a></li><li><a href="/feed.xml">RSS</a></li><li><a href="/privacy">Privacy</a></li></ul></footer>
</body></html>`
}

const system = (s: System) => html`<article class="system"><h4>${s.title}</h4><div><p>${s.text}</p>
<ul class="stack" aria-label="Technologies used">${s.stack.map((t) => html`<li>${t}</li>`)}</ul></div></article>`

const shot = (name: string, w: number, h: number, alt: string, text: string, wide = false) => html`<figure${wide ? html` class="wide"` : ''}><img src="${file(`/work/${name}.webp`)}" srcset="${file(`/work/${name}-small.webp`)} ${Math.round(w / 2)}w, ${file(`/work/${name}.webp`)} ${w}w" sizes="${wide ? '(max-width: 1440px) 92vw, 82rem' : '(max-width: 699px) 92vw, 41rem'}" width="${w}" height="${h}" loading="lazy" decoding="async" alt="${alt}"><figcaption>${text}</figcaption></figure>`
const shots = html`<div class="shots">
${shot('coast-golden', 3840, 2160, 'A palm-lined seaside promenade in low golden sunlight, rendered in 3D', 'Golden hour on the promenade.', true)}
${shot('coast-sunset', 2560, 1440, 'The sun going down behind the hills across the bay, seen from the promenade, rendered in 3D', 'Sunset, with the sun where it really stands in July.')}
${shot('coast-night', 2560, 1440, 'The promenade at dusk with a lit café and street lamps, rendered in 3D', 'After sunset, windows and street lamps take over.')}
</div><p class="credit">All three are straight from the engine, with no retouching. Map data © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a>. Elevation: Mapzen, AWS Terrain Tiles. Earth, Moon and star imagery: NASA.</p>`

const live = html`<section class="live" aria-labelledby="live-title" hidden>
<h3 id="live-title">The server behind this page</h3><p>Its real status right now. The rack lights follow this load.</p>
<div class="cores" aria-hidden="true"></div>
<dl><div><dt>CPU</dt><dd data-live="cpu">0</dd></div><div><dt>Memory</dt><dd data-live="mem">0</dd></div><div><dt>Event delay</dt><dd data-live="loop">0</dd></div><div><dt>Requests/s</dt><dd data-live="rps">0</dd></div><div><dt>Viewers</dt><dd data-live="viewers">0</dd></div><div><dt>Uptime</dt><dd data-live="up">0</dd></div></dl>
</section>`

const domain = (d: Domain, i: number, telemetry: boolean) => html`<section class="domain" id="${d.id}" aria-labelledby="${d.id}-b">
<div class="stage${d.tour ? ' tour' : ''}" data-stop="${i + 1}"><div class="stage-in"><div class="copy"><h2 id="${d.id}-b">${d.title}</h2><p>${d.lead}</p>
</div>${d.id === 'servers' && telemetry ? live : ''}</div>${d.tour?.map((t) => html`<div class="beat"><div class="copy"><h3>${t.title}</h3><p>${t.text}</p></div></div>`) ?? ''}</div>
<div class="sheet"><div class="wrap">
${i === 0 ? shots : ''}
<ul class="practices">${d.practices.map((p) => html`<li><h3>${p.title}</h3><p>${p.text}</p></li>`)}</ul>
<div class="systems"><h3>Built systems</h3>${d.systems.map(system)}</div>
<p class="standards"><span>Standards</span> ${d.standards.join(', ')}</p>
</div></div></section>`

const newsItem = (e: Entry) => html`<li><a href="${e.kind === 'post' ? `/news/${e.slug}` : e.url}"${e.kind === 'news' ? html` rel="noopener" lang="${e.lang}"` : ''}>${e.title}</a><p><span>${e.topic}</span> <span>${e.source_name ?? site.name}</span> ${date(e.published)}</p></li>`

export type Look = { hour: string; mist: string }
export const home = (news: Entry[], telemetry: boolean, look: Look) => layout({
  title: `${site.title} | ${site.name}`, description: site.description, path: '/', scene: true,
  ld: {
    '@context': 'https://schema.org', '@graph': [
      { '@type': 'WebSite', '@id': `${config.siteUrl}/#site`, url: `${config.siteUrl}/`, name: site.name, inLanguage: 'en', description: site.description, publisher: { '@id': `${config.siteUrl}/#person` } },
      { '@type': 'Person', '@id': `${config.siteUrl}/#person`, name: site.person, url: `${config.siteUrl}/`, email: site.email, knowsAbout: domains.map((d) => d.title) },
    ],
  },
  body: html`<div class="scene" aria-hidden="true" data-hour="${look.hour}" data-mist="${look.mist}"><canvas></canvas></div>
<section class="stage" data-stop="0" aria-labelledby="hero"><div class="stage-in"><div class="copy"><h1 id="hero">${hero.title}</h1><p>${hero.lead}</p></div></div></section>
${domains.map((d, i) => domain(d, i, telemetry))}
<section class="sheet plain" aria-labelledby="method-title"><div class="wrap">
<h2 id="method-title">How I work</h2>
<ol class="method">${method.map((m) => html`<li><h3>${m.title}</h3><p>${m.text}</p></li>`)}</ol>
<dl class="facts">${facts.map((f) => html`<div><dt>${f.label}</dt><dd>${f.value}</dd></div>`)}</dl>
${news.length ? html`<div class="news"><h2>News</h2><p>Collected automatically from official sources.</p><ul class="list">${news.map(newsItem)}</ul><a class="more" href="/news">All news</a></div>` : ''}
</div></section>
<section class="stage end" id="contact" data-stop="6" aria-labelledby="contact-title"><div class="stage-in"><div class="copy"><h2 id="contact-title">Have a project?</h2><p>Tell me about it in a few lines.</p><a class="cta" href="mailto:${site.email}">${site.email}</a></div></div></section>`,
})

const doc = (title: string, body: Raw) => html`<div class="doc"><div class="wrap"><h1>${title}</h1>${body}</div></div>`

export function agenda(items: Entry[], topics: string[], topic: string, page: number, more: boolean) {
  const link = (t: string, n = 1) => `/news${t || n > 1 ? '?' : ''}${[t && `topic=${encodeURIComponent(t)}`, n > 1 && `page=${n}`].filter(Boolean).join('&')}`
  return layout({
    title: `${topic ? `${topic} news` : 'News'} | ${site.name}`, path: link(topic, page),
    description: 'Current news on 3D graphics, AI, automation, servers and security from official sources.',
    body: doc('News', html`<nav class="topics" aria-label="Topics"><a href="/news"${!topic ? html` aria-current="true"` : ''}>All</a>${topics.map((t) => html`<a href="${link(t)}"${t === topic ? html` aria-current="true"` : ''}>${t}</a>`)}</nav>
${items.length ? html`<ul class="list full">${items.map((e) => html`<li><a href="${e.kind === 'post' ? `/news/${e.slug}` : e.url}"${e.kind === 'news' ? html` rel="noopener" lang="${e.lang}"` : ''}>${e.title}</a>${e.summary ? html`<p class="sum" lang="${e.lang}">${e.summary}</p>` : ''}<p><span>${e.topic}</span> <span>${e.source_name ?? site.name}</span> ${date(e.published)}</p></li>`)}</ul>` : html`<p>Nothing here yet.</p>`}
<nav class="pages" aria-label="Pages">${page > 1 ? html`<a rel="prev" href="${link(topic, page - 1)}">Newer</a>` : ''}${more ? html`<a rel="next" href="${link(topic, page + 1)}">Older</a>` : ''}</nav>`),
  })
}
export const post = (e: Entry) => layout({
  title: `${e.title} | ${site.name}`, description: e.summary || e.title, path: `/news/${e.slug}`, type: 'article',
  ld: { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: e.title, datePublished: new Date(e.published).toISOString(), inLanguage: 'en', author: { '@type': 'Person', name: site.person }, mainEntityOfPage: `${config.siteUrl}/news/${e.slug}` },
  body: doc(e.title, html`<p class="meta">${e.topic}, ${date(e.published)}</p><div class="prose">${prose(e.body)}</div><p><a href="/news">Back to news</a></p>`),
})
export const privacy = () => layout({
  title: `Privacy | ${site.name}`, description: 'What data this site handles.', path: '/privacy',
  body: doc('Privacy', html`<div class="prose"><p>This site uses no visitor cookies, ads or tracking. Fonts and files all come from the same server.</p>
<p>Your graphics level is stored only in your browser. IP addresses are kept briefly in memory to limit requests and are not written to the site database.</p>
<p>If you send an email, it is used only to reply to you.</p></div>`),
})
export const failure = (code: number, title: string, text: string) => layout({
  title: `${title} | ${site.name}`, description: text, path: '/', index: false,
  body: html`<div class="doc fail"><div class="wrap"><p class="code">${code || ''}</p><h1>${title}</h1><p>${text}</p><p><a class="cta" href="/">Back to home</a></p></div></div>`,
})
