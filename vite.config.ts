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
export default defineConfig({
  root: 'web', publicDir: '../public', plugins: [precompress()],
  build: { outDir: '../dist', emptyOutDir: true, manifest: true, target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200, modulePreload: { polyfill: false }, rollupOptions: { input: ['web/main.ts', 'web/admin.css'] } },
})
