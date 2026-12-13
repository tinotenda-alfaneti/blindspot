# ChessLab — Product Requirements & Technical Design (v1.0)

> Condensed copy of the original specification, kept as the requirements reference. Where it conflicts with `docs/decisions.md` (e.g. Go → TypeScript, docs-first → build-first), the decisions win.

## 1. Summary
ChessLab is a personalised chess improvement platform that turns a player's own games into an adaptive learning programme. Every game should generate information about what the player needs to learn; every training session should help them make better decisions in future games.

It combines: Stockfish game analysis, personalised exercises from mistakes, tactical and positional training, structured chess education, opening repertoire management, spaced repetition, and improvement analytics. Initially personal and self-hosted, designed for open-source distribution and eventually multiple users.

## 2. Vision and target user
Build a personal chess coach focused on understanding and decision-making, not just playing more games.

Capabilities to develop: tactical awareness (forks, pins, skewers, discovered attacks, combinations); threat recognition; calculation; positional understanding (space, pawn structures, weak squares, piece activity); opening knowledge; endgame knowledge; self-awareness (recurring weaknesses, measured improvement).

First user: about 900 online rapid. Priorities: avoid hanging pieces, recognise opponent threats, spot tactics, follow a consistent pre-move thought process, improve short calculation, learn opening principles and fundamental endgames. Difficulty adapts as the player improves. Understanding over memorisation; avoid overwhelming beginners.

## 3. Modules

### 3.1 Dashboard
Recent games, games awaiting analysis, exercises due, recent mistakes, training activity, performance by learning category, progress over time. Actionable over decorative, e.g. "you repeatedly overlook opponent threats and have N relevant exercises" rather than an accuracy score.

### 3.2 Game Analysis
Import PGN (Chess.com and Lichess games); interactive board; move navigation; SAN; FEN reconstruction; Stockfish analysis; evaluations; principal variations; inaccuracies, mistakes and blunders; missed tactics; evaluation graph; position annotations; saved positions.

Stockfish gives analysis, not education. For each significant mistake, try to answer:
1. What changed after the opponent's previous move?
2. What was the opponent threatening?
3. Which candidate moves were available?
4. Why was the played move inferior?
5. What was the strongest response?
6. What concept explains it?

Distinguish tactical, positional and uncertain classifications.

### 3.3 Personalised Training (primary differentiator)
Convert useful positions from the player's games into exercises. Types: find the best move; identify the threat; find the tactical idea; calculate the variation; identify the weakness; find the winning continuation; find the defensive resource.

Workflow:
1. Select a position from an analysed game.
2. Identify the learning objective.
3. Present it without the solution and let the player inspect it.
4. Ask for the threat or idea.
5. Accept a legal move or sequence.
6. Compare with the engine.
7. Give feedback and an explanation.
8. Record the attempt and schedule a review.

Don't reject every move that isn't Stockfish's first choice; support alternative solutions and acceptable move ranges.

### 3.4 Chess CCTV
Pre-move process trainer with four steps:
1. Observe: what changed after the opponent's move?
2. Threats: what is the opponent threatening?
3. Candidates: what are reasonable moves?
4. Calculate: what happens after my move and their best reply?

The player submits reasoning before seeing the engine. Track: threat identified, relevant candidates considered, strongest reply anticipated, hanging pieces recognised, final decision reasonable. Goal: separate calculation problems from threat-recognition and decision problems.

### 3.5 Chess Academy
Curriculum: opening principles, tactical motifs, positional principles, calculation, checkmate patterns, basic endgames, pawn endings, rook endings, middlegame planning. Each lesson has: objective, explanation, illustrative position, interactive exercise, common mistakes, mastery assessment. Modular: new lessons need no architecture change.

### 3.6 Opening Repertoire
Store variations, annotate moves, explain the purpose of moves, practise positions, track mistakes in real games, identify unfamiliar positions, review with spaced repetition. Emphasise plans and principles over long memorised lines.

### 3.7 Analytics: is the player actually improving?
Track:
- Blunders per game.
- Missed tactics.
- Missed opponent threats.
- Hanging-piece frequency.
- Opening performance.
- Endgame performance.
- Exercise accuracy.
- Repeated mistakes.
- Performance under time pressure.
- Familiar vs unfamiliar positions.

