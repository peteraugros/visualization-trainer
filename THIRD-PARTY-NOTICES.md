# Third-party notices

The trainer bundles or serves these components. Each stays under its own license.

| Component | Use | License | Source |
|---|---|---|---|
| chessground 9.2.1 (Lichess) | the board | GPL-3.0-or-later | https://github.com/lichess-org/chessground |
| chessops 0.15.2 (Lichess) | chess rules, FEN, SAN | GPL-3.0-or-later | https://github.com/niklasf/chessops |
| Stockfish 10 via stockfish.js 10.0.2 | opponent replies and move checks in Calculate or Play (`public/engine/`, served unmodified; license text in `public/engine/Copying.txt`) | GPL-3.0 | https://github.com/nmrugg/stockfish.js/tree/v10.0.2 |
| Lichess puzzle database | positions for the exercises | CC0 | https://database.lichess.org/#puzzles |

chessground and chessops are compiled into the site's JavaScript bundle, so the
bundle as a whole is a combined work under the GPL. The complete source for it
is this repository.
