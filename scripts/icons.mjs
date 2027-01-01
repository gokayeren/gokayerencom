// Uygulama ikonları: açılıştaki Dünya'nın kendisi. Sahnenin yüzey görüntüsünden (public/world) küre olarak çizilir: npm run icons
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { EXTENT, GAIN } from '../web/engine/worlds/globe.ts'

const dir = new URL('../public/', import.meta.url).pathname, N = 1024
const { data: skin, info } = await sharp(`${dir}world/globe-0-2k.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const clamp = (v) => Math.min(1, Math.max(0, v)), linear = (c) => ((c / 255 + 0.055) / 1.055) ** 2.4
const AIR = [0.16, 0.5, 1]

/** Küre, saydam zeminde. `small`: sekme boyu; gece yüzü ve kenar ışığı açılır, yoksa koyu sekmede yarısı kaybolur. */
function globe(small) {
  const out = Buffer.alloc(N * N * 4), r = N / 2 - 2
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5 - N / 2) / r, y = (j + 0.5 - N / 2) / r, d = Math.hypot(x, y), o = (j * N + i) * 4
    if (d > 1.004) continue
    const z = Math.sqrt(Math.max(0, 1 - Math.min(d, 0.994) ** 2)), k = Math.sqrt(2 / (1 + z)) / (EXTENT * 2)
    const u = Math.min(info.width - 1, Math.max(0, Math.round((x * k + 0.5) * info.width))), v = Math.min(info.height - 1, Math.max(0, Math.round((y * k + 0.5) * info.height)))
    const light = clamp(0.5 + x * 0.6), rim = (1 - z) ** (small ? 2.2 : 3.5) * (small ? 0.35 + light * 0.6 : 0.1 + light * 0.8)
    const c = [0, 1, 2].map((q) => linear(skin[(v * info.width + u) * info.channels + q]) * GAIN * (small ? 1.25 : 1.1) + AIR[q] * (rim + (small ? 0.05 : 0.006)))
    const grey = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
    for (let q = 0; q < 3; q++) { const w = Math.max(0, grey + (c[q] - grey) * (small ? 1.45 : 1.2)); out[o + q] = Math.round(255 * clamp(w / (1 + w * 0.25)) ** (1 / 2.2)) }
    out[o + 3] = Math.round(255 * clamp((1.002 - d) * r / 2))
  }
  return sharp(out, { raw: { width: N, height: N, channels: 4 } }).png().toBuffer()
}
const [large, tab] = await Promise.all([globe(false), globe(true)])
const png = (image) => image.png({ compressionLevel: 9 }).toBuffer()
const clear = (source, size) => png(sharp(source).resize(size, size, { kernel: 'lanczos3' }).sharpen({ sigma: 0.5 }))
/** Telefon simgesi zemin ister: küre uzay siyahının ortasında durur. */
const ground = async (size, part) => png(sharp({ create: { width: size, height: size, channels: 3, background: '#05080d' } }).composite([{ input: await clear(large, Math.round(size * part)) }]))

const sizes = [16, 32, 48], icons = await Promise.all(sizes.map((s) => clear(tab, s)))
const head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
let at = head.length
icons.forEach((b, n) => { const o = 6 + n * 16; head[o] = head[o + 1] = sizes[n]; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length })
writeFileSync(`${dir}favicon.ico`, Buffer.concat([head, ...icons]))
writeFileSync(`${dir}favicon.png`, await clear(tab, 96))
writeFileSync(`${dir}icon-192.png`, await clear(large, 192))
writeFileSync(`${dir}icon-512.png`, await clear(large, 512))
writeFileSync(`${dir}apple-touch-icon.png`, await ground(180, 0.84))
// Maskelenen ikonda çizim güvenli alanda (%80) kalır.
writeFileSync(`${dir}icon-maskable.png`, await ground(512, 0.76))
