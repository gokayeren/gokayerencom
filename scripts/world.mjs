// Dünya sahnesinin gerçek verisini hazırlar: NASA gündüz, gece ve uydu bulutu görüntüleri, yükseklik, Ay ve Samanyolu.
// Ham veri .cache/world altında tutulur; eksikse indirilir. Çıktı: public/world/ (npm run world)
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { FloatType } from 'three'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'

sharp.cache(false)
const raw = '.cache/world/v2/', out = 'public/world/'
mkdirSync(raw, { recursive: true }); mkdirSync(out, { recursive: true })
const gibs = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&WIDTH=4096&HEIGHT=4096&FORMAT=image/jpeg&LAYERS='
const svs = 'https://svs.gsfc.nasa.gov/vis/a000000/'
// Aynı haftanın üç günü: uydu izlerinin arasında kalan boşluk ve güneş parlaması günden güne yer değiştirir.
const days = ['2023-09-21', '2023-09-22', '2023-09-24']
const files = [['stars.exr', `${svs}a004800/a004851/milkyway_2020_4k.exr`], ['moon.jpg', `${svs}a004700/a004720/lroc_color_2k.jpg`]]
for (const i of [0, 1]) {
  const box = `&BBOX=${i * 180 - 180},-90,${i * 180},90`
  files.push([`day-${i}.jpg`, `${gibs}BlueMarble_ShadedRelief_Bathymetry${box}`], [`night-${i}.jpg`, `${gibs}VIIRS_Black_Marble${box}&TIME=2016-01-01`])
  for (const d of days) files.push([`sky-${d}-${i}.jpg`, `${gibs}VIIRS_SNPP_CorrectedReflectance_TrueColor${box}&TIME=${d}`])
}
for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) files.push([`t-${x}-${y}.png`, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/4/${x}/${y}.png`])
const missing = files.filter(([f]) => !existsSync(raw + f))
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let j; (j = missing.pop());) {
    const r = await fetch(j[1])
    if (!r.ok) throw new Error(`${j[0]}: ${r.status}`)
    writeFileSync(raw + j[0], Buffer.from(await r.arrayBuffer()))
  }
}))

const W = 8192, H = 4096, N = W * H
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v)
/** İki yarım küre görüntüsünü 8192×4096 tek haritaya birleştirir. */
const join = async (name) => {
  const halves = await Promise.all([0, 1].map((i) => sharp(`${raw}${name}-${i}.jpg`).removeAlpha().raw().toBuffer()))
  const a = Buffer.allocUnsafe(N * 3)
  for (let y = 0; y < H; y++) for (const i of [0, 1]) halves[i].copy(a, (y * W + i * 4096) * 3, y * 4096 * 3, (y + 1) * 4096 * 3)
  return a
}
const sizes = [[8192, '-8k'], [4096, '-4k'], [2048, '-2k']]
const save = (data, channels, name, quality) => Promise.all(sizes.map(([w, tag]) =>
  sharp(data, { raw: { width: W, height: H, channels }, limitInputPixels: false }).resize(w, w / 2, { kernel: 'lanczos3' }).webp({ quality, smartSubsample: true, effort: 4 }).toFile(`${out}${name}${tag}.webp`)))

const day = await join('day')
// Bulut: yerin kendi parlaklığının ve renginin üstünde kalan beyazlık.
const views = await Promise.all(days.map((d) => join(`sky-${d}`)))
const cloud = Buffer.allocUnsafe(N)
for (let i = 0, j = 0; i < N; i++, j += 3) {
  const floor = Math.max(Math.min(day[j], day[j + 1], day[j + 2]) * 0.72, 22)
  let first = -1, sum = 0, n = 0
  for (const s of views) {
    const r = s[j], g = s[j + 1], b = s[j + 2]
    // Eksik uydu şeridi tam siyahtır; öteki gün doldurur.
    if (r + g + b < 6) continue
    const low = Math.min(r, g, b), v = Math.max(0, low - floor - (Math.max(r, g, b) - low) * 1.1)
    if (first < 0) first = v; else { sum += v; n++ }
  }
  const v = first < 0 ? 0 : Math.max(first, n ? (sum / n) * 0.35 : 0)
  cloud[i] = clamp((v - 16) * 1.42)
}
views.length = 0
// Kutuplarda uydu görüntüsü yoktur; örtü kenara doğru söner.
for (let y = 0; y < H; y++) {
  const lat = Math.abs(90 - (y / H) * 180), k = lat > 72 ? Math.max(0, 1 - (lat - 72) / 9) : 1
  if (k < 1) for (let x = 0; x < W; x++) cloud[y * W + x] *= k
}

// Yükseklik: web merkatör karolarından enlem-boylam ızgarasına. Karekök eğrisi alçak araziye de ayrıntı bırakır.
const M = 4096, merc = new Float32Array(M * M)
await Promise.all(Array.from({ length: 256 }, async (_, k) => {
  const tx = k % 16, ty = k >> 4
  const { data, info } = await sharp(`${raw}t-${tx}-${ty}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const o = (y * 256 + x) * info.channels
    merc[(ty * 256 + y) * M + tx * 256 + x] = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768
  }
}))
const height = Buffer.allocUnsafe(N)
for (let y = 0; y < H; y++) {
  const lat = Math.max(-85, Math.min(85, 90 - ((y + 0.5) / H) * 180)) * Math.PI / 180
  const fy = Math.min(M - 1.001, Math.max(0, (0.5 - Math.log(Math.tan(Math.PI / 4 + lat / 2)) / (2 * Math.PI)) * M - 0.5)), y0 = fy | 0, v = fy - y0
  for (let x = 0; x < W; x++) {
    const fx = (x + 0.5) / 2 - 0.5, x0 = Math.floor(fx), u = fx - x0, p = (x0 + M) % M, q = (x0 + 1) % M
    const h = (merc[y0 * M + p] * (1 - u) + merc[y0 * M + q] * u) * (1 - v) + (merc[(y0 + 1) * M + p] * (1 - u) + merc[(y0 + 1) * M + q] * u) * v
    height[y * W + x] = h <= 0 ? 0 : clamp(Math.sqrt(h / 7000) * 255)
  }
}
// Gece görüntüsünden yalnızca şehir ışıkları alınır, mavi zemin atılır.
const dark = await join('night'), night = Buffer.allocUnsafe(N)
for (let i = 0; i < N; i++) night[i] = clamp((dark[i * 3] - dark[i * 3 + 2] * 0.72 - 14) * 2.6)

