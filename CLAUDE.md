# Blindspot: instructions for Claude

At session start:

1. Read `PROGRESS.md` (where we are) and only the relevant stage of `docs/PLAN.md` (the approved plan).
2. Continue from **Next step** in `PROGRESS.md`. Don't re-plan or re-litigate decisions in `docs/decisions.md`.

While working:

- After **every** completed task, update `PROGRESS.md` (tick the task, set Next step, note issues). Keep the edits small.
- Integration tests: set `TEST_DATABASE_URL` to the `blindspot_test` DB, **never** the dev DB (tests truncate tables).
- After each stage is verified (`npm run check`: lint, typecheck, test, build), commit with the message `stage N: …`.
- A stage counts as complete only when its tests pass.

Rules:

- Free to run: no paid APIs and no AI layer. Explanations come only from engine and board evidence.
- Tests live in each package's `test/` folder, mirroring `src/` (`src/x/y.ts` → `test/x/y.test.ts`); integration tests are `*.integration.test.ts`.
- Use chessops for all chess rules; `packages/chess-domain` must stay pure (no I/O).
- Evals are stored from White's point of view, with cp and mate kept separate. Moves are UCI internally and SAN in the UI.
- Single local user (Lichess `th3atarist`, Chess.com `theAtarist263`), no auth.
- Platform: Windows dev machine; Docker Compose for postgres/stockfish.
