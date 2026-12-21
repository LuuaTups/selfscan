#!/usr/bin/env bash
# Build + upload to the Zone server (Drealm), then restart the PM2 app.
# Same setup as the drealm site: SSH key ~/.ssh/drealm_zone, settings in .env.deploy:
#   ZONE_SSH=virt151909@drealm.ee
#   ZONE_APP_DIR=apps/selfscan          (relative to the webhost root)
# Server settings (keys, secrets) live in .env.production next to this file — never in git.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.deploy ] && source .env.deploy
: "${ZONE_SSH:?ZONE_SSH missing (.env.deploy)}"
: "${ZONE_APP_DIR:?ZONE_APP_DIR missing (.env.deploy)}"
SSH_KEY="${ZONE_SSH_KEY:-$HOME/.ssh/drealm_zone}"
[ -f .env.production ] || { echo "✗ .env.production missing"; exit 1; }

npm ci
npm run build

# Assemble the self-contained server: standalone server + static files + public folder
rm -rf .release && mkdir -p .release
cp -R .next/standalone/. .release/
mkdir -p .release/.next && cp -R .next/static .release/.next/static
[ -d public ] && cp -R public .release/public
cp scripts/ecosystem.config.js scripts/cron.sh scripts/remote-start.sh .release/
cp .env.production .release/.env.production

ssh -i "$SSH_KEY" "$ZONE_SSH" "mkdir -p $ZONE_APP_DIR ${ZONE_APP_DIR}-data"
rsync -az --delete -e "ssh -i $SSH_KEY" .release/ "$ZONE_SSH:$ZONE_APP_DIR/"
# Node version check + (re)start + health check, on the server
ssh -i "$SSH_KEY" "$ZONE_SSH" "bash $ZONE_APP_DIR/remote-start.sh"

echo "✓ Uploaded. App: https://scan.drealm.ee"
