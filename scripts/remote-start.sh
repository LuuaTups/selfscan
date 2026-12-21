#!/usr/bin/env bash
# Runs ON the Zone server after upload: makes sure Node 20.9+ is used, then (re)starts the PM2 app.
set -e
cd "$(dirname "$0")"
major=$(node -v 2>/dev/null | sed 's/^v//; s/\..*//'); major=${major:-0}
if [ "$major" -lt 20 ]; then
  echo "Server Node is $(node -v 2>/dev/null || echo missing) — installing Node 22 with nvm"
  export NVM_DIR="$HOME/.nvm"
  [ -s "$NVM_DIR/nvm.sh" ] || curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash >/dev/null
  . "$NVM_DIR/nvm.sh"
  nvm install 22 >/dev/null
  NODE_BIN=$(nvm which 22)
  sed -i "s|// interpreter-placeholder|interpreter: '$NODE_BIN',|" ecosystem.config.js
  echo "Using $NODE_BIN"
else
  echo "Server Node $(node -v)"
fi
pm2 restart selfscan --update-env 2>/dev/null || pm2 start ecosystem.config.js
sleep 4
curl -fsS -o /dev/null -w "Health check: HTTP %{http_code}\n" "http://127.2.120.117:3100/" || echo "Health check failed — see: pm2 logs selfscan --lines 50"
