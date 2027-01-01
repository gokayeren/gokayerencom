// Kutup sahnesinin dağlarını ve karını hazırlar: gerçek Lyngen Alpleri yükseklik verisi, üstüne kar, kaya, ay ışığı ve gölge.
// Ağır hesap burada bir kez yapılır. Ham veri .cache/polar altında tutulur. Çıktı: public/polar/ (npm run polar)
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import sharp from 'sharp'
import { COLS, GAIN, lamps, LOW, MOON, ROWS, SPAN, warp } from '../web/engine/worlds/snow.ts'

const raw = '.cache/polar/', out = 'public/polar/'
// Sahnenin ortasının haritadaki yeri, bakış yönü (derece, kuzeyden saat yönünde), bir birimin metre karşılığı ve dikey oran.
const place = { lat: Number(process.env.LAT ?? 69.475), lon: Number(process.env.LON ?? 19.72), turn: Number(process.env.TURN ?? 95), scale: Number(process.env.SCALE ?? 15), tall: Number(process.env.TALL ?? 1.12), floor: Number(process.env.FLOOR ?? 60) }
const Z = 13, TILES = 8, D = TILES * 256
const STEP = 0.2, X0 = -262, Z0 = -232, GW = 2621, GH = 2111, C = 2, CW = Math.ceil(GW / C), CH = Math.ceil(GH / C)

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), soft = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }
const hsh = (x, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 }
const val = (x, z) => {
  const X = Math.floor(x), Y = Math.floor(z), e = (v) => v * v * v * (v * (v * 6 - 15) + 10), u = e(x - X), v = e(z - Y)
  const a = hsh(X, Y), b = hsh(X + 1, Y), c = hsh(X, Y + 1), d = hsh(X + 1, Y + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const fbm = (x, z, n = 4) => { let s = 0, a = 0.5; for (let o = 0; o < n; o++) { s += (val(x, z) - 0.5) * a; a *= 0.5; x = x * 2.03 + 17.1; z = z * 2.03 + 9.7 } return s }
const tap = (a, w, h, x, y) => {
  x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001)
  const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * w + i
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v
}
const rad = Math.PI / 180, moon = [Math.sin(MOON[1] * rad) * Math.cos(MOON[0] * rad), Math.sin(MOON[0] * rad), -Math.cos(MOON[1] * rad) * Math.cos(MOON[0] * rad)]
const mapAt = (lat, lon) => { const n = 2 ** Z; return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2) * n] }
const [mx, my] = mapAt(place.lat, place.lon), ox = Math.round(mx) - TILES / 2, oy = Math.round(my) - TILES / 2, meters = (40075016 * Math.cos(place.lat * rad)) / 2 ** Z / 256

