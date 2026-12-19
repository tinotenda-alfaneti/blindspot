# Progress

**Current stage:** All 13 stages built.

- [x] Renamed to Blindspot (D16): eye-and-checker icon, favicon, tab title, Home text, README.

- [x] Full rename to Blindspot: `@blindspot/*` packages, Postgres user/DBs `blindspot` and `blindspot_test`, Compose project `blindspot` (dev data moved by dump and restore; old `chesslab_pgdata` volume kept as a backup). Stricter type-aware ESLint rules (floating and misused promises, exhaustive switches, type imports, eqeqeq); `packages/db` declares kysely and pg; `npm run check`.

- [x] All tests moved into per-package `test/` folders mirroring `src/`; old `chesslab_pgdata` volume deleted.

- [x] Pi deployment (D17): CI publishes ARM64 images from `main`; `deployments/pi/` has compose, deploy and backup scripts, systemd timers and an install script.

- [x] Live on sv1: repo public, deploy and backup timers installed, dev data restored (129 games). Domain is alfaneti.uk from now on (atarnet.org being dropped).

- [x] Phone fixes: moving through a game no longer scrolls the page; Progress tabs and wide tables fit (tables scroll inside their box); games list drops two columns on phones; menu sized to the visible screen (Settings was hidden); index.html no-cache so deploys show up.

**Next step:** blindspot.alfaneti.uk is live behind Access, and pushing to main deploys within about 2 minutes. The user tries the four-page app (Home, Games, Training, Progress) and says what's missing or what to remove. Don't add pages unasked.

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
- [x] 12 Academy (later removed: replaced by verified external lessons, see D10)
- [x] 13 Learning pathways

## Open issues

- Lichess pages answer automated fetches with a 403 bot challenge, so the 13 resources were verified with `node scripts/verify-resources.mjs --source`, against lila's routes and puzzle-theme list on GitHub (verifiedBy: source).
- **User rule:** never call the Chess.com/Lichess APIs or run analysis unasked (risk of looking like cheating during live games). Stage 9 sync must be manual, finished games only, auto-sync off.

- npm 11 blocks esbuild's postinstall script (harmless).
- `docs/product/spec.md` is a condensed copy of the spec.
- Analysis speed: about 2.5 s per position at depth 18 with 1 thread in Docker on Windows (~3 min for a 40-move game). Tune with ANALYSIS_DEPTH / ENGINE_THREADS if it's too slow.
- Lichess games export 404, explained: lila wraps /api/games/user in NoCrawlers, and my curl test request's user agent matched its crawler list. The Blindspot sync user agent does not match (there is a test for this). Not yet tried live. A 403 (bot protection) now gives a clear message suggesting a PGN download.
- Your 3 most recent Chess.com games are imported and analysed in the local Docker DB (real-data check of the classifier).
- Integration tests now use TEST_DATABASE_URL (blindspot_test DB). Earlier runs had wiped the dev DB, so the games were re-imported.
- Local Stockfish for tests: .stockfish/ (gitignored); set STOCKFISH_PATH to override.

## UI redesign (after stage 13)

Dark, board-first design: grouped left sidebar with icons (drawer on mobile), chunky green buttons, green board (own colours), player bars, an eval bar that flips with the board, a two-column move table, a hero card with stat tiles on Home, pill badges, step counters and segmented tabs. Pages keep their class names. Checked by screenshots (1440px and 600px): Home, Games, Game, Training, CCTV, Repertoire, Progress. Progress pass 2: stats strip with sparklines and better/worse chips, details split into Mistakes / Training / Games tabs. Softer cards. Motion: cards rise in sequence, bars grow, numbers count up, chart lines draw in; elements holding a board only fade, since chessground caches its bounds. Everything is off with reduced motion. lint, typecheck and build pass; 197 tests pass.

## Mistake focus (club level)

