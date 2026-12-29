# gokayeren.com

Tarayıcıda çalışan gerçek zamanlı 3D dünya, haber otomasyonu ve küçük bir yönetim paneli.

```bash
npm ci
npm run build
npm start              # http://localhost:5005
npm test
npm run admin -- ad    # panel hesabı (parola terminalde sorulur) → /panel
```

| Klasör | İçerik |
|---|---|
| `server/content.ts` | Sitedeki bütün metinler |
| `server/` | Fastify sunucusu, panel, haber okuma, canlı ölçüm, güvenlik başlıkları |
| `web/engine/` | 3D motor: `field` dünya biçimi, `sky` ışık ve atmosfer, `stations` sahneler, `index` döngü ve kalite |
| `public/` | İkonlar ve açılış görselleri (`npm run icons`) |

- **3D:** Three.js ile WebGPU, desteklenmiyorsa WebGL 2. Kalite cihaza göre seçilir ve kare hızına göre ayarlanır.
  Denemek için `?kalite=hafif|orta|yuksek` ve `?arayuz=webgl`.
- **Veri:** SQLite (`DATA_DIR`, varsayılan `data/`). Haberlerin yalnızca başlığı, kısa tanıtımı ve bağlantısı saklanır.
- **Ayarlar:** `SITE_URL`, `PORT`, `HOST`, `DATA_DIR`, `PROXY_HOPS`, `NEWS_INTERVAL_MINUTES`.
- **Yayın:** `bash deploy.sh`. İlk hesap: `docker compose exec app node server/admin-cli.ts ad`.
