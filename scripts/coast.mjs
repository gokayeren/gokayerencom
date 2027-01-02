// Kordon turunun filmini CPIG motorundan kare kare çeker: node scripts/coast.mjs <CPIG klasörü> [tall|wide] [saat]
// (Chrome, NVIDIA kart ve ffmpeg gerekir; CPIG'de `pnpm install` yapılmış ve site-embed dalı açık olmalıdır.)
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const [cpig, shape = 'tall', hour = '19.25'] = process.argv.slice(2)
if (!cpig) throw new Error('Kullanım: node scripts/coast.mjs <CPIG klasörü> [tall|wide] [saat]')
const [w, h] = shape === 'tall' ? [720, 1280] : [1920, 1080], out = join(import.meta.dirname, '..', 'public', 'coast', `tour-${shape}`)
// Telefon eğimiyle ağır ağır ilerlerken kareler seçilmesin diye sık çekilir: kare başına 6 cm, yürüyüş hızında.
const FRAMES = 400, STEP = 1 / 24, PORT = 5181

const server = spawn(join(cpig, 'node_modules', '.bin', 'vite'), ['--port', String(PORT), '--strictPort'], { cwd: cpig, stdio: 'ignore' })
const site = `http://localhost:${PORT}`
try {
  for (let i = 0; ; i++) { try { await fetch(site); break } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 200)) } }
  const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(`${site}/data/scene.json`)
  await page.evaluate(async ([w, h, start, step]) => {
    const { createCoast } = await import('/src/embed.ts')
    const canvas = document.createElement('canvas'), c = await createCoast(canvas, { data: '/data/', start, film: true })
    c.resize(w, h, 1); c.jump(0); await c.prepare()
    for (let i = 0; i < 60; i++) c.frame(step)
    window.shoot = async (p) => {
      c.travel(p); c.frame(step)
      const bytes = new Uint8Array(await (await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.97))).arrayBuffer())
      let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
      return btoa(s)
    }
  }, [w, h, Number(hour) * 60, STEP])
  // Sık anahtar kare: her noktaya ileri geri anında gidilir.
  const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '31', '-g', '6', '-keyint_min', '6', '-sc_threshold', '0', '-bf', '0', '-vf', 'scale=out_range=tv,format=yuv420p', '-movflags', '+faststart', `${out}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = new Promise((ok, no) => film.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())))
  // Kamera hedefi yumuşak izler; hedef biraz önden gider ki film turun sonunda bitsin.
  const ahead = 24
  for (let i = 0; i < FRAMES; i++) {
    const shot = Buffer.from(await page.evaluate((p) => window.shoot(p), Math.min(1, (i * (FRAMES + ahead)) / (FRAMES - 1) / FRAMES)), 'base64')
    if (!i) await sharp(shot).webp({ quality: 80 }).toFile(`${out}.webp`)
    if (!film.stdin.write(shot)) await new Promise((r) => film.stdin.once('drain', r))
  }
  film.stdin.end()
  await done; await browser.close()
} finally { server.kill() }
