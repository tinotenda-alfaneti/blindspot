# Progress

**Current stage:** 8: Analysis UI, Dashboard & Analytics
**Next step:** Stage 8. Game page: Board + move list nav (keys), eval bar/graph (SVG), PV lines, mistakes with explanations, Analyse button + progress polling. Dashboard (recent games, pending analyses, due count, recent mistakes, one insight). Progress page + /analytics/overview & /analytics/trends (spec §3.7).

## Stage checklist

- [x] 1 Skeleton
- [x] 2 chess-domain
- [x] 3 Import
- [x] 4 Stockfish worker
- [x] 5 Mistake classification
- [x] 6 Exercises
- [x] 7 Training
- [ ] 8 Analysis UI, Dashboard & Analytics
- [ ] 9 Game sync
- [ ] 10 Chess CCTV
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

## Last verification (stage 7)

All checks green. Training API integration tests (grading, scheduling, history, illegal moves) and Training page tests pass. Docker: re-analysed real games produced exercises, and /training/next serves them.
