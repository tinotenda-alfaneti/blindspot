# Progress

**Current stage:** 5: Mistake classification
**Next step:** Stage 5. Pure functions in chess-domain: win% (Lichess formula), severity of the user's moves from position_evals (best line before vs line after), conservative classifiers (missed_mate, hanging_piece, missed_capture, missed_threat via null move, missed_tactic: fork/pin/skewer) with evidence + template explanations. Then a migration for the mistakes table, run classification in the worker after analysis completes, and expose mistakes in GET /games/:id/analysis.

## Stage checklist

- [x] 1 Skeleton
- [x] 2 chess-domain
- [x] 3 Import
- [x] 4 Stockfish worker
- [ ] 5 Mistake classification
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
- Local Stockfish for tests: .stockfish/ (gitignored); set STOCKFISH_PATH to override.

## Last verification (stage 4)

All checks green; 50+ tests including real Postgres and real Stockfish 19. Docker end to end: import → analyse → worker (Stockfish in image) → 15/15 positions done, mate scores from White's point of view, list shows status.
