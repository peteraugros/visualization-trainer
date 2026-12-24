# Visualization Trainer (prototype)

Chess visualization and calculation training: follow moves without the board moving, keep branching lines apart, and rebuild positions from memory.

- `npm run dev`: run locally
- `npm run build`: production build in `dist/`
- `npx tsx scripts/build-cop.ts <puzzles.csv> src/cop.json /opt/homebrew/bin/stockfish`: rebuild the Calculate or Play positions. Stockfish labels a position "calculate" when the best move beats the second best by at least 25 points of win chance (attack when the best keeps 55% or more, defence when only one move holds), and "play" when the top three moves are within 4 points in a balanced position. Every legal move gets scored, so any move the player tries can be judged. Takes about 10 minutes.
- `npm run exercises -- <puzzles.csv> src/exercises.json`: rebuild the exercises from a slice of the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0)

The board and rules come from Lichess's chessground and chessops (GPL-3.0). `src/chesslogic.ts` holds the shared logic, including a small forced-mate solver that checks every branch side line.
