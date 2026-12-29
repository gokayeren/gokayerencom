import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'
import { domains, facts, hero, method, site, type Domain, type System } from './content.ts'
import type { Entry } from './db.ts'
import { html, json, prose, type Raw } from './html.ts'

type Manifest = Record<string, { file: string; css?: string[]; imports?: string[] }>
export const manifest: Manifest = JSON.parse(readFileSync(join(config.dist, '.vite', 'manifest.json'), 'utf8'))
const main = manifest['main.ts']
export const assets = { js: `/${main.file}`, css: `/${main.css![0]}`, panel: `/${manifest['panel.css'].file}` }

const day = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' })
export const date = (t: number) => html`<time datetime="${new Date(t).toISOString()}">${day.format(t)}</time>`

const mark = html`<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><path d="M16 3l5 2.9v20.2L16 29l-5-2.9V5.900z" fill="#ff7a3d"/><path d="M8.500 12l4 2.300v12.600L8.500 29l-4-2.300V14.300z" fill="#e9ece6"/><path d="M23.500 16l4 2.300v8.400l-4 2.300-4-2.300v-8.400z" fill="#8fd6cf"/></svg>`

type Page = { title: string; description: string; path: string; body: Raw; scene?: boolean; index?: boolean; ld?: unknown; type?: string }
export function layout(p: Page) {
  const url = config.siteUrl + p.path
  const image = `${config.siteUrl}/og.jpg`
  return '<!doctype html>\n' + html`<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${p.title}</title>
<meta name="description" content="${p.description}">
${p.index === false ? html`<meta name="robots" content="noindex">` : html`<link rel="canonical" href="${url}"><meta name="robots" content="index, follow, max-image-preview:large">`}
<meta name="theme-color" content="#0b1518">
<meta name="color-scheme" content="dark">
<meta property="og:type" content="${p.type ?? 'website'}"><meta property="og:locale" content="tr_TR"><meta property="og:site_name" content="${site.name}">
<meta property="og:title" content="${p.title}"><meta property="og:description" content="${p.description}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Sisli bir vadide sudan yükselen bazalt sütunlar, gerçek zamanlı 3D sahne">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/rss+xml" title="${site.name} gündem" href="/feed.xml">
${p.scene ? html`<link rel="preload" as="image" href="/sahne.webp" media="(min-width: 700px)" fetchpriority="high"><link rel="preload" as="image" href="/sahne-dar.webp" media="(max-width: 699px)" fetchpriority="high">` : ''}
<link rel="stylesheet" href="${assets.css}">
<script type="module" src="${assets.js}"></script>
${p.ld ? html`<script type="application/ld+json">${json(p.ld)}</script>` : ''}
</head>
<body${p.scene ? html` class="has-scene"` : ''}>
<a class="skip" href="#icerik">İçeriğe geç</a>
<header class="top">
<a class="brand" href="/">${mark}<span>${site.name}</span></a>
<nav aria-label="Ana menü"><button class="menu" type="button" aria-expanded="false" aria-controls="menu">Menü</button>
<ul id="menu">${domains.map((d) => html`<li><a href="/#${d.id}">${d.nav}</a></li>`)}<li><a href="/gundem"${p.path.startsWith('/gundem') ? html` aria-current="page"` : ''}>Gündem</a></li><li><a href="/#iletisim">İletişim</a></li></ul></nav>
</header>
<main id="icerik">${p.body}</main>
<footer class="foot"><span>${site.name}</span><ul><li><a href="mailto:${site.email}">${site.email}</a></li><li><a href="${site.github}" rel="me noopener">GitHub</a></li><li><a href="/feed.xml">RSS</a></li><li><a href="/gizlilik">Gizlilik</a></li></ul></footer>
</body></html>`
}

const system = (s: System, i: number) => html`<article class="system">
<header><h4>${s.title}</h4><p>${s.kind}</p></header>
<dl><div><dt>Sorun</dt><dd>${s.problem}</dd></div><div><dt>Yapı</dt><dd>${s.build}</dd></div><div><dt>Sonuç</dt><dd>${s.result}</dd></div></dl>
<ul class="stack" aria-label="Kullanılan teknolojiler">${s.stack.map((t) => html`<li>${t}</li>`)}</ul>
</article>`

const cpig = html`<div class="shots">
<figure><img src="/isler/cpig-aksam.webp" width="1600" height="900" loading="lazy" decoding="async" alt="CPIG motorunda gün batımında Fethiye kordonu: palmiyeler, tekneler ve sudan yansıyan güneş"><figcaption>CPIG, akşam 19.45. Motorun doğrudan çıktısı.</figcaption></figure>
<figure><img src="/isler/cpig-gunduz.webp" width="1600" height="900" loading="lazy" decoding="async" alt="CPIG motorunda gündüz: bisiklet yolu, yürüyen insanlar ve dijital ekranlar"><figcaption>Aynı kordon, 17.30.</figcaption></figure>
</div>`