Small drops with no concrete reason are no longer reported. New categories: allowed_tactic (the opponent's reply wins material or starts a strong fork) and missed_trade (the best move was an even capture). A strong fork in the best line counts as a missed tactic even before material changes hands. Missed-material checks look 10 plies ahead for mistakes and blunders. "Unclassified" is labelled Positional and no longer becomes exercises. CLASSIFIER_VERSION (migration 0011): on start, the worker re-reviews outdated analyses from stored evals and retires stale cards. Real data: unclassified 6 → 1. 203 tests pass.

## Line player

A floating mini-board plays any engine line move by move: it autoplays, steps back and forward, has clickable moves, takes the arrow keys and closes with Esc. "Play" buttons sit on the game page's engine lines, the mistake card ("Best line" and "Their reply"), training feedback and CCTV engine lines. Checked in a real browser over the DevTools protocol. 205 tests pass.

## Multi-move exercises

Training exercises are puzzles: the player finds every move of the sequence and the opponent's replies play automatically. puzzleLine trims the engine line to mate, to the move that completes the material gain, or to the end of a run of checks and captures. Each step goes through POST /training/exercises/:id/check, which records nothing and reveals nothing. A wrong move is taken back with "try again". There's a Hint (highlights the piece to move) and Show solution (give up). Retries, hints or giving up grade the attempt incorrect, so it's reviewed tomorrow. Academy tasks match: a wrong move reveals nothing, and the solution comes only on request ("reveal"); the first try still counts for scoring. 217 tests pass.

## Last verification (stage 13)

lint, typecheck and build pass; 194 tests (47 files) pass. Recommender unit tests (needs, persistence, ≤3 recs, statuses, transfer before/after), catalogue tests (unverified external links rejected, internal links must match lessons), pathways API (status, completion requeues exercises, transfer), Learn page test. Docker on real data: 4 analysed games; "converting" in 2/4 (isolated), so nothing recommended yet.

Academy removed (user's call: real teachers beat home-made lessons). The Learn page now recommends only verified external material: 13 Lichess pages plus 11 YouTube lessons (each checked by YouTube oEmbed, with the channel name required to match). Each recurring weakness gets a video to watch, then a Lichess puzzle theme to practise, then the user's own exercises. Migration 0012 drops academy_progress. 180 tests pass (the Academy tests were removed with it).

Progress metrics scoped and piece stats added. New setting timeClasses (default rapid + classical; Lichess rule base + 40 × increment) filters Progress, Dashboard and Learn. Blitz (5+3) and daily games are left out. New Pieces tab: for each piece, mistakes per 100 moves with it, plus how often the better move was that piece's. POST /games/analyse-all queues every stored game in scope (local Stockfish only). Docker ENGINE_CONCURRENCY raised to 6 (16-core machine). On 14 Dec, 88 games were queued at the user's request. 185 tests pass. Note: with the full suite running in parallel, the real-Stockfish worker tests can hit the 5 s timeout. They pass on their own.

Videos now come only from big teaching channels (user's choice). The rule: an established channel (Chessfactor, John Bartholomew, ChessNetwork, Chess.com, Saint Louis Chess Club), a topic match, and an oEmbed channel check. View counts are not checked: that needs a YouTube API key. Replaced 8 small-channel videos, so there are now 12 videos and 25 resources in total (verify with `--source`).

All 93 rapid games analysed (14 Dec, ~45 min with 6 engines). Trend buckets now count back from the newest game, so the latest bucket is always a full 10. Headline cards use full buckets only. 23 of 155 serious mistakes are still unclassified: worth a look.

Classifier v3: new categories endgame_technique (theme: passed_pawn / rook / king; king only when the queens are off) and king_safety (a shield pawn moves or the king walks out, enemy queen on, not in endgames). allowed_tactic now looks 10 plies ahead for serious mistakes. Unclassified serious mistakes went from 23 to 9 (the rest are genuinely strategic). Board: chessground re-measures on resize and when an ancestor animation ends. The line-player intro no longer scales (that misplaced pieces and highlights). The hint is now a blue ring. Fork wording: "both rooks". 191 tests pass.

Games are named "Me vs Black - ddmmyy" or "White vs Me - ddmmyy" everywhere (full names when the side is unknown) (the chess-domain gameName helper; DTOs carry gameName instead of opponent). The training queue (training/queue.ts, planSession) puts due reviews first. New exercises are capped per day (setting newPerDay, default 10) and ordered by the most common serious mistake types in the last 20 in-scope analysed games, then by newest game. New exercises from blitz and daily games are left out. The rest wait as backlog. "Due" on the Dashboard and Progress pages equals today's session. 197 tests pass.

## CCTV habit (Checks, Captures, Threats, Vulnerabilities)

CCTV trainer rebuilt around the user's routine, in order C → C → T → V, with a timer and a 30 s target. For C, C and T you play the moves on the board, and each step is checked from the board alone (no engine): every check, every capture that wins or trades, and the strongest threat. For V you pick your move and say whether it's safe; it counts as safe when nothing is left hanging and it allows no mate in one and no real fork. Migration 0013 stores v2 attempts (version 2 rows; old ones are ignored by stats). Every mistake now carries its CCTV letter (cctvLetter), shown on the game page with a per-game CCTV scorecard. Progress has a CCTV tab: misses per game per letter, last 10 games against the 10 before, plus per-step trainer rates and average time. Home has a "Your last game" card (letter counts, Review it, or Analyse it if needed). Real data: Vulnerabilities is the most common miss (0.7 a game). lint, typecheck and build pass; 204 tests pass (one training integration test flaked once in the parallel run, then passed).

## Coach (plan, puzzles, play-outs, self-review, clock, rating)

- **Plan page:** the user's routine (evening game, then review, then a second game; bus puzzles on Lichess themes from their weaknesses; Logical Chess with Guess the move; a Sunday check). Weekly targets with bars, a streak, and a log for bus puzzles and reading. Home has a This week card.
- **Puzzle library:** imports the Lichess puzzle DB (`npm run puzzles:import -- <file>`; keeps plays ≥ 300, popularity ≥ 80, rated 400–2400). Modes: your weaknesses, mixed, missed before (1/3/7/21-day reviews) and Woodpecker sets. Has its own puzzle rating.
  - The dump is written by pzstd: 36 frames, each behind a skippable size header. Node's zstd decoder rejects skippable frames and stops after the first frame, so `zstdFileDecoder` decodes frame by frame. Imported 14 Dec at the user's request: 6.2 M read, 3.29 M kept, 6 min; picking a puzzle takes about 0.25 s.
- **Play it out:** 9 endgame drills (checked by local Stockfish in tests), plus convert and hold positions from the user's games, played against a lazily started Stockfish in the API, at 4 levels.
- **Self-review:** on the game page the engine stays hidden until the user marks critical moments, or skips. Then it shows found/missed/extra moments and clock use. Lichess study PGN comments merge into existing games on import (status annotated).
- **Progress:** a Clock tab (critical vs other moves, rushed critical moves, fast mistakes, long thinks on easy moves) and a Rating tab (rating line and training per week).
- **Guess the move:** for book games (Logical Chess).
- **Migration:** 0014_coach.
- **Real data:** 32 s on critical moves vs 23 s on the rest; 12 of 81 critical moves rushed; Chess.com rapid down 12 over 48 games.
- **Verification:** lint, typecheck and build pass; 244 tests pass.

## Back to the core (15 Dec)

The user asked what problem the app solves: _turning your own games into practice on your own recurring mistakes, and showing whether those mistakes are falling._ What duplicates Lichess or Chess.com is hidden. The nav is now Home, Games, Training (Your positions | CCTV drill tabs) and Progress. Plan, Puzzles, Play it out, Repertoire, Guess the move and Resources still work by URL but have no links. Home lost the plan card.

- **Puzzles go to Lichess:** a "Practise on Lichess" card (Home and Training) groups the serious mistakes in the last 20 games by kind. Each group links up to three Lichess puzzle themes, which the user opens. Themes come from the evidence (fork motif, mate-in-N, endgame type) via chess-domain `mistakeThemes`/`lichessPractice`. Endpoint: GET /training/lichess.
- **Real data:** allowed tactic 9 (Defensive move, Pin, Fork), missed tactic 9 (Fork, Pin, Skewer), missed win 6.
- The local puzzle table (3.3 M rows, 1.26 GB) is unused now but kept; drop it if they don't come back to it.
- **Verification:** lint, typecheck and build pass; 250 tests pass.

## Gloss (15 Dec)

A lighting-only layer at the end of styles.css: ambient glow, frosted sidebar, a light rim and top sheen on cards (pseudo-elements behind the content), gel buttons with a hover sheen (none with reduced motion), and glossy tabs, chips and nav. Chart marks stay flat. Delete the block to get the flat look back. Checked by screenshots of Home, Games, Training and Progress.

## Progress cog, outlined buttons (15 Dec)

The Progress header is just the title plus a cog. The cog opens a panel with "Games that count" (time-class checkboxes that save straight away and refresh every query) and the scope note: analysed, left out, not analysed. Time-class labels are shared from lib/labels. Secondary buttons are now outlined, not grey on grey, with a green hover. 251 tests pass.

## Games "Load games" menu, no visible page titles (15 Dec)

The Games page opens straight on the list. Its header holds Analyse all and a green **Load games** menu with three items: From Lichess and From Chess.com (manual sync; each shows the username and last load time), and Paste PGN (ImportPanel in a dialog rendered through a portal). The SyncPanel component and its test are gone; LoadGames.tsx and its tests replace them. Page `<h1>`s are hidden visually but kept for screen readers (`.main h1`), and whatever else is in the header sits on the right. Training's tabs share the header row with the session line. 252 tests pass.

## Home trimmed, Colour column gone (15 Dec)

Home now shows: what to work on, your last game (a plain count of mistakes and blunders, no CCTV letters), Practise on Lichess, and two tiles (exercises due, exercise accuracy). Recent mistakes and the analysis tiles are gone. "Today's games" lists only games from the last 24 h and hides when there are none. Games table: no Colour column (the game name already says it).

## CCTV drill and Progress CCTV tab removed (15 Dec, user's call)

CCTV stays the user's thinking routine at the board. It is judged by whether "allowed tactic" and "missed tactic" fall in their games, not by a drill. Training is just Your positions (TrainTabs deleted). The /cctv page still exists by URL with no links. The Progress CCTV tab is gone. "Training per week" on the Rating tab counts exercises only. Still on the game page: the CCTV scorecard and letter badges on mistakes; the user was asked whether to remove those too. 252 tests pass.

## Simpler review and training (15 Dec)

Removed: the CCTV scorecard and letter badges from game review; the Progress Rating tab (RatingChart.tsx deleted); the exercise move counter ("Find all N moves", and its dots), since a game never tells you how many moves to find. Training now opens on the exercise topic (chips, prompt, side to move, game) with Hint and Show solution under it, then the board; feedback sits beside the board. The "Today: …" session line is gone. Practise on Lichess is on Home only. 252 tests pass.

## Games analysis marks; Training board fixes (15 Dec)

Games: the Analysed column shows a green tick (done), a pulsing dot (queued or running), or a red cross (not analysed or failed). The cross opens a ConfirmDialog (components/ConfirmDialog.tsx, portal) before queueing Stockfish. Board coordinates are placed in percentages inside the edge squares (chessground's pixel offsets drifted and stuck out above the board). Training is one centred column: topic, buttons, board, then feedback below. The board is sized so the exercise fits the window (checked at 1366×768: no scrolling). 254 tests pass.

## Neutral exercise prompt (15 Dec)

Exercises show only "White/Black to move. What would you play?", the game, and a New/Review chip. The mistake type and "your Nth weakness" appear in the feedback after solving, because a real game never says what kind of problem it is. The stored per-exercise prompt is no longer shown. 254 tests pass.

Games: the Analyse all button was removed (all games already analysed). Games are now analysed one at a time with the red cross (15 Dec).

Games: the Opening column is now First move (SAN at ply 1). The API returns `firstMove` on GameSummary (a subselect on positions), with a test (15 Dec).

Training: a quiet first move is now asked through the first check or capture it prepares, within two player moves (e.g. Be6 then dxc3). "start" is now a reload icon and "Play line" is now "Play" (15 Dec).

Training fix: the reset icon now shows the puzzle position. Before, it showed where you finished, so clicking it did nothing (15 Dec).

Font: Lexend (variable, bundled via @fontsource, OFL) replaces the system font (15 Dec).

Cleanup (15 Dec): deleted the hidden features (CCTV, repertoire, learn/pathways, plan, puzzles, play-out, study) in web, API, contracts and chess-domain, plus content/. Migration 0015 drops their 11 tables, including the 1.26 GB puzzle copy (DB 1274 MB to 17 MB). The clock route moved to analytics/time.ts; self-review stays. 181 tests pass.

Home: the Train button shows only when exercises are due (15 Dec).
Exercises: clearly findable only (15 Dec). The next accepted-or-worse engine line must be at least 15 win-% worse than the best (otherwise no single answer). Find-the-win types must reach mate in 3 or at least +2 material within 3 own moves. CLASSIFIER_VERSION 4 re-filtered stored analyses: active cards 148 to 48; attempts kept.

Home advice names the specific pattern (15 Dec): chess-domain patterns.ts mistakePattern(category, evidence) gives piece+how and a habit tip. The overview insight.pattern has the top pattern in the top category over the last 10 games, with its count and latest example move. Allowed tactics are grouped by the opponent piece that starts the line.

Load games now offers "Analyse them" with one confirmation (15 Dec). Sync and paste import return toAnalyse: new games in the counted time classes with no analysis, and the web queues exactly those (AnalyseNew.tsx).

Named tactics (15 Dec): chess-domain motifs.ts findMotif detects fork, pin, skewer, discovered attack/check, double check, capture of the defender, overloaded, deflection, attraction (king/queen only), interference, square clearance, trapped piece, promotion, plus back-rank and smothered mates. Each needs board evidence, else null. It is used by the classifier (CLASSIFIER_VERSION 7), explanations, Home patterns with a per-tactic habit tip, and Lichess theme links. Real data: 49 of 64 tactic mistakes named. Mis-labels found on real games were fixed and added as tests.

Training (15 Dec): daily reviews. Every exercise comes back the next day from UTC midnight, whatever the grade (scheduleNext); migration 0016 pulled existing cards forward. The feedback shows a tactic chip (AttemptResponse.tactic from the mistake evidence motif via motifLabel). New exercises are still capped by newPerDay (10); 46 unseen are waiting.

Exercises need a concrete stake, scaled to rating (16 Dec, D18): every exercise must have mate, material won, a mate stopped, or material saved compared with the move played. Thresholds come from the player's rating in that game (exerciseLevel): under 1200, a piece within 2 own moves or mate in 2; 1200–1999, 2 pawns within 3 moves or mate in 3–4; 2000+, a pawn within 4 moves or mate in 5. Defensive exercises ask only the saving move (no engine continuation to play). The worker passes the after-move lines and the PGN rating. CLASSIFIER_VERSION 8. Dry run on real data: 48 active exercises to 35 (king safety and missed trade gone; allowed tactic 14 to 8). Mobile: the Load games menu stays on screen (actions kept right, popovers capped at the screen width) and the paste dialog scrolls.

Home: the "Your last game" card was removed (user's call, 16 Dec), with its API field (overview.lastGame), CSS and test. Home now shows: what to work on, Practise on Lichess, two tiles, and today's games.

Exercise feedback from the board (16 Dec, ideas from a coaching site the user found): chess-domain feedback.ts. **Your move** rates the first try: best, good, a slip (allows mate in one, or leaves more material to be taken than the best move does, with the count), or misses the point; it also says when the try repeats the game move. **Count it** shows attackers and defenders on the square where material changes hands: what the game move allowed, and what the best line wins (recaptures don't count as wins). Computed at attempt time from stored mistakes (no engine, no migration). AttemptResponse gains yourMove and exchanges.

Stepped hints (16 Dec, idea from Fritz 21's guided hints): the hint button goes Hint: scan, then Hint: piece, then Hint: move, per move to find. The scan is the user's CCTV routine on the current position from the board alone (chess-domain scan.ts): number of checks, captures and how many win material, their threats (your loose pieces, a mate-in-one threat), and a Vulnerabilities reminder. GET /training/exercises/:id/hint takes level (1–3) and returns level, scan, square, san; puzzleHint was replaced by puzzleHintStep. The board shrinks while the scan shows so the exercise still fits the window. Any hint still grades the attempt as helped.

Phone check (16 Dec): drove the new build in headless Chrome over CDP at 360×740, 390×750, 390×844 and 412×915 against a throwaway copy of the dev DB (re-reviewed with CLASSIFIER_VERSION 8: 35 cards). Load games menu and Paste PGN dialog stay on screen, no sideways overflow anywhere, feedback and Count it fit. Fixed on the way: the scan box was 222 px tall and pushed the board off screen. It is now compact (one line per letter, shorter Vulnerabilities text), the exercise board is sized by 100dvh (leaves out the address bar), and on phones it shrinks while a hint is open (15 px rem there).

Training: all exercises (16 Dec). Training has two tabs, Today and All exercises (URL ?view=all; ?exercise=id opens one, so the phone back button works). The list shows every exercise in training, newest game first: game, move and side to move, type and tactic, solved/attempts with the last result, and New / Due today / next date, with a type filter. Opening one practises it now (the attempt is recorded and it is rescheduled as usual); its button says Back to the list. API: GET /training/exercises and GET /training/exercises/:id (no solution). The board is now sized by measuring (useFitBoard: the space left below the tabs, question and any hint, re-measured on resize), replacing the fixed rem allowances, which broke whenever a hint wrapped. Checked in headless Chrome at 1366×768, 1440×900, 390×844 and 360×740: everything fits.

Training list type filter (16 Dec): the native select is now a small menu like Load games (button with chevron, a count per type, scrollable past 320 px). useDismiss moved to lib/useDismiss.ts. Phones: form fields use 16 px text, because iPhone Safari zooms the page in when a field under 16 px gets focus and stays zoomed (the user saw the header grow after picking a type).

Phone top bar fix (16 Dec): on phones the app grid (min-height 100vh, one column) had no row sizes, so a page shorter than the screen (a filtered exercise list of one) shared the spare height with the top bar, which grew to ~246 px (seen on the user's Android phone; not zoom). Now grid-template-rows: auto minmax(0, 1fr). Checked at 393×760: the top bar stays 54 px on the filtered list, Home, Progress and Settings. The earlier iOS-zoom guess (16 px fields) stays: harmless and correct for iPhones.

## Find their threat (Heisman's first question)

- [x] New exercise kind 'threat' (migration 0017: `exercises.kind`, unique on game, ply, kind). Built from a mistake where the threat was already on the board before the player's move (turn passed: a mate in one, or a capture netting at least the rating's minMaterial after recaptures) and the opponent's best reply was that threat. The board shows the opponent to move, oriented from the player's side; the player plays the threat. Scan hint counts their checks and captures; feedback says "Their threat" with the count on the piece. Ranks in the daily queue by its mistake's category. CLASSIFIER_VERSION 9. Real data: 7 from 228 mistakes. 244 tests pass.
- [x] CI pulls postgres, buildkit and the base images from the ECR Public mirror (Docker Hub refused the runners).
- Research reports (kept out of git): `reports/Evidence based chess training.md`, `reports/Grandmaster coaching advice for improvers.md`. Both point next to expanding review intervals, then a two-sided safety step in the hints.

## Study notes drive the exercises

- [x] The player's own notes (e.g. their Lichess study, downloaded as PGN and loaded like games) are stored in `games.notes` (migration 0018), not by replacing the PGN, so clocks stay. A chapter attaches to the stored game by identity or else by the exact same moves (study headers differ), so no duplicate game. Re-importing edited notes replaces them. Exercises at a commented position (note after the opponent's move or on the player's move) come first among new ones, even outside the chosen time classes; the note shows after answering and as a "Your note" chip in the list. User's call: comments only reorder, they don't create exercises without a concrete stake (D18 stands). 248 tests pass.

## Insights tab (19 Dec)

- [x] Free versions of the Chess.com Diamond "Insights" stats (user's call: paywalled stats are fair game). Progress has a new **Insights** tab that replaces the Games tab; the two low-clock figures moved to Clock. It shows accuracy for the whole game, opening, middlegame and endgame (Lichess formula on our evals), then four sections. **Openings:** opening accuracy, mistakes per game, and results by opening and colour (Lichess and Chess.com names merged into families). **Tactics:** found and allowed by motif, with missed examples that link to the position. **Strategy:** middlegame accuracy when worse, equal or better, and on pawn moves against piece moves, filtered by open, semi-open or closed centre. **Endgames:** results by where you stood at the start of the endgame, and accuracy by ending type. Each stat shows all games against the last 10, because there's no peer data. chess-domain `insights.ts` does the per-game work and `GET /analytics/insights` (analytics/insights.ts) aggregates it; it takes about 0.4 s over 98 games. Real data: you won 1 of 8 endgames from equal and 11 of 17 from better. 260 tests pass.
- [x] Book moves (user asked): the Lichess chess-openings list (CC0, 3,865 named lines, downloaded once and bundled as `services/api/src/modules/analytics/openings-data.ts`; regenerate from a.tsv to e.tsv) gives a book of every position on a named line. chess-domain `opening-book.ts` (buildOpeningBook, followBook). Openings now shows book moves per game, who left the book first, the accuracy of your first move out of the book (with mistake examples), and per opening the book moves and the variation you reach most often. Real data: 3.0 book moves a game; you left the book first in 59% of games. The book builds in 0.26 s on first use. 265 tests pass.
- Next idea the user liked (not started): endgame practice themes like chess.com/endgames (checkmates, pawn, minor piece, rook, queen).

**Next step:** study notes and the Insights tab (with book moves) are committed and pushed (19 Dec). The user tries Insights. Candidates: endgame practice themes; expanding review intervals (replacing every-day reviews), then a "beginner's eyes" safety step before the verdict.
