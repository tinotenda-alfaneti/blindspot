# Progress

**Current stage:** 11: Opening repertoire
**Next step:** Stage 11. Repertoire tree per colour (moves with annotations and reasons), built on the board or imported from PGN. Drill mode via the card scheduler. Compare against the user's games: where they left the repertoire, and unfamiliar positions.

## Stage checklist

- [x] 1 Skeleton
- [x] 2 chess-domain
- [x] 3 Import
- [x] 4 Stockfish worker
- [x] 5 Mistake classification
- [x] 6 Exercises
- [x] 7 Training
- [x] 8 Analysis UI, Dashboard & Analytics
- [x] 9 Game sync
- [x] 10 Chess CCTV
- [ ] 11 Opening repertoire
- [ ] 12 Academy
- [ ] 13 Learning pathways

## Open issues

- **User rule:** never call the Chess.com/Lichess APIs or run analysis unasked (risk of looking like cheating during live games). Stage 9 sync must be manual, finished games only, auto-sync off.

- npm 11 blocks esbuild's postinstall script (harmless).
- `docs/product/spec.md` is a condensed copy of the spec.
- Analysis speed: about 2.5 s per position at depth 18 with 1 thread in Docker on Windows (~3 min for a 40-move game). Tune with ANALYSIS_DEPTH / ENGINE_THREADS if it's too slow.
- Lichess game export (/api/games/user/th3atarist) returned 404 although the account exists (60 games). Investigate in stage 9. Chess.com archives work.
- Your 3 most recent Chess.com games are imported and analysed in the local Docker DB (real-data check of the classifier).
- Integration tests now use TEST_DATABASE_URL (chesslab_test DB). Earlier runs had wiped the dev DB, so the games were re-imported.
- Local Stockfish for tests: .stockfish/ (gitignored); set STOCKFISH_PATH to override.

## Last verification (stage 10)

lint, typecheck and build pass; 132 tests (36 files) pass. CCTV domain truth/grading tests, API integration (next, attempts, analytics per-step rates), web tests. Real dev data: /cctv/next served a position and grading matched a hand check (Qc7 newly attacks Bc4 (hanging) and h2 (defended); best Nb5); the probe attempt was deleted afterwards. Square marking by clicking was **not** clicked through in a browser (headless screenshot only). Fixed a cross-project test race: the worker project now runs last (groupOrder 1) because it shares chesslab_test.
