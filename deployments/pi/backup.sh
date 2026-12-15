#!/bin/sh
# Nightly database dump, kept for 14 days. Run by blindspot-backup.timer.
set -eu
DIR=/opt/stacks/blindspot/backups
mkdir -p "$DIR"
docker compose -p blindspot exec -T postgres pg_dump -U blindspot --no-owner blindspot | gzip > "$DIR/blindspot-$(date +%F).sql.gz.tmp"
mv "$DIR/blindspot-$(date +%F).sql.gz.tmp" "$DIR/blindspot-$(date +%F).sql.gz"
find "$DIR" -name 'blindspot-*.sql.gz' -mtime +14 -delete
