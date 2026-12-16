# Decisions

Short records of decisions that aren't obvious from the code. Add new entries at the bottom.

**D1: TypeScript end-to-end (instead of the spec's Go).** The hard part of Blindspot is chess-domain logic (PGN, positions, mistake classification), not throughput; Stockfish runs out-of-process. TypeScript lets the browser, API and worker share one rules library (chessops). Considered: Go (weaker chess libraries), Kotlin + chesslib (two rules implementations), Python + python-chess (two languages).

**D2: AGPL-3.0-or-later.** Required for compatibility with GPL chessops/chessground/Stockfish. AGPL also covers modified hosted versions.

**D3: Free to run, no AI layer.** Explanations are generated from engine and board evidence only (templates). Never invent a reason: if the evidence is insufficient, the category is `unclassified`. An `ExplanationProvider` seam allows a local model later.

**D4: Single local user, no auth.** One seeded user (`LOCAL_USER_ID`); every user-owned table has `user_id`.

**D5: Data rules.**

- PGN is stored verbatim.
- Position key = FEN of board, side to move and castling rights, with en passant only when an ep capture is legal.
- Moves are UCI internally and SAN in the UI.
- Evals are stored from White's point of view, with `cp` and `mate` kept separate.
- Every analysis records engine name/version, depth, nodes and limits.

**D6: Modular monolith + worker.** One Fastify API, plus a worker process for Stockfish jobs. Jobs use pg-boss (Postgres-backed), so there is no extra infrastructure.

**D7: Static migration list.** Kysely migrations are imported in `services/api/src/db/migrations/index.ts` (not read from disk), so the API bundles into a single file.

**D8: Workspace packages ship TypeScript source.** `@blindspot/*` packages export `src/index.ts`; Vite and tsup bundle them, so there are no per-package build steps.

**D9: Game sync is manual only.** Sync runs only when the user presses a Sync button. There is no scheduled job. Only finished standard games are requested or imported, and analysis of synced games is opt-in (off by default). Why: the user doesn't want any automated contact with Chess.com or Lichess around live games. Each sync re-fetches the 24 h before the last sync, and dedupe by hash absorbs the overlap.

**D10: No home-made lessons.** The Academy (stage 12) was removed. Blindspot points to real teaching instead: Lichess pages and YouTube lessons from established coaches, each verified before it enters content/resources.json (Lichess by fetch or source, YouTube by oEmbed with the channel name matching). Why: material from real coaches teaches better than lessons written by the app.

**D11: Metrics count rapid and classical only by default.** Blitz is too rushed for a beginner to calculate, and daily is slow enough that missed chances aren't typical. Both would distort the weakness metrics. The user can change this in Settings. Games with no time control always count.

**D12: CCTV means Checks, Captures, Threats, Vulnerabilities, in that order.** It's the user's own over-the-board routine: forcing moves first, then making sure the chosen move leaves nothing open. The trainer, the per-game scorecard and the Progress CCTV tab all use these four letters. C, C and T are graded from the board alone; the engine is shown only after the run is finished.

**D13: Coaching loop.** Self-review comes before the engine: on the game page the analysis stays hidden until the user has marked their own critical moments, or skips. Puzzles come from the public Lichess puzzle dump, downloaded once as a static file (never the API, never tied to the user's account) and imported locally. After that, Blindspot serves puzzles offline. The API starts its own Stockfish lazily, only when the user asks for an engine move in a play-out. Why: finding your own mistakes first is what builds the skill, and the user wants no automated contact with Lichess or Chess.com around live games.

**D14: Four pages; don't rebuild Lichess.** Blindspot does only what Lichess and Chess.com don't: find your recurring mistakes across games, drill your own positions, build the review habit (self first, then engine, CCTV), and measure whether those mistakes fall. Puzzles, play against the engine and lessons stay on Lichess. Blindspot links to the puzzle themes your mistakes call for. Why: the user found the app had become too complicated to be valuable. New pages are added only when the user finds something missing.

**D15: CCTV is a routine, not a drill.** The CCTV trainer (D12) is hidden. It graded whether a list of checks, captures and threats was complete, which rewards clicking rather than judgement. It repeated the own-position exercises, and it couldn't see whether the routine is used in real games. The routine is judged by the allowed-tactic and missed-tactic rates in the user's games.

**D16: The product is called Blindspot.** Several other chess apps already use the old name, ChessLab. The user picked Blindspot, tagline "Find what you keep missing in your games.", with an eye whose pupil is a chessboard as its icon. Everything is renamed: the UI, packages (`@blindspot/*`), the Postgres user and databases (`blindspot`, `blindspot_test`), and the Compose project. `docs/product/spec.md` keeps the old name because it's the original PRD, kept word for word.

**D17: Deploy from `main` to the Pi by pull, without Kubernetes.** The homelab moved off MicroK8s and Jenkins, which used about 1.4 GB of RAM on a 4 GB Pi. GitHub Actions builds ARM64 images and publishes them only from `main`. The Pi runs Docker Compose and checks for a newer `main` every 2 minutes (`deployments/pi/`). The repo is public, so the Pi needs no credentials. There's no self-hosted runner, because on a public repo a stranger's pull request could run code on the server. Branches are for experiments, and they never deploy.

**D18: An exercise needs something concrete at stake, measured against the player's rating.** Mate, material won, a mate stopped or material saved, compared with the move actually played, within the horizon set by the player's rating in that game (`exerciseLevel`). A position where the engine's move is only "better", with the same material, stays in the game review. Why: the user found exercises without a visible goal were just "play the engine's line", and what's visible differs between 1000 and 2000 players. The goal is not shown before solving (user's call, 16 Dec): the prompt stays neutral, "What would you play?", as in a real game.
