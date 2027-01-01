// Dünya sahnesinin yüzeyini hazırlar: NASA gündüz, gece ve bulut görüntüleri ile yükseklik verisinden ışığı, gölgesi ve
// bulutu işlenmiş iki küre yüzeyi üretir. Ağır hesap burada bir kez yapılır; ekran kartına yalnızca hazır yüzeyi göstermek kalır.
// Ham veri .cache/world altında tutulur; eksikse indirilir (yaklaşık 500 MB). Çıktı: public/world/ (npm run world)
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import sharp from 'sharp'
import { axes, EXTENT, GAIN, R, views } from '../web/engine/worlds/globe.ts'

const raw = '.cache/world/v3/', out = 'public/world/'
// Bütün dünya: derecede 60 piksel, 10×5 karo.
const T = 2160, W = T * 10, H = T * 5
const days = ['2023-09-21', '2023-09-22', '2023-09-24']
const M = 8192, Z = 5

async function download() {
  mkdirSync(raw, { recursive: true }); mkdirSync(out, { recursive: true })
  const gibs = `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&WIDTH=${T}&HEIGHT=${T}&FORMAT=image/jpeg&LAYERS=`
  const files = [...['milkyway', 'hiptyc'].map((f) => [`${f}_2020_8k.exr`, `https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/${f}_2020_8k.exr`]), ['moon.jpg', 'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_2k.jpg']]
  for (let x = 0; x < 10; x++) for (let y = 0; y < 5; y++) {
    const box = `&BBOX=${x * 36 - 180},${54 - y * 36},${x * 36 - 144},${90 - y * 36}`
    files.push([`day-${x}-${y}.jpg`, `${gibs}BlueMarble_ShadedRelief_Bathymetry${box}`], [`night-${x}-${y}.jpg`, `${gibs}VIIRS_Black_Marble${box}&TIME=2016-01-01`])
    for (const d of days) files.push([`${d}-${x}-${y}.jpg`, `${gibs}VIIRS_SNPP_CorrectedReflectance_TrueColor${box}&TIME=${d}`])
  }
  for (let x = 0; x < 2 ** Z; x++) for (let y = 0; y < 2 ** Z; y++) files.push([`t-${x}-${y}.png`, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`])
  const missing = files.filter(([f]) => !existsSync(raw + f))
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let j; (j = missing.pop());) for (let n = 1; ; n++) try {
      const r = await fetch(j[1], { signal: AbortSignal.timeout(90000) })
      if (!r.ok || !/image|octet|exr/.test(r.headers.get('content-type') ?? 'image')) throw new Error(`${j[0]}: ${r.status} ${r.headers.get('content-type')}`)
      writeFileSync(`${raw}${j[0]}.part`, Buffer.from(await r.arrayBuffer())); renameSync(`${raw}${j[0]}.part`, raw + j[0])
      break
    } catch (e) { if (n === 5) throw e; await new Promise((ok) => setTimeout(ok, n * 1500)) }
  }))
}

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const linear = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
const coded = Uint8Array.from({ length: 4097 }, (_, i) => { const c = i / 4096; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)) })

/** Bir karoyu açar: gündüz, şehir ışığı ve bulut. */
async function unpack(x, y, { day, night, cloud }) {
  const read = (n) => sharp(`${raw}${n}-${x}-${y}.jpg`).removeAlpha().toColourspace('srgb').raw().toBuffer()
  const [d, lamps, ...sky] = await Promise.all([read('day'), read('night'), ...days.map(read)])
  for (let v = 0; v < T; v++) {
    const lat = Math.abs(90 - ((y * T + v + 0.5) / H) * 180), fade = clamp(1 - (lat - 72) / 9)
    for (let u = 0; u < T; u++) {
      const j = (v * T + u) * 3, o = (y * T + v) * W + x * T + u
      day[o * 3] = d[j]; day[o * 3 + 1] = d[j + 1]; day[o * 3 + 2] = d[j + 2]
      night[o] = clamp((lamps[j] - lamps[j + 2] * 0.72 - 12) * 2.6, 0, 255)
      // Bulut: yerin kendi parlaklığının ve renginin üstünde kalan beyazlık. Eksik uydu şeridi tam siyahtır; öteki gün doldurur.
      const sea = d[j + 2] - d[j] > 24, floor = sea ? 30 : Math.max(Math.min(d[j], d[j + 1], d[j + 2]) * 0.85, 26)
      let first = -1, sum = 0, n = 0, most = 0
      for (const s of sky) {
        const r = s[j], g = s[j + 1], b = s[j + 2]
        if (r + g + b < 6) continue
        const low = Math.min(r, g, b), k = Math.max(0, low - floor - (Math.max(r, g, b) - low) * (sea ? 0.5 : 1.1))
        if (first < 0) first = k; else { sum += k; n++; most = Math.max(most, k) }
      }
      // Denizdeki güneş parlaması da beyazdır ama günden güne yer değiştirir: öteki günlerde izi yoksa bulut değildir.
      if (sea && n && first > 0 && first < 150) first = Math.min(first, most * 1.25 + 8)
      cloud[o] = first < 0 ? 0 : clamp((Math.max(first, n ? (sum / n) * 0.25 : 0) - 10) * 1.3, 0, 255) * fade
    }
  }
}
async function unpackHeight(x, y, { height }) {
  const { data, info } = await sharp(`${raw}t-${x}-${y}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let v = 0; v < 256; v++) for (let u = 0; u < 256; u++) {
    const o = (v * 256 + u) * info.channels
    height[(y * 256 + v) * M + x * 256 + u] = Math.max(0, data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768)
  }
}

// Havanın güneş ışığını süzmesi; sahnedeki hava katmanıyla aynı ölçüler.
const HR = 0.034, HM = 0.016, beta = [1.55, 3.6, 8.6]
const chapman = (h0, h, mu) => {
  const X = R / h0, k = h / h0, c = Math.sqrt(k + X)
  if (mu > 0) return (c / (c * mu + 1)) * Math.exp(-k) * h0
  const x0 = Math.sqrt(Math.max(1 - mu * mu, 1e-4)) * (k + X)
  return Math.max(Math.sqrt(x0) * 2 * Math.exp(Math.min(X - x0, 40)) - (c / (1 - c * mu)) * Math.exp(-k), 0) * h0
}
const sift = (h, mu) => { const r = chapman(HR, h, mu), m = chapman(HM, h, mu) * 1.87; return beta.map((b) => Math.exp(-b * r - m)) }
// Beyaz ayarı öğle güneşine göredir.
const noon = sift(0, 1), sunlight = (h, mu) => sift(h, mu).map((c, k) => c / noon[k])

function bake(part, N, y0, y1, { day, night, halo, cloud, height, target }) {
  const [C, X, Y] = axes(part), eye = views[part].eye, L = Math.hypot(...views[part].sun), S = views[part].sun.map((v) => v / L)
  const one = (a, fx, fy, w, h) => {
    fx -= 0.5; fy = clamp(fy - 0.5, 0, h - 1.001)
    const x = Math.floor(fx), y = fy | 0, u = fx - x, v = fy - y, p = ((x % w) + w) % w, q = (p + 1) % w
    return (a[y * w + p] * (1 - u) + a[y * w + q] * u) * (1 - v) + (a[(y + 1) * w + p] * (1 - u) + a[(y + 1) * w + q] * u) * v
  }
  const rgb = [0, 0, 0]
  const colour = (fx, fy) => {
    fx -= 0.5; fy = clamp(fy - 0.5, 0, H - 1.001)
    const x = Math.floor(fx), y = fy | 0, u = fx - x, v = fy - y, p = ((x % W) + W) % W, q = (p + 1) % W
    const a = (y * W + p) * 3, b = (y * W + q) * 3, c = a + W * 3, d = b + W * 3
    for (let k = 0; k < 3; k++) rgb[k] = (linear[day[a + k]] * (1 - u) + linear[day[b + k]] * u) * (1 - v) + (linear[day[c + k]] * (1 - u) + linear[day[d + k]] * u) * v
  }
  const rise = (lon, lat) => {
    const s = Math.sin(clamp(lat, -1.48, 1.48))
    return one(height, (lon / (2 * Math.PI) + 0.5) * M, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * M, M, M)
  }
  const veil = (lon, lat) => one(cloud, (lon / (2 * Math.PI) + 0.5) * W, (0.5 - lat / Math.PI) * H, W, H) / 255
  const body = (v) => smooth(0.03, 0.72, v)
  for (let j = y0; j < y1; j++) for (let i = 0; i < N; i++) {
    const px = (((i + 0.5) / N) * 2 - 1) * EXTENT, py = (1 - ((j + 0.5) / N) * 2) * EXTENT, rho = Math.hypot(px, py)
    if (rho > EXTENT * 1.01) continue
    const cos = 1 - rho * rho / 2, k = Math.sqrt((1 + cos) / 2)
    const n = [0, 1, 2].map((a) => C[a] * cos + (X[a] * px + Y[a] * py) * k)
    const lat = Math.asin(clamp(n[1], -1, 1)), lon = Math.atan2(-n[2], n[0]), wide = Math.max(Math.cos(lat), 0.05)
    const E = [-Math.sin(lon), 0, -Math.cos(lon)], U = [-Math.cos(lon) * n[1], wide, Math.sin(lon) * n[1]]
    const mu = n[0] * S[0] + n[1] * S[1] + n[2] * S[2], se = E[0] * S[0] + E[2] * S[2], sn = U[0] * S[0] + U[1] * S[1] + U[2] * S[2], sl = Math.hypot(se, sn) || 1
    /** Güneşe doğru d radyan ötesi. */
    const go = (d) => [lon + (se / sl) * d / wide, lat + (sn / sl) * d]
    const fx = (lon / (2 * Math.PI) + 0.5) * W, fy = (0.5 - lat / Math.PI) * H
    colour(fx, fy)
    const [r, g, b] = rgb, sea = smooth(0.012, 0.05, b - r * 1.15), grey = r * 0.3 + g * 0.55 + b * 0.15

    // Dağlar: gerçek yükseklikten eğim; güneş alçaldıkça gölge belirginleşir.
    let bump = 0
    if (sea < 1) {
      const d = 0.00085
      bump = clamp(-((rise(lon + d / wide, lat) - rise(lon - d / wide, lat)) * se + (rise(lon, lat + d) - rise(lon, lat - d)) * sn) * 0.00042, -0.75, 0.75)
    }
    const light = sunlight(0, mu), edge = smooth(-0.06, 0.16, mu), day01 = Math.max(mu, 0)
    const lit = Math.max(day01 ** 0.8 + bump * (0.35 + 0.65 * (1 - day01)) * smooth(-0.02, 0.1, mu), 0)

    // Bulut: güneşe doğru üst üste gelen örtü kendi gölgesini yapar, yer de bulutun gölgesinde kalır.
    const v = veil(lon, lat), cover = body(v)
    let over = 0
    const stretch = 1 / Math.max(mu, 0.16)
    if (mu > -0.1) for (let s = 1; s <= 5; s++) over += Math.max(veil(...go(0.0009 * s * stretch ** 0.6)) - v * 0.92, 0)
    const self = Math.exp(-over * 0.85), shade = 1 - 0.6 * (body(veil(...go(0.0018 * stretch))) * 0.6 + body(veil(...go(0.0036 * stretch))) * 0.4) * (1 - cover)

    // Denizde güneşin yolu: kamera ile güneşin ortasına bakan dalgalar.
    const view = [eye[0] - n[0] * R, eye[1] - n[1] * R, eye[2] - n[2] * R], vl = Math.hypot(...view), hv = view.map((c, a) => c / vl + S[a]), hl = Math.hypot(...hv)
    const mirror = Math.max((n[0] * hv[0] + n[1] * hv[1] + n[2] * hv[2]) / hl, 0), glint = (mirror ** 900 * 0.5 + mirror ** 90 * 0.16) * smooth(0, 0.1, mu)

    const dark = smooth(0.06, -0.1, mu), lamp = (one(night, fx, fy, W, H) / 255) ** 1.25, far = one(halo, fx / 16, fy / 16, W / 16, H / 16) / 255
    const sat = (c, s) => Math.max(grey + (c - grey) * s, 0)
    const leaf = smooth(0, 0.03, g - Math.max(r, b) * 0.98)
    const calm = 1 / (0.62 + grey * 2.2), land = [sat(r, 1.45) * (1.72 - leaf * 0.15) * calm, sat(g, 1.45) * (1.62 + leaf * 0.35) * calm, sat(b, 1.45) * 1.66 * calm], water = [r * 0.7, g * 1.5 + 0.004, b * 1.9 + 0.01]
    const warm = [1, 0.66, 0.33], glow = [1, 0.5, 0.17], night3 = [0.13, 0.2, 0.38]
    for (let a = 0; a < 3; a++) {
      const sun = light[a] * edge
      let c = (land[a] * lit * (1 - sea) + (water[a] * day01 ** 0.8 + glint) * sea) * sun * shade
      c += rgb[a] * night3[a] * (0.35 + 1.6 * smooth(-0.3, 0.15, mu))
      c += (warm[a] * lamp * 2.6 + glow[a] * far * 0.5) * dark * (1 - cover * 0.8)
      const top = (day01 ** 0.7 * 0.9 + 0.1 * edge) * sun * (0.22 + 0.78 * self) * (0.62 + 0.62 * v) + night3[a] * (0.06 + 0.5 * smooth(-0.18, 0.2, mu)) + glow[a] * far * dark * 0.12
      target[(j * N + i) * 3 + a] = coded[Math.round(clamp((c + (top - c) * cover * 0.97) / GAIN) * 4096)]
    }
  }
}

/** Gökyüzü: gerçek Samanyolu ve yıldız ölçümleri, açılıştaki bakışın ortasını merkez alan eşit alanlı izdüşümle. */
async function stars() {
  const { FloatType } = await import('three'), { EXRLoader } = await import('three/addons/loaders/EXRLoader.js')
  const open = (name) => { const f = readFileSync(`${raw}${name}_2020_8k.exr`); return new EXRLoader().setDataType(FloatType).parse(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength)) }
  const band = open('milkyway'), dots = open('hiptyc'), N = 4096, sky = Buffer.alloc(N * N * 3)
  const unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l) }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const frame = (a, b) => { const x = unit(a), z = unit(cross(x, b)); return [x, cross(z, x), z] }
  // Gökadanın merkezi ve kolu, yazının arkasındaki boş gökyüzünden geçer. Bakış eksenleri: sağ, yukarı, ileri.
  const from = frame([-0.62, 0.02, 1], [-0.3, 1, 1]), to = frame([-0.105, -0.536, 0.838], [0.436, 0.729, 0.528]).map((v, i) => (i === 2 ? v.map((c) => -c) : v))
  const tap = (e, fx, fy, k) => {
    const w = e.width, h = e.height, ch = e.data.length / (w * h), x = Math.floor(fx), y = clamp(Math.floor(fy), 0, h - 2), u = fx - x, v = clamp(fy - y), p = ((x % w) + w) % w, q = (p + 1) % w, at = (a, b) => e.data[((h - 1 - b) * w + a) * ch + k]
    return (at(p, y) * (1 - u) + at(q, y) * u) * (1 - v) + (at(p, y + 1) * (1 - u) + at(q, y + 1) * u) * v
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const px = (((i + 0.5) / N) * 2 - 1) * EXTENT, py = (1 - ((j + 0.5) / N) * 2) * EXTENT, r2 = px * px + py * py
    if (r2 > EXTENT * EXTENT * 1.01) continue
    const k = Math.sqrt(1 - r2 / 4), v = [px * k, py * k, 1 - r2 / 2], a = from.map((f) => f[0] * v[0] + f[1] * v[1] + f[2] * v[2])
    const q = [0, 1, 2].map((c) => to[0][c] * a[0] + to[1][c] * a[1] + to[2][c] * a[2])
    const fx = (Math.atan2(q[2], q[0]) / (2 * Math.PI) + 0.5) * band.width - 0.5, fy = (Math.acos(clamp(q[1], -1, 1)) / Math.PI) * band.height - 0.5
    for (let c = 0; c < 3; c++) sky[(j * N + i) * 3 + c] = coded[Math.round(clamp(Math.max(tap(band, fx, fy, c) - 0.006, 0) ** 1.28 * [0.92, 0.95, 1.2][c] + tap(dots, fx, fy, c) * 0.9) * 4096)]
  }
  for (const [w, tag] of [[4096, '-4k'], [2048, '-2k']]) await sharp(sky, { raw: { width: N, height: N, channels: 3 } }).resize(w).webp({ quality: 84, smartSubsample: true, effort: 5 }).toFile(`${out}stars${tag}.webp`)
}