const console3d = html`<form class="console" aria-label="Motor denetimi" hidden>
<fieldset><legend>Çizim aşaması</legend><div class="seg">
${[['0', 'Tel kafes'], ['1', 'Yüzey yönü'], ['2', 'Biçim'], ['3', 'Son görüntü']].map(([v, t]) => html`<label><input type="radio" name="stage" value="${v}"${v === '3' ? html` checked` : ''}><span>${t}</span></label>`)}
</div></fieldset>
<label class="range"><span>Günün saati</span><output name="clock">Otomatik</output><input type="range" name="hour" min="0" max="24" step="0.25" value="18"></label>
<label class="range"><span>Sis</span><output name="fog">1,0</output><input type="range" name="mist" min="0" max="3" step="0.1" value="1"></label>
<dl class="stats"><div><dt>Kare/sn</dt><dd data-stat="fps">0</dd></div><div><dt>Üçgen</dt><dd data-stat="triangles">0</dd></div><div><dt>Parçacık</dt><dd data-stat="particles">0</dd></div><div><dt>Arayüz</dt><dd data-stat="backend"></dd></div></dl>
</form>`

const live = html`<section class="live" aria-labelledby="canli" hidden>
<h3 id="canli">Bu sayfayı sunan makine</h3><p>Ölçüm saniyede bir gelir ve arkadaki kabin ışıklarını sürer.</p>
<div class="cores" aria-hidden="true"></div>
<dl><div><dt>İşlemci</dt><dd data-live="cpu">0</dd></div><div><dt>Bellek</dt><dd data-live="mem">0</dd></div><div><dt>Olay gecikmesi</dt><dd data-live="loop">0</dd></div><div><dt>İstek/sn</dt><dd data-live="rps">0</dd></div><div><dt>İzleyen</dt><dd data-live="viewers">0</dd></div><div><dt>Açık kalma</dt><dd data-live="up">0</dd></div></dl>
</section>`

const domain = (d: Domain, i: number, telemetry: boolean) => html`<section class="domain" id="${d.id}" aria-labelledby="${d.id}-b">
<div class="stage" data-stop="${i}"><div class="stage-in"><div class="copy">
${i === 0 ? html`<h1 id="${d.id}-b">${hero.title}</h1><p>${hero.lead}</p>` : html`<h2 id="${d.id}-b">${d.title}</h2><p>${d.lead}</p>`}
</div>${i === 0 ? console3d : ''}${d.id === 'sunucu' && telemetry ? live : ''}</div></div>
<div class="sheet"><div class="wrap">
${i === 0 ? html`<header class="intro"><h2>${d.title}</h2><p>${d.lead}</p></header>${cpig}` : ''}
<ul class="practices">${d.practices.map((p) => html`<li><h3>${p.title}</h3><p>${p.text}</p></li>`)}</ul>
<div class="systems"><h3>Kurulan sistemler</h3>${d.systems.map(system)}</div>
<p class="standards"><span>Başvurulan standart ve arayüzler</span> ${d.standards.join(', ')}</p>
</div></div></section>`

const newsItem = (e: Entry) => html`<li><a href="${e.kind === 'yazi' ? `/gundem/${e.slug}` : e.url}"${e.kind === 'haber' ? html` rel="noopener" lang="${e.lang}"` : ''}>${e.title}</a><p><span>${e.topic}</span> <span>${e.source_name ?? site.name}</span> ${date(e.published)}</p></li>`

export const home = (news: Entry[], telemetry: boolean) => layout({
  title: `${site.title} | ${site.name}`, description: site.description, path: '/', scene: true,
  ld: {
    '@context': 'https://schema.org', '@graph': [
      { '@type': 'WebSite', '@id': `${config.siteUrl}/#site`, url: `${config.siteUrl}/`, name: site.name, inLanguage: 'tr', description: site.description, publisher: { '@id': `${config.siteUrl}/#kisi` } },
      { '@type': 'Person', '@id': `${config.siteUrl}/#kisi`, name: site.person, url: `${config.siteUrl}/`, email: site.email, sameAs: [site.github], knowsAbout: domains.map((d) => d.title) },
    ],
  },
  body: html`<div class="scene" aria-hidden="true"><canvas></canvas></div>
${domains.map((d, i) => domain(d, i, telemetry))}
<section class="sheet plain" aria-labelledby="yontem"><div class="wrap">
<h2 id="yontem">Bir sistem nasıl canlıya çıkar?</h2>
<ol class="method">${method.map((m) => html`<li><h3>${m.title}</h3><p>${m.text}</p></li>`)}</ol>
<dl class="facts">${facts.map((f) => html`<div><dt>${f.label}</dt><dd>${f.value}</dd></div>`)}</dl>
${news.length ? html`<div class="news"><h2>Gündem</h2><p>Bu alanların resmî kaynaklarından kendiliğinden derlenir.</p><ul class="list">${news.map(newsItem)}</ul><a class="more" href="/gundem">Bütün gündem</a></div>` : ''}
</div></section>
<section class="stage end" id="iletisim" data-stop="5" aria-labelledby="ilet"><div class="stage-in"><div class="copy"><h2 id="ilet">Kurulacak bir sistem mi var?</h2><p>Ne yapması gerektiğini ve bugün nerede tıkandığını yazın.</p><a class="cta" href="mailto:${site.email}">${site.email}</a></div></div></section>`,
})

