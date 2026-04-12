#!/bin/bash
# Hata olursa dur
set -e

echo "--- GOKAYEREN LANDING DEPLOY BAŞLATILIYOR ---"

# 1. Github'dan güncel kodları çek
echo ">>> Git Pull yapılıyor..."
git pull origin main

# 2. Değişiklik olan servisleri yeniden derle ve başlat
# --build: Next.js kodunda değişiklik varsa yeniden derler.
# --remove-orphans: docker-compose'dan kaldırılan servisleri temizler.
echo ">>> Docker Servisleri Başlatılıyor..."
docker compose up -d --build --remove-orphans

# 3. Gereksiz imaj temizliği
echo ">>> Temizlik yapılıyor..."
docker image prune -f

echo ""
echo "--- DEPLOY TAMAMLANDI ---"
echo "Site         : https://gokayeren.com"
echo "NPM Paneli   : http://SUNUCU_IP:81"
echo "NPM Varsayılan Giriş: admin@example.com / changeme"