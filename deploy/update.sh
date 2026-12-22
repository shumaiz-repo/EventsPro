#!/usr/bin/env bash
# Puts the newest code from GitHub on the server. Run it with: sudo bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")"

# The folder belongs to the normal user, so git runs as that user.
sudo -u "$(stat -c %U ..)" git -C .. pull --ff-only
mkdir -p backups
echo "Saving a copy of the database first..."
(umask 077; docker compose exec -T db pg_dump -U eventspro -Fc eventspro > "backups/before-update-$(date +%F-%H%M).dump")
docker compose up -d --build
docker image prune -f >/dev/null
docker compose ps
