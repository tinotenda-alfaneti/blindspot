# Progress

**Current stage:** 6: Exercises
**Next step:** Stage 6. Migration for exercises + training_cards; generate a "find the best move" exercise from each eligible mistake (mistake/blunder, reliable depth, not already decided ±95%, acceptable_uci = MultiPV moves within 5% win of best), right after storeReview in the worker; card due now. chess-domain: pure selectExercise(mistake, beforeLines) with tests.

## Stage checklist

- [x] 1 Skeleton
- [x] 2 chess-domain
- [x] 3 Import
- [x] 4 Stockfish worker
- [x] 5 Mistake classification
- [ ] 6 Exercises
- [ ] 7 Training
- [ ] 8 Analysis UI, Dashboard & Analytics
- [ ] 9 Game sync
- [ ] 10 Chess CCTV
- [ ] 11 Opening repertoire
- [ ] 12 Academy
- [ ] 13 Learning pathways

## Open issues

- npm 11 blocks esbuild's postinstall script (harmless).
- `docs/product/spec.md` is a condensed copy of the spec.
- Analysis speed: about 2.5 s per position at depth 18 with 1 thread in Docker on Windows (~3 min for a 40-move game). Tune with ANALYSIS_DEPTH / ENGINE_THREADS if it's too slow.
- Lichess game export (/api/games/user/th3atarist) returned 404 although the account exists (60 games). Investigate in stage 9. Chess.com archives work.
- Your 3 most recent Chess.com games are imported and analysed in the local Docker DB (real-data check of the classifier).
- Integration tests now use TEST_DATABASE_URL (chesslab_test DB). Earlier runs had wiped the dev DB, so the games were re-imported.
- Local Stockfish for tests: .stockfish/ (gitignored); set STOCKFISH_PATH to override.

## Last verification (stage 5)

All checks green; 83 tests (run with TEST_DATABASE_URL=…/chesslab_test). Real-data check on 3 Chess.com games: classifications reviewed by hand (missed fork Nb5→Nd6+, trapped knight d5, hanging pawn c3, unclassified positional slips).
