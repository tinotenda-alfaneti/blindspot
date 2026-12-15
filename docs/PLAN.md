# Blindspot: Build the MVP

## Context
The repo `c:\Users\tinot\Desktop\projects\blindspot` is empty. The user's PRD defines the MVP (§8) as: **import games → analyse with Stockfish → turn mistakes into exercises → review exercises & track progress**. The user wants a working app, not docs or a bare skeleton. So we build the whole MVP in stages. Each stage ends runnable and tested, and later stages build directly on earlier ones.

Confirmed decisions:
- **TypeScript end-to-end.** This deviates from the spec's Go so that browser, API and worker all share **one** chess rules library, chessops.
- **AGPL-3.0-or-later**, chosen for compatibility with GPL chessops/chessground/Stockfish.
- GitHub repo `tinotenda-alfaneti/blindspot`, with CI on GitHub Actions.
- npm workspaces.

Docs stay minimal: README (quick start, licence table), LICENSE, `docs/product/spec.md` (PRD + addendum, verbatim), and a short `docs/decisions.md`.

More decisions:
- **Everything must stay free to run.** No paid APIs.
- **No AI layer.** Explanations are rule-based templates filled only from engine and board evidence. They sit behind an `ExplanationProvider` seam, so a local model could be added later.
- **Single local user, no login.** The app seeds one user; `user_id` is kept on every table so multi-user support can be added later.
- The user's accounts are Lichess **th3atarist** and Chess.com **theAtarist263**. They are used to detect which colour the user played and for sync, seeded as default settings that can be changed on the settings page.

Scope: the MVP (stages 1–8), then CCTV, sync, repertoire, academy and learning pathways (stages 9–13). Only multi-user auth is deferred.

## Session continuity (done first, kept up to date throughout)
- Copy this plan into the repo as `docs/PLAN.md`.
- `CLAUDE.md` contains short instructions: read `PROGRESS.md` and `docs/PLAN.md` at the start, continue from "Next step", update `PROGRESS.md` after every completed task, and keep the token cost of updates low.
- `PROGRESS.md` holds the current stage, checklist of done tasks, next step, open issues and the last verification result. It is updated after **every** task, not only at the end of a stage.
- `git init -b main`, then **commit after each verified stage** (the user approved this by accepting the plan), with the message `stage N: …`.

## Stack
| Concern | Choice (all MIT unless noted) |
|---|---|
| API | Fastify + zod (contracts shared via `packages/api-contracts`) |
| DB | PostgreSQL 17, `pg` + Kysely (queries + migrator) |
| Jobs | pg-boss (Postgres-backed queue) |
| Chess rules | chessops (GPL-3.0), wrapped in `packages/chess-domain` |
| Board | chessground (GPL-3.0), thin React wrapper (no extra dep) |
| Engine | Stockfish 17.x (GPL-3.0), separate process over UCI |
| Web | Vite + React + TS, React Router, TanStack Query; eval graph as hand-rolled SVG |
| Tests | Vitest everywhere; Testing Library for web |
| Infra | Docker Compose (postgres, api, worker, web/nginx); GitHub Actions |

## Layout
```
apps/web/src/features/{dashboard,games,analysis,training,progress}/, components/, lib/
services/api/src/{config,db,modules/{games,analysis,training,analytics,health}}/, migrations/
services/worker/src/{engine,jobs,analysis}/
packages/chess-domain/   # pure TS, no I/O: pgn, replay, position key, eval math, classifiers, grading
packages/api-contracts/  # zod schemas + types
deployments/docker/, docker-compose.yml, .github/workflows/ci.yml
```
`chess-domain` stays free of HTTP and database code, and all classification and grading logic lives there so it can be unit tested on its own.

## Data model (Kysely migrations)
- `users`: id, settings jsonb (player usernames on chess.com/lichess, used to detect which colour the user played).
- `games`: user_id, pgn (verbatim), headers jsonb, white, black, result, played_at, eco/opening, source, player_color, hash (dedupe).
- `positions`: game_id, ply, fen, position_key, move_uci, move_san, clock_ms nullable.
- `analyses`: game_id, status (queued/running/done/failed), engine_name, engine_version, limits jsonb, progress, error, timestamps.
- `position_evals`: analysis_id, ply, depth, nodes, lines jsonb `[{pv_uci[], cp|null, mate|null}]`. Evals are stored from **White's point of view**, with mate kept separate from cp.
- `mistakes`: game_id, ply, severity (inaccuracy/mistake/blunder), category, evidence jsonb, explanation.
- `exercises`: mistake_id, game_id, ply, side_to_move, fen, category, best_uci, acceptable_uci[], explanation, difficulty.
- `exercise_attempts`: exercise_id, move_uci, grade, time_ms, created_at.
- `training_cards`: exercise_id, due_at, interval_days, ease, reps, lapses.

