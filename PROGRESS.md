# Progress

**Current stage:** 2: chess-domain
**Next step:** Implement PGN parsing and game replay in `packages/chess-domain` (chessops `pgn`), with tests for castling, en passant, promotion, mate, stalemate, illegal PGNs and multi-game files.

## Stage checklist

- [x] 1 Skeleton
- [ ] 2 chess-domain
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

## Stage 2 tasks

- [ ] PGN parsing (multi-game, headers, %clk)
- [ ] Replay to positions (fen, uci, san, clock)
- [ ] Position key (legal-only en passant)
- [ ] Tests for edge cases
- [ ] Verify + commit

## Open issues

- npm 11 blocks esbuild's postinstall script (harmless, esbuild works without it).
- `docs/product/spec.md` is a condensed copy of the spec (all requirements kept, prose shortened).

## Last verification (stage 1)

lint, typecheck, build OK. 16 tests passing (incl. Postgres integration). `docker compose up` OK: web :8080, api :3000, readiness 200, and 503 when postgres is stopped.