Introduce a **recurring mistake rate** (e.g. are missed forks less frequent after targeted training?). Centipawn loss must not be the only measure.

## 4. Technical architecture (original)
Modular monolith plus a separate worker for engine analysis; no premature microservices; a shared chess domain model independent of HTTP, DB and frontend.

Original stack: React + TS, Chessground, chessops, Go backend, Stockfish, PostgreSQL, a Postgres-backed queue, REST, Docker / Compose, Kubernetes later. (Backend changed to TypeScript, see D1.)

Check every dependency's licence; have an explicit open-source licensing strategy with attribution.

## 5. Domain model
Entities:

| Entity | Description |
|---|---|
| User | ChessLab user |
| Game | Imported game |
| Move | Move in a game |
| Analysis | Engine analysis run |
| Position | Chess position |
| PositionAnalysis | Evaluation and variations |
| Exercise | Training exercise |
| ExerciseAttempt | Player's response |
| TrainingCard | Spaced-repetition state |
| Review | Historical review record |
| Repertoire | Opening repertoire |
| Annotation | Human note |

Rules:
- PGN retained as the original.
- FEN for positions.
- UCI internally, SAN for users.
- Exercises store the source game, move number and side to move.
- Position identity includes side to move, castling and en passant; the same board layout is not necessarily the same position.
- Engine analysis records engine name/version, depth, nodes, limits, evaluation and PV.
- Evals are normalised to White's perspective and converted to the player's perspective on display.
- Mate is represented separately from centipawns.

## 6. Analysis pipeline
PGN import → parse/validate → reconstruct positions → queue job → Stockfish → compare played moves → identify significant mistakes → classify → generate exercises → update learning profile.

Classification is deterministic and rule-based at first. Categories: hanging piece, missed capture, missed checkmate, missed tactic, king safety, missed defensive move, positional deterioration, missed winning continuation.

Be conservative: a big eval drop doesn't explain why a move was bad, so classify as **unclassified** when the evidence is insufficient.

Exercise quality: not every mistake becomes an exercise. Each exercise must have a legal position, a valid solution and an understandable objective; alternatives must be considered; the engine result must be reliable; and the exercise must suit the player's level.

## 7. Spaced repetition
FSRS or SM-2. Inputs: correctness, response time, confidence (optional), history, difficulty.

Initial heuristic:

| Result | Next review |
|---|---|
| Missed | 1 day |
| Idea recognised, wrong move | 1–2 days |
| Correct but slow | 3 days |
| Correct and confident | 7 days |
| Repeated mastery | 14–30 days |

These are parameters to validate. Distinguish memorising seen positions from pattern recognition on unfamiliar ones.

## 8. MVP
Four capabilities: import games, analyse games, convert mistakes into exercises, review exercises and track performance.

Screens:
- **Dashboard:** games, pending analyses, due exercises, recent mistakes, basic progress.
- **Games:** list with result, date, opening, analysis status.
- **Game Analysis:** board, moves, eval, graph, PVs, mistakes, explanations.
- **Training:** one exercise at a time, board, move submission, feedback, explanation, scheduling.
- **Progress:** attempts, accuracy by category, recurring mistakes, review consistency, trends.

Initial API (versioned and validated):

| Method | Endpoint |
|---|---|
| POST | /games/import |
| GET | /games |
| GET | /games/{id} |
| POST | /games/{id}/analyse |
| GET | /games/{id}/analysis |
| GET | /training/next |
| POST | /training/attempts |
| GET | /training/history |
| GET | /analytics/overview |

## 9. Roadmap (original)
1. Foundation.
2. Chess domain (FEN/PGN parsing, legal moves, SAN/UCI, replay; test castling, en passant, promotion, mate, stalemate, repetition; use an established library).
3. Importing.
4. Stockfish integration (UCI, lifecycle, jobs, parsing, PVs, comparisons, timeouts/cancellation, version tracking; worker pool, not one process per position; no interference between engine sessions).
5. Analysis UI.
6. Exercise generation.
7. Training and analytics.
8. Testing and release.

