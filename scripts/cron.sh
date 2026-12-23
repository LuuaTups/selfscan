#!/usr/bin/env bash
# Called by the Zone crontab (Starter allows 2 jobs):
#   cron.sh recovery   — every 15 minutes
#   cron.sh daily      — once a day: database backup + cleanup (30-day deletion) + monitor (alerts / monthly refresh)
#                        + leak-alerts (free weekly breach check, at most 8 addresses a run)
# Reads CRON_SECRET from .env.production next to this file (the secret never sits in the crontab).
cd "$(dirname "$0")"
SECRET=$(grep '^CRON_SECRET=' .env.production | cut -d= -f2-)
URL=$(grep '^APP_URL=' .env.production | cut -d= -f2-)
hit() { curl -fsS -m 600 -H "Authorization: Bearer $SECRET" "$URL/api/cron/$1" >/dev/null; }
backup() {
  # Nightly copy of the database (purchases, consent records), last 7 kept. PGlite files are copied as-is.
  DB=$(grep '^PGLITE_DIR=' .env.production | cut -d= -f2-)
  [ -n "$DB" ] && [ -d "$DB" ] || return 0
  mkdir -p "$HOME/backups/selfscan"
  tar -czf "$HOME/backups/selfscan/db-$(date +%F).tgz" -C "$(dirname "$DB")" "$(basename "$DB")" 2>/dev/null
  ls -1t "$HOME/backups/selfscan"/db-*.tgz 2>/dev/null | tail -n +8 | xargs -r rm -f
}
if [ "$1" = "daily" ]; then backup; hit cleanup; hit monitor; hit leak-alerts; else hit "$1"; fi