## Stages

**1. Skeleton**
- Workspaces, strict TS config, ESLint/Prettier.
- Fastify app factory `buildApp({db})` with zod config and pino logging that redacts secrets.
- Routes `/api/v1/health` and `/health/ready`; migrations run on startup.
- Vite app with routing, `/api` dev proxy, and nginx in Docker.
- docker-compose and CI covering lint, typecheck, test (with a postgres service) and build.

**2. chess-domain**
- PGN parsing with chessops `pgn`, including multi-game files and `%clk` comments.
- Replay each game into a list of positions (fen, uci, san).
- Position key: FEN including side to move and castling, with en passant only when an ep capture is legal.
- Tests cover castling, en passant, promotion, mate, stalemate, illegal-move PGNs and multi-game files.

**3. Import**
- `POST /api/v1/games/import` accepts pasted or uploaded PGN (size limit ~1 MB, per-game validation, dedupe by hash) and returns per-game results, including errors.
- `GET /games` and `GET /games/:id`.
- A settings page for the user's usernames.
- UI: import page and games list (result, date, opening, analysis status).

**4. Stockfish worker**
- UCI engine class: spawn, `uci`/`isready`, `ucinewgame`, `position fen`, `go depth|nodes` with MultiPV 3.
- It parses `info` lines into lines with cp or mate scores, reads `bestmove`, applies timeouts, and restarts a crashed engine.
- Engine pool: N long-lived processes (`ENGINE_CONCURRENCY`), one job per engine at a time, never one process per position.
- Queue: `POST /games/:id/analyse` enqueues a pg-boss job.
- The worker analyses every position, writes evals and progress, records engine id/version and limits, and marks a job `failed` with an error message when it fails.
- Jobs are recoverable through pg-boss retries.
- The worker image downloads a pinned official Stockfish Linux binary. Local runs use `STOCKFISH_PATH`.
- Tests: the UCI parser runs against recorded output; one integration test drives the real engine and is skipped if no binary is present.

**5. Mistake detection & classification** (pure functions in chess-domain)
- Compute win% from cp (Lichess logistic formula) and score only the user's moves.
- Severity is the drop in win%: ≥10 inaccuracy, ≥20 mistake, ≥30 blunder. Mate transitions are handled separately.
- Conservative rule-based categories. Each rule records the evidence it used, and anything without clear evidence stays `unclassified`:
  - `missed_mate`: the best line was mate and the played move was not.
  - `hanging_piece`: after the played move, a piece is attacked and insufficiently defended, and the engine's best reply captures it.
  - `missed_capture`: the best move wins material by capture.
  - `missed_threat`: a null-move check on the pre-move position shows the opponent threatening material that the played move ignores.
  - `missed_tactic`: the best line contains a fork, pin or skewer, found by attack-set checks.
- Explanations are filled from templates using only that evidence: what the opponent threatened, the best move and line, and why the played move lost.

**6. Exercises**
- For each eligible mistake, create a "find the best move" exercise from the position before the user's move.
- `acceptable_uci` = moves among the MultiPV lines within 5% win of the best move, so alternatives are accepted.
- Quality filters:
  - Engine depth must reach the target depth.
  - Skip positions that were already lost or won by a huge margin.
  - Skip cases where the best move is barely better than the alternatives.
  - The solution must be legal.
- Generated automatically after analysis completes. Each exercise gets a training card due now.

**7. Training**
- `GET /training/next` returns the due card, or a new one if none is due.
- `POST /training/attempts` validates legality server-side, grades the move as `best`, `acceptable` or `incorrect`, returns the explanation and engine line, and updates the card.
- Scheduling follows the spec's heuristic:
  - Missed: 1 day.
  - Acceptable but not best: 2 days.
  - Correct but slow (>60 s): 3 days.
  - Correct: 7 days, then doubling up to 30 days.
- `GET /training/history`.
- UI: one exercise at a time on the board, showing the category (e.g. "Your opponent has a threat"), then feedback and a replay of the engine line.

**8. Analysis UI, Dashboard & Progress**
- Game analysis page:
  - chessground board with a move list and keyboard navigation.
  - Eval bar and SVG eval graph; clicking the graph jumps to that ply.
  - PV lines and mistakes highlighted with their explanations.
  - "Analyse" button with live progress (polling).
