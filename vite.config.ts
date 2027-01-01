import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { defineConfig, type Plugin } from 'vite'

// Dosyalar derlemede bir kez, en yüksek oranda sıkıştırılır; sunucu her istekte uğraşmaz.
const precompress = (): Plugin => ({
  name: 'precompress', apply: 'build',
  closeBundle() {
    const dir = join(import.meta.dirname, 'dist')
    for (const f of readdirSync(dir, { recursive: true }) as string[]) {
      if (!/\.(js|css|svg|bin)$/.test(f)) continue
      const body = readFileSync(join(dir, f))
      writeFileSync(join(dir, `${f}.br`), brotliCompressSync(body))
      writeFileSync(join(dir, `${f}.gz`), gzipSync(body, { level: 9 }))
    }
  },
})
// Film ve dokuların içerik özeti: dosya değişince adresi de değişir, ara önbellekler eskisini gösteremez.
const files = Object.fromEntries(['coast', 'world', 'polar'].flatMap((d) => readdirSync(join(import.meta.dirname, 'public', d)).filter((f) => /\.(mp4|webp|bin)$/.test(f))
  .map((f) => [`/${d}/${f}`, createHash('sha1').update(readFileSync(join(import.meta.dirname, 'public', d, f))).digest('hex').slice(0, 8)])))
export default defineConfig({
  define: { __FILES__: JSON.stringify(files) },
  root: 'web', publicDir: '../public', plugins: [precompress()],
  build: { outDir: '../dist', emptyOutDir: true, manifest: true, target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200, modulePreload: { polyfill: false }, rollupOptions: { input: ['web/main.ts', 'web/admin.css', 'web/cv/editor.ts', 'web/cv/editor.css'] } },
})