const doc = (title: string, body: Raw) => html`<div class="doc"><div class="wrap"><h1>${title}</h1>${body}</div></div>`

export function agenda(items: Entry[], topics: string[], topic: string, page: number, more: boolean) {
  const link = (t: string, n = 1) => `/gundem${t || n > 1 ? '?' : ''}${[t && `konu=${encodeURIComponent(t)}`, n > 1 && `sayfa=${n}`].filter(Boolean).join('&')}`
  return layout({
    title: `${topic ? `${topic} gündemi` : 'Gündem'} | ${site.name}`, path: link(topic, page),
    description: '3D grafik, yapay zekâ, otomasyon, sunucu ve güvenlik alanlarında resmî kaynaklardan derlenen güncel haberler ve yazılar.',
    body: doc('Gündem', html`<nav class="topics" aria-label="Konular"><a href="/gundem"${!topic ? html` aria-current="true"` : ''}>Tümü</a>${topics.map((t) => html`<a href="${link(t)}"${t === topic ? html` aria-current="true"` : ''}>${t}</a>`)}</nav>
${items.length ? html`<ul class="list full">${items.map((e) => html`<li><a href="${e.kind === 'yazi' ? `/gundem/${e.slug}` : e.url}"${e.kind === 'haber' ? html` rel="noopener" lang="${e.lang}"` : ''}>${e.title}</a>${e.summary ? html`<p class="sum" lang="${e.lang}">${e.summary}</p>` : ''}<p><span>${e.topic}</span> <span>${e.source_name ?? site.name}</span> ${date(e.published)}</p></li>`)}</ul>` : html`<p>Bu konuda henüz kayıt yok.</p>`}
<nav class="pages" aria-label="Sayfalar">${page > 1 ? html`<a rel="prev" href="${link(topic, page - 1)}">Daha yeni</a>` : ''}${more ? html`<a rel="next" href="${link(topic, page + 1)}">Daha eski</a>` : ''}</nav>`),
  })
}
export const post = (e: Entry) => layout({
  title: `${e.title} | ${site.name}`, description: e.summary || e.title, path: `/gundem/${e.slug}`, type: 'article',
  ld: { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: e.title, datePublished: new Date(e.published).toISOString(), inLanguage: 'tr', author: { '@type': 'Person', name: site.person }, mainEntityOfPage: `${config.siteUrl}/gundem/${e.slug}` },
  body: doc(e.title, html`<p class="meta">${e.topic}, ${date(e.published)}</p><div class="prose">${prose(e.body)}</div><p><a href="/gundem">Gündeme dön</a></p>`),
})
export const privacy = () => layout({
  title: `Gizlilik | ${site.name}`, description: 'Bu sitenin hangi veriyi işlediği.', path: '/gizlilik',
  body: doc('Gizlilik', html`<div class="prose"><p>Bu site ziyaretçi çerezi, reklam ve izleme kodu kullanmaz. Yazı tipleri ve bütün dosyalar aynı sunucudan gelir.</p>
<p>Seçtiğiniz grafik ayarı yalnızca kendi tarayıcınızda saklanır. IP adresi, isteklerin sınırlandırılması için bellekte kısa süre tutulur ve veritabanına yazılmaz.</p>
<p>E-posta gönderirseniz iletiniz yalnızca yanıt vermek için kullanılır.</p></div>`),
})
export const failure = (code: number, title: string, text: string) => layout({
  title: `${title} | ${site.name}`, description: text, path: '/', index: false,
  body: html`<div class="doc fail"><div class="wrap"><p class="code">${code || ''}</p><h1>${title}</h1><p>${text}</p><p><a class="cta" href="/">Ana sayfaya dön</a></p></div></div>`,
})
