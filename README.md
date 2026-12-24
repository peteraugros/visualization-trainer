# Visualization Trainer (prototype)

Chess visualization and calculation training: follow moves without the board moving, keep branching lines apart, and rebuild positions from memory.

- `npm run dev`: run locally
- `npm run build`: production build in `dist/`
- `npm run exercises -- <puzzles.csv> src/exercises.json`: rebuild the exercises from a slice of the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0)

The board and rules come from Lichess's chessground and chessops (GPL-3.0). `src/chesslogic.ts` holds the shared logic, including a small forced-mate solver that checks every branch side line.