/** Göl önde, gerçek dağlar arkada ve yanlarda; kapının önü düzdür. */
function shape(x, z, dem) {
  const shore = 27 + Math.sin(x * 0.07) * 3 + val(x * 0.09, 3) * 5, apron = soft(17, 9, Math.abs(x)) * soft(-14, -4, z)
  const c = Math.cos(place.turn * rad), s = Math.sin(place.turn * rad), ahead = -z * place.scale / meters, side = x * place.scale / meters
  const h = Math.max(tap(dem, D, D, (mx - ox) * 256 + side * c + ahead * s, (my - oy) * 256 + side * s - ahead * c) - place.floor, 0) / place.scale * place.tall
  const far = Math.max(soft(-4, -95, z), soft(34, 120, Math.abs(x)) * soft(75, -35, z))
  const rise = soft(shore, shore - 9, z) * 3.4 + soft(2, -60, z) * 9 + h * far
  // Rüzgârın yığdığı kar: geniş tümsekler ve ay ışığında okunan uzun dalgalar.
  const wave = fbm(x * 0.05 + 3, z * 0.05, 3) * 3.4 + fbm(x * 0.07 + z * 0.03, z * 0.24 - x * 0.06 + 40, 4) * 1.1
  return -1.6 + rise * (1 - apron) + (wave + 0.9) * soft(shore, shore - 12, z) * (1 - apron * 0.94) + apron * soft(shore, shore - 9, z) * 3.4
}
/** Kapı yapısının gölge için üst yüksekliği. */
function building(x, z) {
  let top = -99
  if (z > -21.5 && z < 4.8 && Math.abs(x) < 9) top = 1.4 + 19 * clamp((9 - Math.abs(x)) / 1.6)
  for (const s of [-1, 1]) { const a = s * 0.32, dx = x - s * 12.4, dz = z - 8, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a); if (Math.abs(u) < 0.7 && Math.abs(v) < 7.5) top = Math.max(top, 7.1) }
  return top
}
const jobs = {
  raise(y0, y1, { dem, field }) {
    for (let j = y0; j < y1; j++) for (let i = 0; i < GW; i++) field[j * GW + i] = shape(X0 + i * STEP, Z0 + j * STEP, dem)
  },
  /** Kaya yüzeyi: dik yerlere kırık ve katman kabartısı. */
  carve(y0, y1, { field, land, block }) {
    for (let j = y0; j < y1; j++) for (let i = 0; i < GW; i++) {
      const k = j * GW + i, x = X0 + i * STEP, z = Z0 + j * STEP, h = field[k]
      const gx = (field[j * GW + Math.min(GW - 1, i + 4)] - field[j * GW + Math.max(0, i - 4)]) / (8 * STEP), gz = (field[Math.min(GH - 1, j + 4) * GW + i] - field[Math.max(0, j - 4) * GW + i]) / (8 * STEP)
      const steep = soft(0.55, 1.3, Math.hypot(gx, gz))
      // Oluklar: yamacın enine değişen, boyuna süren kabartı.
      const g = Math.hypot(gx, gz) + 1e-4, sx = gx / g, sz = gz / g; let rib = 0
      for (let s = -5; s <= 5; s++) rib += val((x + sx * s * 1.5) * 0.42, (z + sz * s * 1.5) * 0.42)
      const rough = (rib / 11 - 0.5) * 5.5 + fbm(x * 0.5 + 7, z * 0.5 + h * 0.3, 4) * 1.3
      land[k] = h + steep * rough
      if (j % C === 0 && i % C === 0) block[(j / C) * CW + i / C] = Math.max(land[k], building(x, z))
    }
  },
  /** Ay gölgesi ve gökyüzüne açıklık. */
  shade(y0, y1, { block, land, sun, open }) {
    const S = STEP * C, flat = Math.hypot(moon[0], moon[2]), dx = moon[0] / flat, dz = moon[2] / flat, climb = moon[1] / flat
    for (let j = y0; j < y1; j++) for (let i = 0; i < CW; i++) {
      const k = j * CW + i, h = land[Math.min(GH - 1, j * C) * GW + Math.min(GW - 1, i * C)] + 0.06
      let lit = 1
      for (let d = 0.5; d < 190 && lit > 0; d *= 1.045, d += 0.25) { const x = i + (dx * d) / S, y = j + (dz * d) / S; if (x < 0 || y < 0 || x > CW - 2 || y > CH - 2) break; lit = Math.min(lit, 0.5 + ((h + climb * d - tap(block, CW, CH, x, y)) / d) * 16) }
      sun[k] = clamp(lit) * 255
      let sky = 0
      for (let a = 0; a < 14; a++) {
        const c = Math.cos(a * 0.4488 + 0.2), s = Math.sin(a * 0.4488 + 0.2); let top = 0
        for (let d = 0.7; d < 55; d *= 1.42) { const x = i + (c * d) / S, y = j + (s * d) / S; if (x < 0 || y < 0 || x > CW - 2 || y > CH - 2) break; top = Math.max(top, (tap(block, CW, CH, x, y) - h) / d) }
        sky += 1 - top / Math.hypot(1, top)
      }
      open[k] = (sky / 14) * 255
    }
  },
  paint(N, y0, y1, { land, sun, open, target }) {
    const at = (x, z) => tap(land, GW, GH, (x - X0) / STEP, (z - Z0) / STEP), coarse = (a, x, z) => tap(a, CW, CH, (x - X0) / STEP / C, (z - Z0) / STEP / C) / 255
    const lights = lamps.map(([x, z]) => [x, at(x, z) + 1.5, z])
    // Lamba direklerinin ince gölgesi
    const flat = Math.hypot(moon[0], moon[2]), ux = moon[0] / flat, uz = moon[2] / flat, climb = moon[1] / flat
    const post = (x, h, z) => { let k = 1; for (const [lx, ly, lz] of lights) { const a = lx - x, b = lz - z, d = a * ux + b * uz; if (d < 0 || d > 6) continue; const side = Math.abs(a * uz - b * ux), y = h + climb * d - ly, blur = 0.1 + d * 0.03; k = Math.min(k, soft(0.16, 0.2 + blur, Math.hypot(side, y * 0.9)), y < 0 ? soft(0.03, 0.08 + blur, side) * 0.8 + 0.2 : 1) } return k }
    for (let j = y0; j < y1; j++) for (let i = 0; i < N; i++) {
      const [x, z] = warp(((i + 0.5) / N) * 2 - 1, ((j + 0.5) / N) * 2 - 1), h = at(x, z), e = 0.16 + Math.hypot(x, z) * 0.0016
      const gx = (at(x + e, z) - at(x - e, z)) / (2 * e), gz = (at(x, z + e) - at(x, z - e)) / (2 * e), w = e * 9
      const wide = (at(x + w, z) + at(x - w, z) + at(x, z + w) + at(x, z - w)) / 4 - h, GX = (at(x + w, z) - at(x - w, z)) / (2 * w), GZ = (at(x, z + w) - at(x, z - w)) / (2 * w), slope = Math.hypot(GX, GZ)
      // Yamaç aşağı akan izler: çığ olukları ve rüzgârın çizdiği kar.
      let run = 0
      if (slope > 0.25) { const sx = GX / slope, sz = GZ / slope; for (let s = -9; s <= 9; s++) { const X = x + sx * s * 0.8, Y = z + sz * s * 0.8; run += val(X * 1.5, Y * 1.5) * 0.6 + val(X * 3.9 + 50, Y * 3.9) * 0.4 } run = (run / 19 - 0.5) * 5 }
      const mix = fbm(x * 0.11 + 5, z * 0.11, 4), fine = fbm(x * 1.3, z * 1.3 + h * 0.8, 3)
      // Kar dik duvarda ve sırtın rüzgâr alan yanında tutunamaz; kaya basamaklarında ince çizgi olarak kalır.
      const ledge = soft(0.55, 0.8, val(h * 1.15 + fbm(x * 0.2, z * 0.2, 3) * 5, 7)) * 0.34
      const bare = soft(-0.1, 0.16, Math.hypot(gx, gz) * 0.2 + slope * 0.8 - 1.08 - clamp(wide / w, -0.35, 0.35) * 2.6 + mix * 0.55 + run * 0.62 + fine * 0.45 - ledge)
      const nl = 1 / Math.hypot(1, gx, gz), n = [-gx * nl, nl, -gz * nl]
      const moonlit = Math.max(n[0] * moon[0] + n[1] * moon[1] + n[2] * moon[2], 0) * coarse(sun, x, z) * post(x, h, z), sky = coarse(open, x, z)
      const strata = val(h * 0.55 + fbm(x * 0.07, z * 0.07, 3) * 6, 2), stone = 0.022 + strata ** 2 * 0.13 + clamp(fine + 0.15) * 0.16 + clamp(run * 0.5) * 0.06
      const white = 0.8 + run * 0.05 * soft(0.3, 0.8, slope) + mix * 0.08
      const albedo = [stone * 1.02 * bare + white * 0.93 * (1 - bare), stone * bare + white * 0.965 * (1 - bare), stone * 1.05 * bare + white * (1 - bare)]
      // Kuzey ışığı yukarıdan ve arkadan yeşil, gökyüzü her yandan koyu mavi vurur.
      const green = Math.max(n[1] * 0.75 - n[2] * 0.62 + 0.1, 0) * sky, blue = (0.45 + 0.55 * n[1]) * sky
      const gate = Math.hypot(x, h - 6, z - 4), ember = Math.exp(-gate * 0.13) * soft(-4, 6, z) * 0.6 * (0.45 + 0.55 * Math.max((-x * n[0] + (7 - h) * n[1] + (3 - z) * n[2]) / (gate + 0.1), 0))
      let glow = 0
      for (const [lx, ly, lz] of lights) { const a = lx - x, b = ly - h, c = lz - z, d2 = a * a + b * b + c * c; if (d2 < 90) glow += (Math.max(a * n[0] + b * n[1] + c * n[2], 0) / Math.sqrt(d2) + 0.08) / (d2 + 0.9) * (1 - d2 / 90) }
      const light = [moonlit * 0.74 + blue * 0.045 + green * 0.012 + ember + glow * 1.15, moonlit * 0.92 + blue * 0.1 + green * 0.085 + ember * 0.24 + glow * 0.56, moonlit * 1.2 + blue * 0.19 + green * 0.05 + ember * 0.07 + glow * 0.2]
      for (let c = 0; c < 3; c++) { const v = clamp((albedo[c] * light[c]) / GAIN); target[(j * N + i) * 3 + c] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) + 0.5 }
    }
  },
}

