// Menü kartlarının görsellerini çalışan siteden çeker: node scripts/menu.mjs [adres]  (Chrome ve ekran kartı gerekir)
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const site = process.argv[2] ?? 'http://localhost:5005', out = join(import.meta.dirname, '..', 'public', 'menu')
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl'] })
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' })).newPage()
await page.goto(`${site}/?quality=high`)
await page.waitForFunction(() => document.body.classList.contains('scene-on'), null, { timeout: 30000 })
await page.evaluate(() => {
  document.documentElement.style.scrollBehavior = 'auto'
  const s = new CSSStyleSheet()
  s.replaceSync('.top, .dock, main > :not(.scene), .foot { opacity: 0 !important }')
  document.adoptedStyleSheets = [s]
})
for (const id of ['engine', 'ai', 'automation', 'servers', 'security', 'contact']) {
  await page.evaluate((id) => { const e = document.getElementById(id); scrollTo(0, e.getBoundingClientRect().top + scrollY + (id === 'engine' ? innerHeight * 0.4 : 0)) }, id)
  await page.waitForTimeout(id === 'engine' ? 9000 : 4500)
  await sharp(await page.screenshot()).resize(800, 450).webp({ quality: 78, smartSubsample: true }).toFile(join(out, `${id}.webp`))
}
await browser.close()