- Dashboard: recent games, pending analyses, exercises due, recent mistakes, and one actionable insight (e.g. "You missed opponent threats in 6 of your last 10 games — 8 exercises due").
- Progress / Analytics page (`GET /analytics/overview`, `/analytics/trends`), covering all of spec §3.7:
  - Per 10 games, as trend charts:
    - Blunders.
    - Missed tactical opportunities.
    - Missed opponent threats.
    - Hanging-piece frequency.
  - **Recurring mistake rate** per category: how often a category recurs in games, measured before and after training on it.
  - Opening performance: score, and mistakes in the first 15 moves, by ECO code or opening name.
  - Endgame performance: results and mistakes in positions with reduced material.
  - Time pressure: mistake rate when the clock is under 10% of the starting time, compared with normal play (uses `%clk` data where available).
  - Familiar vs unfamiliar positions: exercise accuracy on positions seen before compared with new ones, which separates memorisation from real pattern recognition.
  - Exercise accuracy by category, review consistency (streak and due vs done), and rating, shown as secondary information.
  - No single "accuracy" headline. Every chart has a one-line takeaway.
- All aggregation lives in SQL views or queries in the analytics module, with tests on seeded fixture data.

**9. Game sync (free public APIs, no auth)**
- Lichess: `GET https://lichess.org/api/games/user/{username}?since=…`, streamed as PGN with clocks, with the rate-limit headers respected.
- Chess.com: `api.chess.com/pub/player/{username}/games/archives`, fetching monthly archives. Each response includes the PGN.
- Sync is incremental (stores the last-synced timestamp) and triggered by a button or a pg-boss scheduled job. Synced games go through the same import path, with dedupe by hash. Analysis of new games can be queued automatically (optional setting).
- HTTP is mocked in tests using recorded fixtures.

**10. Chess CCTV trainer**
- Positions are taken from the user's analysed games, both where they erred and where a threat existed.
- The four steps follow the spec:
  1. Observe: click what changed.
  2. Threats: mark the squares or pieces under threat, or select the opponent's threat move.
  3. Candidates: enter up to 3 moves.
  4. Calculate: pick the move and enter the expected reply.
- The user submits each step before seeing engine output.
- Grading uses chess-domain helpers: null-move threat detection, a hanging-piece scan, and comparison with MultiPV.
- Each attempt stores per-step results, so analytics can separate threat-recognition problems from calculation problems.

**11. Opening repertoire**
- Repertoire tree per colour: moves with annotations and the reason for each move.
- Built by playing moves on the board or importing a PGN.
- Drill mode quizzes positions from the tree, scheduled by the same card scheduler.
- Repertoire is checked against the user's games: where they left the repertoire and which positions were unfamiliar. Opening performance is shown by ECO code or by repertoire line.

**12. Chess Academy**
- Lessons are stored as versioned JSON/Markdown files in `content/academy/`, so they are modular and need no code change.
- Each lesson has: objective, explanation, an illustrative FEN, an interactive exercise, common mistakes and a mastery check.
- Initial set aimed at ~900 rating: opening principles; the hanging-piece and threat checklist; forks, pins, skewers and discovered attacks; basic checkmates; K+P vs K and opposition; basic rook endings.
- Every lesson FEN and solution is validated by a test against chessops (and Stockfish when present).
- The user should review the chess content.

**13. Learning pathways & resources**
- `content/resources.json` catalogue with title, URL, source (official/community), topic, subtopic, difficulty, prerequisites, type and `last_verified`.
- It is seeded with official Lichess pages (Learn, Practice, Puzzle themes, Coordinates) and curated studies. **Every URL is fetched and checked before it's added**; nothing is guessed.
- The recommender maps LearningNeeds (from recurring mistake categories, weighted by frequency and impact) to resources. It shows at most 3 active recommendations, each with: what the user is struggling with, why this resource helps, what they should learn, and what to practise next.
- The user can mark a resource as started, completed or not useful. Completing one queues exercises from the related category. Transfer is tracked by comparing the recurring mistake rate before and after completion, shown on the Progress page.

## Verification
- Each stage: `npm run lint && npm run typecheck && npm test && npm run build` pass, and CI is green.
- Unit tests in `chess-domain` for PGN edge cases, position keys, win%, every classifier (with hand-picked FENs where the right answer is known, plus "unclassified" cases), acceptable-move selection, and grading/scheduling.
- Integration tests run against real Postgres (import → stored positions; attempt → card updated) and real Stockfish when it's available.
- End-to-end by hand: `docker compose up --build`, then:
  1. Paste a real 900-rated game PGN.
  2. Click Analyse and watch progress finish.
  3. Check that blunders show on the graph with explanations.
  4. Open Training and solve a generated exercise; try both an alternative good move and a wrong move.
  5. Check that Dashboard and Progress update.
  6. Restart the stack: no data is lost and analysis jobs resume.
- After each stage, report what was tested and any open issues honestly.