/** Yakın plan kar dokusu: kenarları birleşen dalga ve taneler. Kırmızı ve yeşil eğim, mavi kristaldir. */
async function grains() {
  const N = 1024, h = new Float32Array(N * N)
  const loop = (x, y, px, py, s) => { const X = Math.floor(x), Y = Math.floor(y), e = (v) => v * v * (3 - 2 * v), u = e(x - X), v = e(y - Y), g = (a, b) => hsh((((a % px) + px) % px) + s, (((b % py) + py) % py) + s * 3); return (g(X, Y) * (1 - u) + g(X + 1, Y) * u) * (1 - v) + (g(X, Y + 1) * (1 - u) + g(X + 1, Y + 1) * u) * v }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, bend = (loop(u * 4, v * 4, 4, 4, 11) - 0.5) * 1.3 + (loop(u * 9, v * 9, 9, 9, 5) - 0.5) * 0.3
    const a = loop(u * 4 + bend * 0.4, v * 17 + bend, 4, 17, 23), b = loop(u * 9 + bend * 0.5, v * 41 + bend * 1.6, 9, 41, 31)
    h[y * N + x] = a * 9 + b * 5 + loop(u * 64, v * 64, 64, 64, 41) * 1.5 + loop(u * 190, v * 190, 190, 190, 43) * 0.9 + loop(u * 420, v * 420, 420, 420, 47) * 0.6
  }
  const px = Buffer.alloc(N * N * 3)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, r = y * N + ((x + 1) % N), d = ((y + 1) % N) * N + x, s = hsh(x >> 1, (y >> 1) + 900)
    px[k * 3] = clamp(128 + (h[r] - h[k]) * 210, 0, 255); px[k * 3 + 1] = clamp(128 + (h[d] - h[k]) * 210, 0, 255); px[k * 3 + 2] = s > 0.985 ? 255 : s * 60
  }
  await sharp(px, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 88, smartSubsample: true }).toFile(`${out}grain.webp`)
}

