# Progress

**Current stage:** 3: Import
**Next step:** Stage 3. Add migrations for games + positions, POST /api/v1/games/import (uses parseGames from chess-domain, dedupe by hash, player colour from settings), GET /games, GET /games/:id, settings endpoints; web import page + games list.

## Stage checklist

- [x] 1 Skeleton
- [x] 2 chess-domain
- [ ] 3 Import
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

## Stage 2 tasks (done)

- [x] PGN parsing (multi-game, headers, %clk)
- [x] Replay to positions (fen, uci, san, clock)
- [x] Position key (legal-only en passant)
- [x] Tests for edge cases
- [x] Verify + commit

## Open issues

- npm 11 blocks esbuild's postinstall script (harmless, esbuild works without it).
- `docs/product/spec.md` is a condensed copy of the spec (all requirements kept, prose shortened).

## Last verification (stage 2)

lint, typecheck, build OK; 30 tests pass (2 Postgres integration tests skip without DATABASE_URL). Stage 1: docker compose verified.
