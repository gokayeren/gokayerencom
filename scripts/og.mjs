// Paylaşım görseli: sitenin gerçek açılış ekranı, menüsü ve başlığıyla: npm run og [adres]  (Chrome ve ekran kartı gerekir)
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const site = process.argv[2] ?? 'http://localhost:5005'
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl'] })
// Masaüstü düzeninin en dar hâli: sohbet penceresinde küçülünce yazı okunur kalır.
const page = await (await browser.newContext({ viewport: { width: 1040, height: 546 }, deviceScaleFactor: 2, serviceWorkers: 'block' })).newPage()
await page.goto(`${site}/?quality=high`)
await page.waitForFunction(() => document.body.classList.contains('scene-on'), null, { timeout: 30000 })
await page.waitForTimeout(4000)
await sharp(await page.screenshot()).resize(1200, 630).jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(join(import.meta.dirname, '..', 'public', 'og.jpg'))
await browser.close()
