// favicon.svg dosyasından bütün uygulama ikonlarını üretir: npm run icons
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
const dir = new URL('../public/', import.meta.url).pathname
const svg = readFileSync(`${dir}favicon.svg`, 'utf8')
const square = svg.replace(' rx="7"', '')
const png = (source, size) => sharp(Buffer.from(source), { density: 1200 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer()
writeFileSync(`${dir}icon-192.png`, await png(svg, 192))
writeFileSync(`${dir}icon-512.png`, await png(svg, 512))
writeFileSync(`${dir}apple-touch-icon.png`, await png(square, 180))
// Maskelenen ikonda çizim güvenli alanda (%80) kalır.
const inner = await png(square, 400)
writeFileSync(`${dir}icon-maskable.png`, await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0b1518' } }).composite([{ input: inner }]).png().toBuffer())
const small = await png(svg, 32)
const head = Buffer.alloc(22)
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head[6] = 32; head[7] = 32
head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(small.length, 14); head.writeUInt32LE(22, 18)
writeFileSync(`${dir}favicon.ico`, Buffer.concat([head, small]))
