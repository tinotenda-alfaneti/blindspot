# Progress

**Current stage:** 4: Stockfish worker
**Next step:** Stage 4. Migration for analyses + position_evals; UCI engine wrapper + pool in services/worker (STOCKFISH_PATH); pg-boss queue; POST /games/:id/analyse, GET /games/:id/analysis; fill analysisStatus in game list (currently always null); Stockfish binary in worker Docker image.

## Stage checklist

- [x] 1 Skeleton
- [x] 2 chess-domain
- [x] 3 Import
- [ ] 4 Stockfish worker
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

- npm 11 blocks esbuild's postinstall script (harmless, esbuild works without it).
- `docs/product/spec.md` is a condensed copy of the spec (all requirements kept, prose shortened).

## Last verification (stage 3)

lint, typecheck, build OK; 43 tests pass with DATABASE_URL set (API integration tests skip without it). Docker smoke test: import via nginx → list/detail correct.
