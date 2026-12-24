# Visualization Trainer (prototype)

Chess visualization and calculation training: follow moves without the board moving, keep branching lines apart, and rebuild positions from memory.

- `npm run dev`: run locally
- `npm run build`: production build in `dist/`
- `npx tsx scripts/build-cop.ts <puzzles.csv> src/cop.json /opt/homebrew/bin/stockfish`: rebuild the Calculate or Play positions. Stockfish labels a position "calculate" when the best move beats the second best by at least 25 points of win chance (attack when the best keeps 55% or more, defence when only one move holds), and "play" when the top three moves are within 4 points in a balanced position. Every legal move gets scored, so any move the player tries can be judged. Takes about 10 minutes.
- `npm run exercises -- <puzzles.csv> src/exercises.json`: rebuild the exercises from a slice of the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0)

The board and rules come from Lichess's chessground and chessops (GPL-3.0). `src/chesslogic.ts` holds the shared logic, including a small forced-mate solver that checks every branch side line.

## Chess Visualization Course import (book content arrives 2027-01-04)

- `python3 scripts/extract-cvc.py <book.pdf> <raw.json>` reads the book PDF with PyMuPDF:
  - diagrams are decoded from the Chess Alpha font by glyph position, so dropped spaces don't matter;
  - this book's font uses h/b for the White knight and bishop and j/n for Black's, found by testing all 24 mappings against the moves;
  - it also pulls each exercise's text, ply count and opening code, plus the answer key in reading order.
- `npx tsx scripts/import-cvc.ts <raw.json> <out.json>` checks each exercise with chessops:
  - it finds the move sequence in the prompt (the longest legal run, whatever the phrasing) and replays it from the diagram;
  - it compares the result with the answer key's diagram, after playing the answer's own moves for "how does White mate" questions.
- The extracted content lives in `content-private/`, which git ignores. Book 1: 790 of 800 exercises verified, 217 with solution moves.