if (!isMainThread) parentPort.on('message', ([job, ...args]) => { jobs[job](...args, workerData); parentPort.postMessage(0) })
else {
  mkdirSync(raw, { recursive: true }); mkdirSync(out, { recursive: true })
  const N = Number(process.env.SIZE ?? 4096), share = (n, A) => new A(new SharedArrayBuffer(n * A.BYTES_PER_ELEMENT))
  const maps = { dem: share(D * D, Float32Array), field: share(GW * GH, Float32Array), land: share(GW * GH, Float32Array), block: share(CW * CH, Float32Array), sun: share(CW * CH, Uint8Array), open: share(CW * CH, Uint8Array), target: share(N * N * 3, Uint8Array) }
  // Aynı anda en çok 6 indirme: sunucu fazlasında bağlantıyı kesiyor.
  const todo = Array.from({ length: TILES * TILES }, (_, k) => k)
  const load = async (k) => {
    const i = k % TILES, j = (k / TILES) | 0, name = `${raw}${Z}-${ox + i}-${oy + j}.png`
    if (!existsSync(name)) { const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${ox + i}/${oy + j}.png`); if (!r.ok) throw new Error(`${name}: ${r.status}`); writeFileSync(name, Buffer.from(await r.arrayBuffer())) }
    const { data, info } = await sharp(name).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const o = (y * 256 + x) * info.channels; maps.dem[(j * 256 + y) * D + i * 256 + x] = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768 }
  }
  await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await load(todo.shift()) }))
  const crew = Array.from({ length: Math.min(8, availableParallelism()) }, () => new Worker(new URL(import.meta.url), { workerData: maps }))
  for (const w of crew) w.on('error', (e) => { throw e })
  const run = (name, rows, ...args) => { const list = Array.from({ length: Math.ceil(rows / 48) }, (_, i) => [name, ...args, i * 48, Math.min(rows, i * 48 + 48)]); return Promise.all(crew.map(async (w) => { for (let j; (j = list.shift());) await new Promise((ok) => { w.once('message', ok); w.postMessage(j) }) })) }
  await run('raise', GH); await run('carve', GH); await run('shade', CH); await run('paint', N, N)
  await Promise.all(crew.map((w) => w.terminate()))
  const grid = new Uint16Array((COLS + 1) * (ROWS + 1)); let top = 0
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) { const [x, z] = warp((i / COLS) * 2 - 1, (j / ROWS) * 2 - 1), h = tap(maps.land, GW, GH, (x - X0) / STEP, (z - Z0) / STEP); top = Math.max(top, h); grid[j * (COLS + 1) + i] = clamp((h - LOW) / SPAN) * 65535 }
  writeFileSync(`${out}height.bin`, Buffer.from(grid.buffer))
  for (const [w, tag] of [[4096, '-4k'], [2048, '-2k']]) if (w <= N) await sharp(Buffer.from(maps.target.buffer), { raw: { width: N, height: N, channels: 3 } }).resize(w, w, { kernel: 'lanczos3' }).sharpen({ sigma: 0.7, m1: 0.4, m2: 1.1 }).webp({ quality: 84, smartSubsample: true, effort: 5 }).toFile(`${out}land${tag}.webp`)
  await grains()
  console.log('en yüksek', top.toFixed(1)); for (const f of readdirSync(out)) console.log(f, Math.round(statSync(out + f).size / 1024), 'KB')
}
