# Deploying to the Raspberry Pi

`main` is the only branch that reaches the server. Work on other branches freely: CI checks
them, but nothing is published.

1. Push or merge to `main`.
2. GitHub Actions runs lint, typecheck, tests and build, then builds the `api`, `worker` and
   `web` images for ARM64 and publishes them to `ghcr.io/tinotenda-alfaneti/blindspot-*:main`.
3. On the Pi, `blindspot-deploy.timer` runs `deploy.sh` every 2 minutes: it updates the repo
   checkout, pulls newer images and restarts only what changed. The API applies database
   migrations on start.

The Pi needs no open ports and holds no GitHub credentials. Cloudflare routes
`blindspot.atarnet.org` to `127.0.0.1:8090`, behind Cloudflare Access.

| On the Pi                       | What                                                      |
| ------------------------------- | --------------------------------------------------------- |
| `/opt/stacks/blindspot/repo`    | Checkout of this repo (follows `main`)                    |
| `/opt/stacks/blindspot/.env`    | `POSTGRES_PASSWORD`, generated on the Pi, never committed |
| `/opt/stacks/blindspot/data`    | Postgres data                                             |
| `/opt/stacks/blindspot/backups` | Nightly `pg_dump`, 14 days kept                           |

First-time setup: run `deployments/pi/install.sh` on the Pi. Logs:
`journalctl -u blindspot-deploy` and `docker compose -p blindspot logs`.
