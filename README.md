# gokayeren.com

Tarayıcıda çalışan gerçek zamanlı 3D dünya, haber otomasyonu ve küçük bir admin.

```bash
npm ci
npm run build
npm start              # http://localhost:5005
npm test
npm run admin -- ad    # tek admin hesabı: parolayı sorar, gizli giriş bağlantısını yazar; yeniden çalıştırmak hepsini yeniler
```

| Klasör | İçerik |
|---|---|
| `server/content.ts` | Sitedeki bütün metinler |
| `server/` | Fastify sunucusu, admin, haber okuma, canlı ölçüm, güvenlik başlıkları |
| `web/engine/` | 3D motor: `index` sahne geçişi ve kalite, `sky` ışık ve hava, `common` ortak parçalar, `worlds/` altı sahne |
| `web/coast/coast.js` | Fethiye kordon turu: CPIG motorunun derlenmiş hâli (CPIG deposu, `pnpm build:site`); verisi ve filmi `public/coast/` |
| `scripts/coast.mjs` | Kordon turunun filmini CPIG motorundan kare kare çeker |
| `scripts/world.mjs` | Dünya, Ay ve yıldız verisini hazırlar → `public/world/` (`npm run world`) |
| `public/` | İkonlar ve açılış görselleri (`npm run icons`) |

- **3D:** Three.js ile WebGPU; desteklenmiyorsa ya da yalnızca uyumluluk kipi varsa WebGL 2. Kalite cihaza göre seçilir ve kare hızına göre ayarlanır.
  Denemek için `?quality=low|medium|high` ve `?renderer=webgl`. Kordon turunun başlangıç saati `?hour=19`.
- **Kordon turu:** güçlü ekran kartında ayrı iş parçacığında canlı çalışır; diğer cihazlarda aynı turun filmi kaydırmayla ilerler.
- **Telefon eğimi:** `web/tilt.ts` dönüşü okur, bütün sahneler aynı kamera kaymasını kullanır, kordon turu eğimle ileri geri yürür; sahnenin hareket payı `Stop.sway` ile sınırlanır. iPhone izni ilk dokunuşta sorar. Hareketi azaltma ayarı açıksa çalışmaz.
- **Veri:** SQLite (`DATA_DIR`, varsayılan `data/`). Haberlerin yalnızca başlığı, kısa tanıtımı ve bağlantısı saklanır.
- **Ayarlar:** `SITE_URL`, `PORT`, `HOST`, `DATA_DIR`, `BEHIND_PROXY`, `NEWS_INTERVAL_MINUTES`.
- **Yayın:** sunucuda `bash deploy.sh install`, sonra `bash deploy.sh update`. Bütün komutlar: `bash deploy.sh help`.
- **Admin:** Gizli bağlantıyı açmamış tarayıcıya `/admin` sıradan 404 verir. Parola ve iki adımlı giriş zorunludur.
- **CV:** `/admin/cv`. Veri AES-256-GCM ile şifreli saklanır; anahtar (`DATA_KEY`) sunucudaki `.env` dosyasındadır, `deploy.sh` ilk seferde üretir. Bu depoya kişisel bilgi yazılmaz.
- **Kaynaklar:** Şehir verisi © OpenStreetMap contributors (ODbL), yükseklik Mapzen/AWS Terrain Tiles; kutup sahnesindeki dağlar gerçek Lyngen Alpleri (Norveç; Kartverket verisi), `npm run polar` ile işlenir. Dünya NASA GIBS (Blue Marble, Black Marble, VIIRS), Ay ve Samanyolu NASA SVS.
