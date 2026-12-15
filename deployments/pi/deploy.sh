#!/bin/sh
# Keeps Blindspot on the Pi in step with `main`. Run every 2 minutes by blindspot-deploy.timer.
# Follows the repo (compose changes) and the images (code changes); does nothing if neither moved.
set -eu
STACK=/opt/stacks/blindspot
cd "$STACK/repo"
git fetch --quiet origin main
git reset --quiet --hard origin/main
docker compose -f deployments/pi/compose.yml --env-file "$STACK/.env" up -d --pull always --remove-orphans --quiet-pull
# Only images unused for a day: a younger one may be another stack's pull in progress.
docker image prune -f --filter until=24h > /dev/null
