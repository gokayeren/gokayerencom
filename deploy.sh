#!/usr/bin/env bash
# gokayeren.com dağıtımı. Sunucuda proje klasöründe: bash deploy.sh help
set -euo pipefail
cd -- "$(dirname -- "$(readlink -f -- "${BASH_SOURCE[0]}")")"
mkdir -p .deploy
APP=gokayeren_app IMAGE=gokayeren-site

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31mHATA:\033[0m %s\n' "$*" >&2; exit 1; }
value() { sed -n "s/^$1=//p" .env 2>/dev/null | tail -n 1; }
put() { touch .env; chmod 600 .env; sed -i "/^$1=/d" .env; printf '%s=%s\n' "$1" "$2" >> .env; }
busy() { ss -Hltn "sport = :$1" | grep -q .; }
lock() { exec 9> .deploy/lock; flock -n 9 || fail 'Başka bir dağıtım sürüyor.'; }

need() {
  command -v git >/dev/null || fail 'git yok: sudo apt-get install -y git'
  docker compose version >/dev/null 2>&1 || fail 'Docker yok. Kurmak için: curl -fsSL https://get.docker.com | sudo sh'
  docker info >/dev/null 2>&1 || fail "Docker'a erişilemiyor. sudo usermod -aG docker $(id -un) çalıştırıp yeniden bağlanın."
}

# Sunucuda ne varsa ona uyar: çalışan bir vekile bağlanır, yoksa kendininkini kurar.
wire() {
  local owner npm net port
  owner=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$APP" 2>/dev/null || true)
  [[ -z "$owner" || "$owner" == "$PWD" ]] || fail "Site zaten $owner klasöründen çalışıyor. Komutu orada çalıştırın."
  [[ -n "$(value SITE_URL)" ]] || put SITE_URL https://gokayeren.com
  # Gizli kayıtların anahtarı: bir kez üretilir. Silinirse şifreli CV bir daha açılamaz.
  [[ -n "$(value DATA_KEY)" ]] || put DATA_KEY "$(head -c 32 /dev/urandom | base64 -w 0)"
  if [[ -z "$(value APP_PORT)" ]]; then
    # Kurulu site hangi porttaysa orada kalır; yoksa ilk boş port alınır.
    port=$(docker port "$APP" 3000/tcp 2>/dev/null | sed -n '1s/.*://p' || true)
    if [[ -z "$port" ]]; then port=5005; while busy "$port"; do port=$((port + 1)); done; fi
    put APP_PORT "$port"
  fi
  [[ -z "$(value PROXY_MODE)" ]] || return 0
  npm=$(docker ps --format '{{.Names}} {{.Image}}' | awk '$2 ~ /nginx-proxy-manager/ && $1 != "gokayeren_npm" { print $1; exit }')
  if [[ -n "$npm" ]]; then
    net=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' "$npm" | grep -vxE 'bridge|host|none|' | head -n 1)
    [[ -n "$net" ]] || fail "$npm özel bir Docker ağında değil; siteye ulaşamaz."
    printf 'services:\n  app:\n    networks: [gokayeren_net, edge]\nnetworks:\n  edge:\n    external: true\n    name: %s\n' "$net" > .deploy/edge.yml
    put COMPOSE_FILE docker-compose.yml:.deploy/edge.yml
    put PROXY_MODE shared
    say "Çalışan vekil kullanılacak: $npm ($net ağı)."
  elif [[ -n "$(docker ps -q -f name='^gokayeren_npm$')" ]] || { ! busy 80 && ! busy 443; }; then
    put COMPOSE_PROFILES proxy
    put PROXY_MODE own
    say 'Nginx Proxy Manager siteyle birlikte kurulacak.'
  else
    put PROXY_MODE host
    say '80/443 portlarını sunucudaki başka bir web sunucusu kullanıyor; ona dokunulmayacak.'
  fi
}

backup() {
  docker compose ps -q --status running app 2>/dev/null | grep -q . || return 0
  docker compose exec -T app node -e '
    const fs = require("node:fs"), dir = "/data/backups"
    if (!fs.existsSync("/data/site.db")) process.exit(0)
    const { DatabaseSync } = require("node:sqlite")
    fs.mkdirSync(dir, { recursive: true })
    const file = `${dir}/${new Date().toISOString().replace(/[:.]/g, "-")}.db`
    new DatabaseSync("/data/site.db").exec(`VACUUM INTO \x27${file}\x27`)
    for (const f of fs.readdirSync(dir).sort().slice(0, -5)) fs.unlinkSync(`${dir}/${f}`)
  '
  say 'Veritabanı yedeği tamam.'
}

# Önce derlenir: derleme tutmazsa yayındaki sürüme dokunulmaz. Yeni sürüm sağlıklı açılmazsa eskisi geri gelir.
release() {
  local old
  # Yalnızca sağlıklı çalışan sürüm saklanır. Derlemeden önce adlandırılmalı: adsız kalan görüntüyü Docker siler.
  if [[ "$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$APP" 2>/dev/null)" =~ ^(healthy|running)$ ]]; then
    docker tag "$(docker inspect -f '{{.Image}}' "$APP")" "$IMAGE:previous"
  fi
  old=$(docker images -q "$IMAGE:previous")
  say "Derleniyor: $(git log -1 --format='%h %s')"
  docker compose build app
  backup
  if docker compose up -d --wait --wait-timeout 90; then
    docker image prune -f >/dev/null
    say "Yayında: $(git log -1 --format=%h)"
    return 0
  fi
  docker compose logs --tail 30 app >&2 || true
  [[ -n "$old" ]] || fail 'Site açılmadı.'
  docker tag "$IMAGE:previous" "$IMAGE:current"
  docker compose up -d --wait --wait-timeout 90 app || fail 'Yeni sürüm de eskisi de açılmadı.'
  fail 'Yeni sürüm açılmadı, önceki sürüm geri yüklendi.'
}

next() {
  local port; port=$(value APP_PORT)
  case "$(value PROXY_MODE)" in
    host) cat <<TXT
Web sunucunuza şu hedefi ekleyin (nginx):
  location / {
    proxy_pass http://127.0.0.1:$port;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  }
TXT
    ;;
    *) cat <<TXT
Nginx Proxy Manager'da yeni Proxy Host ekleyin:
  Domain: gokayeren.com, www.gokayeren.com
  Hedef:  http  $APP  3000
  SSL:    yeni sertifika, Force SSL ve HTTP/2 açık
TXT
      [[ "$(value PROXY_MODE)" != own ]] || echo "Yönetim ekranı: kendi bilgisayarınızda  ssh -L 8181:127.0.0.1:81 $(id -un)@SUNUCU_IP  sonra http://localhost:8181" ;;
  esac
  echo 'Site yöneticisi: bash deploy.sh admin KULLANICI'
}

case "${1:-update}" in
  install) need; lock; wire; release; git rev-parse HEAD > .deploy/live; next ;;
  update)
    need; lock; wire
    git fetch -q origin main
    if [[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/main)" && "$(cat .deploy/live 2>/dev/null)" == "$(git rev-parse HEAD)" ]]; then say 'Zaten güncel.'; exit 0; fi
    git merge -q --ff-only origin/main || fail 'Sunucudaki kod GitHub ile ayrışmış; git status ile bakın.'
    # Betiğin kendisi de güncellenmiş olabilir: kalan iş yeni sürümle yapılır.
    exec 9>&-; exec bash deploy.sh release ;;
  release) need; lock; wire; release; git rev-parse HEAD > .deploy/live ;;
  tick)
    # Otomatik güncelleme: yalnızca yeni commit varsa çalışır, açılmayan sürümü yeniden denemez.
    git fetch -q origin main; new=$(git rev-parse origin/main)
    [[ "$new" != "$(cat .deploy/live 2>/dev/null)" && "$new" != "$(cat .deploy/failed 2>/dev/null)" ]] || exit 0
    bash deploy.sh update || { echo "$new" > .deploy/failed; exit 1; } ;;
  auto)
    [[ "${2:-}" =~ ^(on|off)$ ]] || fail 'Kullanım: bash deploy.sh auto on|off'
    unit=/etc/systemd/system/gokayeren-deploy
    if [[ "$2" == off ]]; then sudo systemctl disable --now gokayeren-deploy.timer; say 'Otomatik güncelleme kapalı.'; exit 0; fi
    printf '[Unit]\nDescription=gokayeren.com update\nAfter=docker.service network-online.target\n\n[Service]\nType=oneshot\nUser=%s\nWorkingDirectory=%s\nExecStart=/usr/bin/env bash deploy.sh tick\nTimeoutStartSec=20min\n' "$(id -un)" "$PWD" | sudo tee "$unit.service" >/dev/null
    printf '[Unit]\nDescription=gokayeren.com update check\n\n[Timer]\nOnBootSec=2min\nOnUnitInactiveSec=2min\n\n[Install]\nWantedBy=timers.target\n' | sudo tee "$unit.timer" >/dev/null
    sudo systemctl daemon-reload; sudo systemctl enable --now gokayeren-deploy.timer
    say 'Otomatik güncelleme açık: main dalına gelen her commit birkaç dakika içinde yayına girer.' ;;
  admin) [[ -n "${2:-}" ]] || fail 'Kullanım: bash deploy.sh admin KULLANICI'; docker compose exec app node server/create-admin.ts "$2" ;;
  status) docker compose ps; echo "Yayındaki: $(cat .deploy/live 2>/dev/null || echo '?')"; systemctl list-timers gokayeren-deploy.timer --no-pager 2>/dev/null | sed -n 2p; curl -fsS "http://127.0.0.1:$(value APP_PORT)/health"; echo ;;
  *) cat <<'TXT'
bash deploy.sh install       ilk kurulum
bash deploy.sh update        GitHub'daki son sürümü yayına alır
bash deploy.sh auto on|off   her yeni commit'i kendiliğinden yayına alır
bash deploy.sh admin AD      yönetici parolasını ve gizli giriş bağlantısını yeniler
bash deploy.sh status        durum
TXT
  ;;
esac
