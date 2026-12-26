# Visualization Trainer (prototype)

Chess visualization and calculation training: follow moves without the board moving, keep branching lines apart, and rebuild positions from memory.

- `npm run dev`: run locally
- `npm run build`: production build in `dist/`
- `npx tsx scripts/build-cop.ts <puzzles.csv> src/cop.json /opt/homebrew/bin/stockfish`: rebuild the Calculate or Play positions. Stockfish labels a position "calculate" when the best move beats the second best by at least 25 points of win chance (attack when the best keeps 55% or more, defence when only one move holds), and "play" when the top three moves are within 4 points in a balanced position. Every legal move gets scored, so any move the player tries can be judged. Takes about 10 minutes.
- `npm run exercises -- <puzzles.csv> src/exercises.json`: rebuild the exercises from a slice of the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0)

The board and rules come from Lichess's chessground and chessops (GPL-3.0). `src/chesslogic.ts` holds the shared logic, including a small forced-mate solver that checks every branch side line.

## Book import tools

- `python3 scripts/extract-cvc.py <book.pdf> <raw.json>` reads the book PDF with PyMuPDF:
  - diagrams are decoded from the Chess Alpha font by glyph position, so dropped spaces don't matter;
  - this book's font uses h/b for the White knight and bishop and j/n for Black's, found by testing all 24 mappings against the moves;
  - it also pulls each exercise's text, ply count and opening code, plus the answer key in reading order.
- `npx tsx scripts/import-cvc.ts <raw.json> <out.json>` checks each exercise with chessops:
  - it finds the move sequence in the prompt (the longest legal run, whatever the phrasing) and replays it from the diagram;
  - it compares the result with the answer key's diagram, after playing the answer's own moves for "how does White mate" questions.
- Extracted book content lives in `content-private/`, which git ignores and is never published from this repo.
- `npx tsx scripts/prepare-cvc.ts <1|2> <verified.json> <out.json>` builds a book for the app (sections, chapters, credit line).

## Course library (both books, signed-in accounts only)

The author granted full use of CVC Books 1 and 2 on Elements of Chess on 2026-12-25, credited to
Ian Anderson and Gelvert Publishing. The books are **not** in this public repo or its build: the
Course view (`src/library.ts`) signs in to the Elements of Chess server (dayknight
`routes/vtLibrary.js`) and fetches a book only for an account with access, keeping it in memory
for the visit. Peter invites people from `vt-library-admin.html` on dayknight; each gets a
one-time `?setup=` link to choose a password. Progress is per book (`cvc` for Book 1, `cvc2` for
Book 2). `npm run build:cvc` still makes the private single-file preview with Book 1 bundled.

## Beta study

January 2027 research instrumentation, opt-in only (`src/research.ts`). Nothing is sent unless a
player joins with a beta code (`?beta=CODE` or the card on the Progress page) and agrees to the
consent text. Assessment forms are in `src/assessment.json`, built by
`python3 scripts/build-assessment.py`; their exercises are removed from training. The server,
dashboard, privacy and retention rules are documented in the dayknight repo at
`md/vt-beta-research.md`. Set `VITE_VT_API` to point a dev build at a local server.

Unit tests: `npm test` (uses the pinned `tsx` devDependency).

**Calculate or Play teaching path** (`src/learn.ts`, `src/signs.ts`): five steps (Show,
Together, Try, Mix, Test) built on a four-question checklist (kings, loose pieces, their
threat, my forcing moves). The section opens on practice; the steps and the fork lesson are
optional, in the closed "Learn step by step" fold above the question. Every position-specific sentence is computed from the board and
the stored engine analysis. A wrong call opens the help panel (Try again, three hints, Show
me why, Show the answer, One like this). Moving up: 4 of the last 5 calls right without
hints; two misses in a row go back to Together. The path bar lets anyone jump to any step.

**The fork lesson** (`src/lesson-fork.ts`, open with `?lesson=fork` or the "Lesson: the fork"
button): pass, find Black's fork by hand, watch what it wins, find two fixes, compare the
same board with the rook on a1, decide play or calculate for both, then meet "sharp". No
numbers or scores; optional read aloud. Engine lines: `python3 scripts/analyse-cop-lines.py`.

**Questions** (`src/questions.ts`, applied by `npx tsx scripts/build-questions.ts`): Follow and
Branches questions must need the board. No square named in a question or accepted as an answer may
appear in the moves shown, there are no check/checkmate questions, and some Follow lines stop before
the mate. `scripts/test-questions.ts` enforces this on every exercise.

**Calculate or Play labels** (`src/labels.ts`): calm, sharp or critical, from every move's score and
the pass test, at two search depths (`scripts/analyse-cop-labels.ts`, then
`scripts/apply-cop-labels.ts`). Only Calm and Critical positions whose label holds at both depths are
used; Sharp is kept for a later level.

**Feature freeze until 2027-02-01.** Only security, reliability, licensing, confirmed defects,
author onboarding blockers and approved research instrumentation. New ideas go in `BACKLOG.md`.
