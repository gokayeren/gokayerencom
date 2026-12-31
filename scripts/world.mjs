// Gerçek dünya verisini sahneye çevirir: OpenStreetMap binaları, kıyı ve yollar; NASA gündüz ve gece görüntüleri.
// Ham veri .cache/world altında tutulur; eksikse indirilir. Çıktı: public/world/
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const raw = '.cache/world/', out = 'public/world/'
mkdirSync(raw, { recursive: true }); mkdirSync(out, { recursive: true })
const near = '40.6995,-74.0205,40.7185,-73.9965'
const queries = {
  b: `(way["building"](${near});way["building:part"](${near}););out tags geom;`,
  l: `(way["leisure"="park"](${near});way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)$"](${near}););out tags geom;`,
  far: `way["building"]["height"~"^([6-9][0-9]|[1-9][0-9][0-9])"](40.688,-74.055,40.768,-73.955);out tags geom;`,
  coast: `way["natural"="coastline"](40.655,-74.08,40.785,-73.93);out geom;`,
}
const gibs = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=4096&HEIGHT=2048&FORMAT=image/jpeg&LAYERS='
const get = async (file, url, body) => {
  if (existsSync(raw + file)) return
  const r = await fetch(url, body && { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:80];${body}` }) })
  if (!r.ok) throw new Error(`${file}: ${r.status}`)
  writeFileSync(raw + file, Buffer.from(await r.arrayBuffer()))
}
await Promise.all([
  ...Object.entries(queries).map(([k, q]) => get(`${k}.json`, 'https://overpass-api.de/api/interpreter', q)),
  get('day.jpg', `${gibs}BlueMarble_ShadedRelief_Bathymetry`), get('night.jpg', `${gibs}VIIRS_Black_Marble&TIME=2016-01-01`),
])
const read = (k) => JSON.parse(readFileSync(`${raw}${k}.json`, 'utf8')).elements

// Metre cinsinden yerel düzlem: x doğu, z güney.
const lat0 = 40.709, lon0 = -74.0085, kx = 111320 * Math.cos(lat0 * Math.PI / 180), kz = 110950
const pt = (g) => [(g.lon - lon0) * kx, -(g.lat - lat0) * kz]
const area = (r) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1] }, 0) / 2
const center = (r) => [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length]
const inside = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const simplify = (r, tol) => {
  for (let done = false; !done && r.length > 3;) {
    done = true
    for (let i = 0; i < r.length && r.length > 3; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length]
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1
      if (Math.abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / len < tol) { r.splice(i, 1); done = false; i-- }
    }
  }
  return r
}
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }
const building = (e, tol) => {
  const t = e.tags, ring = e.geometry.slice(0, -1).map(pt)
  const height = num(t.height) || num(t['building:levels']) * 3.6 || 12
  const peak = ['pyramidal', 'dome', 'hipped', 'round'].includes(t['roof:shape']) ? num(t['roof:height']) || Math.min(8, height * 0.2) : 0
  if (ring.length < 3) return null
  const r = simplify(ring, tol)
  if (area(r) > 0) r.reverse()
  return { ring: r, area: Math.abs(area(r)), at: center(r), min: num(t.min_height) || num(t['building:min_level']) * 3.6, height, peak: Math.min(peak, height) }
}
const skip = new Set(['construction', 'proposed', 'roof', 'no'])
const els = read('b')
const parts = els.filter((e) => e.tags['building:part'] && e.tags['building:part'] !== 'no' && !e.tags.building).map((e) => building(e, 0.5)).filter(Boolean)
const shells = els.filter((e) => e.tags.building && !skip.has(e.tags.building)).map((e) => building(e, 0.6)).filter(Boolean)
// OpenStreetMap kuralı: parçaları çizilmiş binanın dış hattı ayrıca çizilmez.
const whole = shells.filter((b) => parts.reduce((a, p) => a + (inside(p.at, b.ring) ? p.area : 0), 0) < b.area * 0.5)
const seen = (p) => p[0] > -1013 && p[0] < 1013 && p[1] > -1055 && p[1] < 1055
const far = read('far').filter((e) => !skip.has(e.tags.building)).map((e) => building(e, 2.5)).filter((b) => b && !seen(b.at))
const list = [...whole, ...parts, ...far].filter((b) => b.height - b.min > 1.5 && b.area > 12)
const data = []
for (const b of list) {
  // Çevre yapıların ortalama yüksekliği: sokak dibinin ne kadar ışık aldığı önceden hesaplanır.
  let sum = 0, n = 0
  for (const o of list) { const d = Math.hypot(o.at[0] - b.at[0], o.at[1] - b.at[1]); if (o !== b && d < 70 && o.min < 5) { sum += o.height; n++ } }
  const q = (v) => Math.round(v * 4)
  data.push(b.ring.length, q(b.min), q(b.height), q(b.peak), Math.round(n ? sum / n : 0), far.includes(b) ? 1 : 0, ...b.ring.flat().map(q))
}
writeFileSync(`${out}city.bin`, Buffer.from(Int16Array.from(data).buffer))

const land = read('l')
const roads = land.filter((e) => e.tags.highway && !e.tags.tunnel && !e.tags.bridge)
const width = { motorway: 20, trunk: 20, primary: 16, secondary: 13, tertiary: 11 }
const segs = []
for (const e of roads) { const g = e.geometry.map(pt); for (let i = 1; i < g.length; i++) if (Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]) > 12 && seen(g[i])) segs.push(...[...g[i - 1], ...g[i]].map((v) => Math.round(v * 4))) }
writeFileSync(`${out}roads.bin`, Buffer.from(Int16Array.from(segs).buffer))

/** Kıyı çizgisini çizer, bilinen bir deniz noktasından doldurur; kalan yer karadır. */
const coast = read('coast')
const layer = async (px, size, cx, cz, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${cx - size / 2} ${cz - size / 2} ${size} ${size}">${body}</svg>`
  return sharp(Buffer.from(svg)).resize(px, px).extractChannel('alpha').raw().toBuffer()
}
const path = (e) => e.geometry.map(pt).map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')
const mask = async (px, size, cx, cz, seeds) => {
  const line = await layer(px, size, cx, cz, coast.map((e) => `<path d="M${path(e)}" fill="none" stroke="#fff" stroke-width="${size / px * 1.6}"/>`).join(''))
  const sea = new Uint8Array(px * px), stack = seeds.map(([x, z]) => Math.round((z - cz + size / 2) / size * px) * px + Math.round((x - cx + size / 2) / size * px))
  while (stack.length) {
    const i = stack.pop()
    if (sea[i] || line[i] > 90) continue
    sea[i] = 1
    const x = i % px
    if (x) stack.push(i - 1); if (x < px - 1) stack.push(i + 1); if (i >= px) stack.push(i - px); if (i < px * (px - 1)) stack.push(i + px)
  }
  return sea.map((v) => (v ? 0 : 255))
}
const px = 2048, size = 2600
const [ground, road, park, wide] = await Promise.all([
  mask(px, size, 0, 0, [[-1200, 1200]]),
  layer(px, size, 0, 0, roads.map((e) => `<path d="M${path(e)}" fill="none" stroke="#fff" stroke-linecap="round" stroke-width="${width[e.tags.highway] ?? 9}"/>`).join('')),
  layer(px, size, 0, 0, land.filter((e) => e.tags.leisure).map((e) => `<path d="M${path(e)}Z" fill="#fff"/>`).join('')),
  mask(1024, 12000, 0, -1000, [[-1200, 1200], [900, 700]]),
])
const rgb = Buffer.alloc(px * px * 3)
for (let i = 0; i < px * px; i++) { rgb[i * 3] = ground[i]; rgb[i * 3 + 1] = road[i]; rgb[i * 3 + 2] = park[i] }
await sharp(rgb, { raw: { width: px, height: px, channels: 3 } }).webp({ quality: 80, smartSubsample: true }).toFile(`${out}ground.webp`)
await sharp(Buffer.from(wide), { raw: { width: 1024, height: 1024, channels: 1 } }).webp({ quality: 80 }).toFile(`${out}coast.webp`)

// Dünya: gece görüntüsünden yalnızca şehir ışıkları alınır, mavi zemin atılır.
for (const [w, tag] of [[4096, ''], [2048, '-small']]) {
  await sharp(`${raw}day.jpg`).resize(w).webp({ quality: 78 }).toFile(`${out}day${tag}.webp`)
  const { data: n, info } = await sharp(`${raw}night.jpg`).resize(w).raw().toBuffer({ resolveWithObject: true })
  const light = Buffer.alloc(info.width * info.height)
  for (let i = 0; i < light.length; i++) light[i] = Math.max(0, Math.min(255, (n[i * 3] - n[i * 3 + 2] * 0.72 - 14) * 2.6))
  await sharp(light, { raw: { width: info.width, height: info.height, channels: 1 } }).webp({ quality: 80 }).toFile(`${out}night${tag}.webp`)
}
console.log(`${whole.length} bina, ${parts.length} parça, ${far.length} ufuk binası, ${segs.length / 4} yol parçası`)
for (const f of ['city.bin', 'roads.bin', 'ground.webp', 'coast.webp', 'day.webp', 'night.webp', 'day-small.webp', 'night-small.webp']) console.log(f, statSync(out + f).size)
