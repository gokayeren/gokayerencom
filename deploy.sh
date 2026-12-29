#!/usr/bin/env bash
# Sunucuda: bash deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
git pull --ff-only origin main
# Önce derlenir; derleme tutmazsa yayındaki sürüm çalışmaya devam eder.
docker compose build app
docker compose up -d --wait
docker image prune -f >/dev/null
docker compose ps app
