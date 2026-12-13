# Progress

**Current stage:** 13: Learning pathways
**Next step:** Stage 13. content/resources.json catalogue (title, URL, source, topic, subtopic, difficulty, prerequisites, type, last_verified). Every URL must be fetched/checked before adding, and nothing guessed; ask the user before fetching external sites. Recommender: recurring mistake categories map to at most 3 resources. Started/completed/not useful status; transfer measured before vs after on Progress.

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
- [x] 12 Academy
- [ ] 13 Learning pathways

## Open issues

- **Academy content needs the user's chess review** (6 lessons in content/academy/). Rules check: legal, mates, material. Stockfish check: every accepted answer within 10 win% of best, plus a control that a known wrong move is flagged.
- **User rule:** never call the Chess.com/Lichess APIs or run analysis unasked (risk of looking like cheating during live games). Stage 9 sync must be manual, finished games only, auto-sync off.

- npm 11 blocks esbuild's postinstall script (harmless).
- `docs/product/spec.md` is a condensed copy of the spec.
- Analysis speed: about 2.5 s per position at depth 18 with 1 thread in Docker on Windows (~3 min for a 40-move game). Tune with ANALYSIS_DEPTH / ENGINE_THREADS if it's too slow.
- Lichess game export (/api/games/user/th3atarist) returned 404 although the account exists (60 games). Investigate in stage 9. Chess.com archives work.
- Your 3 most recent Chess.com games are imported and analysed in the local Docker DB (real-data check of the classifier).
- Integration tests now use TEST_DATABASE_URL (chesslab_test DB). Earlier runs had wiped the dev DB, so the games were re-imported.
- Local Stockfish for tests: .stockfish/ (gitignored); set STOCKFISH_PATH to override.

## Last verification (stage 12)

lint, typecheck and build pass; 184 tests (44 files) pass, including the Stockfish check of every academy answer (~1 min). Docker: the API loads 6 lessons (content copied into the image) and the lesson page renders. The engine test caught two wrong claims in my K+P text, which were fixed.
