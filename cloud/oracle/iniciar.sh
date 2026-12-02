#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
host="${1:-}"
if [[ ! "$host" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ || "$host" == *..* ]]; then
    printf '%s\n' 'Informe um nome DNS público para HTTPS.' >&2
    exit 2
fi
key="$(sed -n "s/^[[:space:]]*publishableKey: '\(sb_publishable_[A-Za-z0-9_-]*\)'.*/\1/p" ../../docs/config.js)"
if [[ -z "$key" ]]; then
    printf '%s\n' 'Chave pública do Supabase ausente em docs/config.js.' >&2
    exit 2
fi
if ! command -v docker >/dev/null; then
    sudo apt-get update
    sudo apt-get install -y docker.io docker-compose-v2
fi
sudo systemctl enable --now docker
if ! sudo docker compose version >/dev/null 2>&1; then
    sudo apt-get update
    sudo apt-get install -y docker-compose-v2
fi
umask 077
printf 'FITLEADZ_HOST=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$host" "$key" > .env
sudo docker compose up -d --build
printf 'Status: https://%s/health\n' "$host"