if (!isMainThread) {
  sharp.concurrency(1)
  parentPort.on('message', async ([job, ...args]) => { await ({ unpack, unpackHeight, bake })[job](...args, workerData); parentPort.postMessage(0) })
} else {
  const N = Number(process.env.SIZE ?? 6144), parts = (process.env.PART ?? '0,1').split(',').map(Number)
  await download()
  if (process.env.ONLY === 'sky') { await stars(); process.exit() }
  const share = (n, A = Uint8Array) => new A(new SharedArrayBuffer(n * A.BYTES_PER_ELEMENT))
  const maps = { day: share(W * H * 3), night: share(W * H), halo: share((W / 16) * (H / 16)), cloud: share(W * H), height: share(M * M, Uint16Array), target: share(N * N * 3) }
  const crew = Array.from({ length: Math.min(8, availableParallelism()) }, () => new Worker(new URL(import.meta.url), { workerData: maps }))
  for (const w of crew) w.on('error', (e) => { throw e })
  const run = (jobs) => Promise.all(crew.map(async (w) => {
    for (let j; (j = jobs.shift());) await new Promise((ok) => { w.once('message', ok); w.postMessage(j) })
  }))
  const grid = (w, h, name) => Array.from({ length: w * h }, (_, i) => [name, i % w, (i / w) | 0])
  // Ham haritalar bir kez açılır; renk denemeleri için hazır hâli saklanır.
  const kept = ['day', 'night', 'cloud', 'height'], store = (k) => `${raw}${k}.bin`
  if (process.env.KEEP && kept.every((k) => existsSync(store(k)))) for (const k of kept) Buffer.from(maps[k].buffer).set(readFileSync(store(k)))
  else {
    await run([...grid(10, 5, 'unpack'), ...grid(2 ** Z, 2 ** Z, 'unpackHeight')])
    if (process.env.KEEP) for (const k of kept) writeFileSync(store(k), Buffer.from(maps[k].buffer))
  }
  maps.halo.set(await sharp(Buffer.from(maps.night.buffer), { raw: { width: W, height: H, channels: 1 }, limitInputPixels: false }).resize(W / 16, H / 16, { kernel: 'cubic' }).blur(1.6).toColourspace('b-w').raw().toBuffer())
  for (const part of parts) {
    maps.target.fill(0)
    await run(Array.from({ length: Math.ceil(N / 64) }, (_, i) => ['bake', part, N, i * 64, Math.min(N, i * 64 + 64)]))
    const whole = () => sharp(Buffer.from(maps.target.buffer), { raw: { width: N, height: N, channels: 3 }, limitInputPixels: false })
    for (const [w, tag, quality] of [[6144, '-6k', 82], [4096, '-4k', 84], [2048, '-2k', 84]]) if (w <= N)
      await whole().resize(w, w, { kernel: 'lanczos3' }).sharpen({ sigma: 0.8, m1: 0.5, m2: 1.4 }).webp({ quality, smartSubsample: true, effort: 5 }).toFile(`${out}globe-${part}${tag}.webp`)
  }
  await Promise.all(crew.map((w) => w.terminate()))
  await stars()
  if (process.env.SIZE) process.exit()

  await sharp(`${raw}moon.jpg`).webp({ quality: 88 }).toFile(`${out}moon.webp`)
  for (const f of readdirSync(out)) console.log(f, Math.round(statSync(out + f).size / 1024), 'KB')
}
