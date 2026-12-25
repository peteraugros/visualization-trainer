# Third-party notices

What the published site ships to browsers. Each component stays under its own license;
full texts are served at `licenses.txt` (source: `public/licenses.txt`).

| Component | Use | License | Source |
|---|---|---|---|
| cm-chessboard 8.15.8 (Stefan Haack) | the board, markers, arrows | MIT | https://github.com/shaack/cm-chessboard |
| cm-chessboard "standard" pieces (Cburnett, Rfc1394; modified by Stefan Haack) | piece pictures | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard |
| chess.js 1.4.0 (Jeff Hlywa) | chess rules, FEN, SAN | BSD-2-Clause | https://github.com/jhlywa/chess.js |
| Stockfish 10 via stockfish.js 10.0.2 | opponent replies and move checks in Calculate or Play (`public/engine/`, served unmodified as a separate program in a web worker; license text in `public/engine/Copying.txt`) | GPL-3.0 | npm `stockfish.js` 10.0.2 by Niklas Fiekas (Lichess). Complete corresponding source hosted in `public/engine/source/` (repository niklasf/stockfish.js at commit e105072, the 10.0.2 release); see `public/engine/SOURCE.txt` |
| Lichess puzzle database | positions for the exercises | CC0 | https://database.lichess.org/#puzzles |

Not shipped: cm-chessboard's "staunty" piece set (CC BY-NC-SA, non-commercial) is not used.

## Build tools only

`scripts/` (which builds the exercise data and imports the course books) still uses
chessops 0.15.2 (Lichess, GPL-3.0-or-later), as a dev dependency, through
`scripts/lib/chesslogic-ops.ts`. None of it is bundled into the site. The data
those scripts produce (positions and moves) is chess facts, not chessops code.
