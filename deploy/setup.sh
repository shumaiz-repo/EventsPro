#!/usr/bin/env bash
# Sets up EventsPro on a new Ubuntu server. Run it with: sudo bash deploy/setup.sh
# Safe to run again: it keeps the answers and keys from the first time.
set -euo pipefail
cd "$(dirname "$0")"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this with sudo: sudo bash deploy/setup.sh"
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Installing Docker..."
  apt-get update -qq
  apt-get install -y -qq docker.io docker-compose-v2 docker-buildx
fi

# Building the app needs more memory than a small server has.
if ! swapon --show | grep -q .; then
  echo "Adding 2 GB of swap..."
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# ask VARIABLE "Question" [secret]. Empty answers are asked again.
ask() {
  local value=""
  while [ -z "$value" ]; do
    if [ "${3:-}" = "secret" ]; then
      read -rsp "$2: " value; echo
    else
      read -rp "$2: " value
    fi
    value="$(printf '%s' "$value" | tr -d "[:space:]'")"
  done
  printf -v "$1" '%s' "$value"
}

if [ ! -f .env ]; then
  echo
  echo "Answer these questions. They are saved only on this server, in deploy/.env."
  ask MAIN_HOST "Address of the site, such as events.example.com"
  MAIN_HOST="${MAIN_HOST#http*://}"; MAIN_HOST="${MAIN_HOST%%/*}"
  ask ROOT_DOMAIN "Domain for event names, such as example.com"
  ask SUPER_ADMIN_EMAIL "Your Google email address"
  ask AUTH_GOOGLE_ID "Google client ID"
  ask AUTH_GOOGLE_SECRET "Google client secret (nothing shows while you paste)" secret
  umask 077
  cat > .env.new <<EOF
MAIN_HOST='$MAIN_HOST'
ROOT_DOMAIN='$ROOT_DOMAIN'
SUPER_ADMIN_EMAIL='$SUPER_ADMIN_EMAIL'
AUTH_GOOGLE_ID='$AUTH_GOOGLE_ID'
AUTH_GOOGLE_SECRET='$AUTH_GOOGLE_SECRET'
# Made on this server. Do not change these after the first start.
DB_PASSWORD='$(openssl rand -hex 24)'
AUTH_SECRET='$(openssl rand -hex 32)'
DATA_KEY='$(openssl rand -hex 32)'
# Optional assistant keys
ANTHROPIC_API_KEY=''
GEMINI_API_KEY=''
OPENAI_API_KEY=''
EOF
  mv .env.new .env
fi

mkdir -p backups && chmod 700 backups
echo "Building and starting. The first time takes several minutes..."
docker compose up -d --build --wait db app
docker compose up -d
echo
echo "Done. Open https://$(grep ^MAIN_HOST= .env | cut -d"'" -f2)"
