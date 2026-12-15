#!/bin/sh
# One-time setup on the Pi (needs Docker and sudo). Safe to re-run.
set -eu
STACK=/opt/stacks/blindspot
sudo mkdir -p "$STACK/data/postgres" "$STACK/backups"
[ -d "$STACK/repo/.git" ] || sudo git clone --quiet https://github.com/tinotenda-alfaneti/blindspot.git "$STACK/repo"
if [ ! -f "$STACK/.env" ]; then
  umask 077
  echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" | sudo tee "$STACK/.env" > /dev/null
fi
sudo chmod 600 "$STACK/.env"
# Split systemd.units into one file per unit.
awk '/^### /{f="/etc/systemd/system/"$2; next} f{print > f}' "$STACK/repo/deployments/pi/systemd.units" 2>/dev/null \
  || sudo awk '/^### /{f="/etc/systemd/system/"$2; next} f{print > f}' "$STACK/repo/deployments/pi/systemd.units"
sudo chmod +x "$STACK/repo/deployments/pi/"*.sh
sudo systemctl daemon-reload
sudo systemctl enable --now blindspot-deploy.timer blindspot-backup.timer
echo "installed; first deploy runs within a minute (journalctl -u blindspot-deploy)"
