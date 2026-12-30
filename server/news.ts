import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { XMLParser } from 'fast-xml-parser'
import { all, audit, one, run, setting, type Source } from './db.ts'
import { config } from './config.ts'

const blocked = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) blocked.addSubnet(net, bits)
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) blocked.addSubnet(net, bits, 'ipv6')

/** Akış adresi yalnızca https ve genel internet olabilir; iç ağa istek atılmaz. */
export async function assertPublic(raw: string) {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username || (url.port && url.port !== '443')) throw new Error('Only https addresses are allowed')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const found = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true })
  for (const { address, family } of found) {
    const v4 = address.toLowerCase().startsWith('::ffff:') ? address.slice(7) : ''
    if (v4 ? !isIP(v4) || blocked.check(v4) : blocked.check(address, family === 6 ? 'ipv6' : 'ipv4')) throw new Error('Private network addresses are not allowed')
  }
  return url
}

const maxBytes = 6_000_000
async function download(raw: string, etag: string | null) {
  let url = await assertPublic(raw)
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, {
      redirect: 'manual', signal: AbortSignal.timeout(45_000),
      headers: { 'user-agent': 'feed-reader/1.0', accept: 'application/atom+xml, application/rss+xml, application/xml;q=0.9, text/xml;q=0.8', ...(etag ? { 'if-none-match': etag } : {}) },
    })
    if (res.status === 304) return null
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel()
      url = await assertPublic(new URL(res.headers.get('location')!, url).href)
      continue
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const parts: Uint8Array[] = []
    let size = 0
    for await (const part of res.body!) {
      if ((size += part.length) > maxBytes) throw new Error('The feed is too large')
      parts.push(part)
    }
    return { xml: Buffer.concat(parts).toString('utf8'), etag: res.headers.get('etag') }
  }
  throw new Error('Too many redirects')
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: true, htmlEntities: true, trimValues: true })
const list = (v: any): any[] => (v == null ? [] : Array.isArray(v) ? v : [v])
const text = (v: any): string => (v == null ? '' : typeof v === 'object' ? text(v['#text']) : String(v))
export const plain = (html: string) => html
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')
  .replace(/&(?:nbsp|#160);/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim()
const cut = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…')

export type FeedItem = { title: string; url: string; summary: string; published: number }
export function parseFeed(xml: string): FeedItem[] {
  const doc = parser.parse(xml)
  const raw = doc.feed ? list(doc.feed.entry) : list(doc.rss?.channel?.item ?? doc['rdf:RDF']?.item)
  if (!doc.feed && !doc.rss && !doc['rdf:RDF']) throw new Error('Not an RSS or Atom feed')
  return raw.flatMap((item) => {
    const link = doc.feed
      ? list(item.link).find((l) => !l['@rel'] || l['@rel'] === 'alternate')?.['@href']
      : text(item.link) || text(item.guid)
    const title = cut(plain(text(item.title)), 180)
    const when = Date.parse(text(item.published ?? item.pubDate ?? item['dc:date'] ?? item.updated))
    if (!title || !Number.isFinite(when) || !URL.canParse(link) || new URL(link).protocol !== 'https:') return []
    // Kaynağın metni kopyalanmaz: yalnızca başlık, çok kısa tanıtım ve asıl habere bağlantı.
    return [{ title, url: new URL(link).href, summary: cut(plain(text(item.description ?? item.summary)), 150), published: Math.min(when, Date.now()) }]
  })
}

/** Çok yayın yapan kaynak listeyi doldurmasın: her günden en yeni iki kayıt alınır. */
export function balance(items: FeedItem[]) {
  const days = new Map<string, number>()
  return items.sort((a, b) => b.published - a.published).filter((i) => {
    const day = new Date(i.published).toISOString().slice(0, 10), n = (days.get(day) ?? 0) + 1
    days.set(day, n)
    return n <= 2
  })
}

export async function runSource(source: Source) {
  try {
    const got = await download(source.url, source.etag)
    let added = 0
    if (got) {
      const fresh = Date.now() - Number(setting('keepDays')) * 86400_000
      const items = balance(parseFeed(got.xml).filter((i) => i.published > fresh)).slice(0, 12)
      for (const i of items)
        added += Number(run(`INSERT OR IGNORE INTO entry(kind, source_id, source_name, url, title, summary, topic, status, published, created)
          VALUES('news', ?, ?, ?, ?, ?, ?, ?, ?, ?)`, source.id, source.name, i.url, i.title, i.summary, source.topic,
          source.auto ? 'published' : 'pending', i.published, Date.now()).changes)
    }
    run('UPDATE source SET last_run = ?, last_error = NULL, etag = COALESCE(?, etag) WHERE id = ?', Date.now(), got?.etag ?? null, source.id)
    return added
  } catch (e) {
    run('UPDATE source SET last_run = ?, last_error = ? WHERE id = ?', Date.now(), String((e as Error).message).slice(0, 200), source.id)
    return 0
  }
}

let busy: Promise<number> | null = null
/** Aynı anda tek tur çalışır; ikinci istek süren turu bekler. */
export const runNews = () => (busy ??= (async () => {
  try {
    const counts = await Promise.all(all<Source>('SELECT * FROM source WHERE active = 1').map(runSource))
    const added = counts.reduce((a, b) => a + b, 0)
    run(`DELETE FROM entry WHERE kind = 'news' AND published < ?`, Date.now() - Number(setting('keepDays')) * 86400_000)
    if (added) audit('news', `${added} new items`)
    return added
  } finally { busy = null }
})())

export function scheduleNews() {
  const tick = () => {
    const last = one<{ t: number | null }>('SELECT MAX(last_run) t FROM source WHERE active = 1')?.t ?? 0
    if (setting('news') === '1' && Date.now() - last >= config.newsMinutes * 60_000) void runNews()
  }
  tick()
  return setInterval(tick, 60_000)
}