## 10. Future features
CCTV (P1), spaced repetition (P1), repertoire (P1), positional exercises (P2), endgame trainer (P2), advanced analytics (P2), AI explanations (P3; optional layer grounded in engine evidence, with a replaceable provider; **decided: not built, must stay free**), Lichess sync (P3), multi-user (P3).

## 11. Non-functional requirements
- **Reliability:** no loss of games or attempts; recoverable jobs; useful errors; reproducible migrations.
- **Performance:** fast imports; async analysis; observable progress; configurable concurrency.
- **Maintainability:** modular code, clear boundaries, documented API, tests, recorded decisions.
- **Security:** validate PGNs, never execute untrusted input, limit expensive jobs, protect game data, no credentials in logs.
- **Portability:** Docker, configurable environment, no dependency on one chess platform, self-hostable.

## 12. Success criteria
- **Product:** reliable import, completed analyses, useful exercises, accurate grading, reliable attempt recording.
- **Chess:** fewer hanging pieces per 10 games, fewer missed threats, better tactical exercise performance, fewer recurrences of identified mistakes, better results on unfamiliar positions, a more consistent thinking process. Rating is monitored but is not the only metric.

## 13. Open source
- **Initial release:** single user, self-hosted, Docker Compose, PGN import, local Stockfish.
- **Later:** Lichess integration, multi-user auth, configurable engine settings, docs, contribution guidelines, Kubernetes, community resources.
- Personal game data stays private by default; no proprietary APIs for core features.

## 14. Core principle
Complement Lichess, Chess.com and Stockfish rather than replace them. The differentiator is connecting playing, analysing and learning. The goal: teach something meaningful from a lost game, and establish whether the lesson was actually learned.

---

# Addendum: Learning Pathways & Resource Recommendations

**Purpose:** Recommend existing high-quality free material (Lichess by default) that addresses identified weaknesses. ChessLab guides the user to resources; it doesn't recreate every lesson.

**1. Identify learning needs.** Analyse mistakes across games and exercises, and separate isolated blunders from persistent gaps. Categories:
- Tactical patterns (forks, pins, skewers, discovered attacks, deflections).
- Threat recognition and defensive calculation.
- Checks, captures and threats.
- Calculation and candidate selection.
- Positional play (pawn structures, weak squares, piece activity, open files).
- Opening principles and middlegame plans.
- Endgames (K+P, rook, basic theoretical).
- Converting advantages and defending difficult positions.

**2. Recommend Lichess resources.** Lessons, practice, studies and so on. Each recommendation explains: what the user struggles with, why this resource is relevant, what to learn, and what to practise next. Link directly to the resource. Prefer official Lichess material; use curated community studies only when official material doesn't cover the topic.

**3. Learning pathway.** Order recommendations from foundational to advanced; don't overwhelm the user; prioritise the most frequent and highest-impact weaknesses. The user can mark a resource started, completed or not useful.

**4. Measure transfer.** After a lesson: generate exercises on the same concept, track performance, watch later games for the weakness becoming less frequent, and adjust recommendations.

**Example:**

| Priority | Learning need | Resource |
|---|---|---|
| 1 | Threat recognition | Lichess basic tactics lessons |
| 2 | Pins and forks | Lichess practice |
| 3 | Defensive calculation | Curated Lichess study |

**Resource catalogue metadata:** title, URL, source (official/community), topic, subtopic, difficulty, prerequisites, type (lesson/study/practice/video/article), last verified date. Don't assume Lichess has a lesson or API for every topic; support manually curated links and other free sources.

**Principles:**
- Recommendations are evidence-based, not driven by rating.
- Prefer free resources, with Lichess as the default.
- Always explain relevance.
- Repeating a mistake doesn't reveal its cause.
- Completing a lesson isn't the same as learning: look for evidence in later practice and games.
- External resources supplement ChessLab's training; they don't replace it.

**Acceptance criteria:**
- Weaknesses map to topics.
- ChessLab recommends verified Lichess resources, with relevance explained.
- Progress on resources is tracked.
- Completing a resource can trigger related exercises.
- ChessLab measures whether the weakness decreases.
