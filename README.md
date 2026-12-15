# Blindspot

**Find what you keep missing in your games.**

A self-hosted chess improvement platform. It turns your own games into a personal training programme: it imports games, analyses them with Stockfish, converts your mistakes into exercises, schedules reviews, and tracks whether recurring mistakes actually become less frequent.

**Play → Analyse → Understand → Practise → Reassess**

## Quick start

Requires Docker.

```sh
docker compose up -d --build
```

- App: http://localhost:8080
- API: http://localhost:3000/api/v1/health/ready

## Development

Requires Node 26 (see `.nvmrc`) and Docker.

```sh
npm ci
cp .env.example .env
docker compose up -d postgres
npm run dev:api      # http://localhost:3000 (runs migrations on start)
npm run dev:worker
npm run dev:web      # http://localhost:5173, proxies /api to the API
```

Checks (the same ones CI runs):

```sh
npm run lint && npm run typecheck && npm test && npm run build
```

Integration tests run when `TEST_DATABASE_URL` is set (and Stockfish is available for engine tests); they **truncate tables**, so point it at a separate database, e.g. `postgres://blindspot:blindspot@localhost:5432/blindspot_test` (`docker compose exec postgres createdb -U blindspot blindspot_test`).

## Layout

| Path                     | Purpose                                         |
| ------------------------ | ----------------------------------------------- |
| `apps/web`               | React + TypeScript UI (Vite)                    |
| `services/api`           | Fastify REST API (`/api/v1`), Kysely migrations |
| `services/worker`        | Background jobs: Stockfish analysis             |
| `packages/chess-domain`  | Pure chess logic on chessops (no I/O)           |
| `packages/api-contracts` | zod schemas shared by API and UI                |
| `docs/`                  | Plan, decisions, product spec                   |

## Licence

Blindspot is licensed under **AGPL-3.0-or-later** (see `LICENSE`).

Key dependencies:

| Dependency                        | Licence          |
| --------------------------------- | ---------------- |
| chessops, chessground (Lichess)   | GPL-3.0-or-later |
| Stockfish (separate UCI process)  | GPL-3.0          |
| Fastify, Kysely, pg, pg-boss, zod | MIT              |
| React, React Router, Vite, Vitest | MIT              |
| Lexend font (Fontsource)          | OFL-1.1          |

Lichess learning resources are linked to, never copied.
