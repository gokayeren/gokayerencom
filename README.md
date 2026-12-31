# gokayeren.com

Tarayıcıda çalışan gerçek zamanlı 3D dünya, haber otomasyonu ve küçük bir admin.

```bash
npm ci
npm run build
npm start              # http://localhost:5005
npm test
npm run admin -- ad    # admin hesabı (parola terminalde sorulur) → /admin
```

| Klasör | İçerik |
|---|---|
| `server/content.ts` | Sitedeki bütün metinler |
| `server/` | Fastify sunucusu, admin, haber okuma, canlı ölçüm, güvenlik başlıkları |
| `web/engine/` | 3D motor: `index` sahne geçişi ve kalite, `sky` ışık ve hava, `common` ortak parçalar, `worlds/` altı sahne |
| `scripts/world.mjs` | Gerçek şehir ve dünya verisini hazırlar → `public/world/` (`npm run world`) |
| `public/` | İkonlar ve açılış görselleri (`npm run icons`) |

- **3D:** Three.js ile WebGPU, desteklenmiyorsa WebGL 2. Kalite cihaza göre seçilir ve kare hızına göre ayarlanır.
  Denemek için `?quality=low|medium|high` ve `?renderer=webgl`. Manhattan için `?hour=22`, `?weather=rain`, `?view=x,y,z,hx,hy,hz`.
- **Veri:** SQLite (`DATA_DIR`, varsayılan `data/`). Haberlerin yalnızca başlığı, kısa tanıtımı ve bağlantısı saklanır.
- **Ayarlar:** `SITE_URL`, `PORT`, `HOST`, `DATA_DIR`, `BEHIND_PROXY`, `NEWS_INTERVAL_MINUTES`.
- **Yayın:** sunucuda `bash deploy.sh install`, sonra `bash deploy.sh update`. Bütün komutlar: `bash deploy.sh help`.
- **Kaynaklar:** Şehir verisi © OpenStreetMap contributors (ODbL). Dünya görüntüleri NASA GIBS (Blue Marble, Black Marble).
