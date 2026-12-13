# Progress

**Current stage:** 12: Academy
**Next step:** Stage 12. Lessons as versioned JSON/Markdown in content/academy/ (objective, explanation, FEN, exercise, common mistakes, mastery check), ~900 level: opening principles, hanging-piece/threat checklist, forks/pins/skewers/discoveries, basic mates, K+P vs K/opposition, basic rook endings. Validate every FEN/solution in a test.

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
- [x] 11 Opening repertoire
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

## Last verification (stage 11)

lint, typecheck and build pass; 147 tests (39 files) pass. Repertoire domain tests (PGN variations/comments, transpositions, lineTo, reachable, game comparison), API integration (import idempotent, add/patch/delete with orphan pruning, drill scheduling, games report), and web tests. The Repertoire page renders in Docker (headless screenshot). The user's repertoire is still empty, so the real-games report shows no deviations yet.
