# Progress

**Current stage:** 9: Game sync
**Next step:** Stage 9. Manual "Sync now" button only (auto-sync off), finished games only, incremental by last-synced timestamp, through the existing import path. HTTP mocked with fixtures in tests. Do NOT call the real APIs unless the user asks at the time. Investigate the Lichess export 404 only when the user asks.

## Stage checklist

- [x] 1 Skeleton
- [x] 2 chess-domain
- [x] 3 Import
- [x] 4 Stockfish worker
- [x] 5 Mistake classification
- [x] 6 Exercises
- [x] 7 Training
- [x] 8 Analysis UI, Dashboard & Analytics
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

## Last verification (stage 8)

lint, typecheck, build green; 111 tests (30 files) pass. Analytics compute and contract tests, GamePage/eval/insight web tests. Screenshots of dashboard, game and progress pages checked in headless Chrome; eval-graph labels and PV numbering fixed afterwards.