await save(day, 3, 'day', 82)
await save(cloud, 1, 'cloud', 80)
await save(night, 1, 'night', 82)
await save(height, 1, 'height', 84)

// Samanyolu: geniş aralıklı görüntü, koyu tonları koruyan karekök eğrisiyle 8 bite iner.
const file = readFileSync(`${raw}stars.exr`)
const exr = new EXRLoader().setDataType(FloatType).parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
const w0 = exr.width, h0 = exr.height, ch = exr.data.length / (w0 * h0), sky = Buffer.allocUnsafe(w0 * h0 * 3)
for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) for (let k = 0; k < 3; k++)
  sky[((h0 - 1 - y) * w0 + x) * 3 + k] = clamp(Math.sqrt(Math.max(0, exr.data[(y * w0 + x) * ch + k])) * 255)
for (const [w, tag] of [[4096, '-4k'], [2048, '-2k']]) await sharp(sky, { raw: { width: w0, height: h0, channels: 3 } }).resize(w).webp({ quality: 84, smartSubsample: true }).toFile(`${out}stars${tag}.webp`)
await sharp(`${raw}moon.jpg`).webp({ quality: 88 }).toFile(`${out}moon.webp`)
for (const f of readdirSync(out)) console.log(f, Math.round(statSync(out + f).size / 1024), 'KB')
