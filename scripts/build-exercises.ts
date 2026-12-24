// Turns a slice of the Lichess puzzle database (CC0) into visualization exercises.
// Usage: npx tsx scripts/build-exercises.ts <puzzles.csv> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { parseUci, makeUci } from 'chessops/util';
import { legalMoves, playLine, matePV, finalQuestions, moveLabel } from './lib/chesslogic-ops.ts';

const [, , csvPath, outPath] = process.argv;
const rows = readFileSync(csvPath, 'utf8').trim().split('\n').slice(1);

// Deterministic sampling so rebuilds give the same set.
let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const follow: any[] = [], recall: any[] = [], branch: any[] = [];
const seenGames = new Set<string>();

for (const row of rows) {
  const [id, fen, movesStr, ratingS, rdS, popS, playsS, themesS, gameUrl] = row.split(',');
  const rating = +ratingS, rd = +rdS, pop = +popS, plays = +playsS;
  if (rd > 90 || pop < 85 || plays < 300) continue;
  const game = gameUrl.split('/')[4]?.split('#')[0];
  if (seenGames.has(game)) continue;
  const setup = parseFen(fen); if (setup.isErr) continue;
  const pos0 = Chess.fromSetup(setup.value); if (pos0.isErr) continue;
  const moves = movesStr.split(' ');
  const start = pos0.value.clone();
  const m0 = parseUci(moves[0]); if (!m0 || !start.isLegal(m0)) continue;
  start.play(m0);
  const startFen = makeFen(start.toSetup());
  const sol = moves.slice(1);
  const themes = themesS.split(' ');
  const pc = start.board.occupied.size();
  const base = { id, gameUrl, lichessRating: rating, startFen, turn: start.turn, pieces: pc };

  // Rebuild the position: 5-14 pieces.
  if (recall.length < 120 && pc >= 5 && pc <= 14 && rand() < 0.15) {
    recall.push({ ...base, type: 'recall', rating: 500 + 90 * pc });
    seenGames.add(game); continue;
  }
  // Follow the moves: mate puzzles, 3-7 plies.
  if (follow.length < 160 && themes.includes('mate') && sol.length >= 3 && sol.length <= 7) {
    const line = playLine(start, sol); if (!line) continue;
    const qs = finalQuestions(line, 'At the end, ');
    if (qs.length < 2) continue;
    follow.push({ ...base, type: 'follow', line, questions: qs.slice(0, 3),
      rating: Math.round(600 + 140 * sol.length + 0.25 * (rating - 1500) + 15 * pc) });
    seenGames.add(game); continue;
  }
  // Branching: mate-in-2/3 with few pieces. Main line plus one alternative defense, verified as forced mate.
  if (branch.length < 70 && (themes.includes('mateIn2') || themes.includes('mateIn3')) && pc <= 12) {
    const line = playLine(start, sol); if (!line) continue;
    const afterFirst = start.clone(); afterFirst.play(parseUci(sol[0])!);
    const alts = legalMoves(afterFirst).filter(d => makeUci(d) !== sol[1]);
    for (const d of alts) {
      const p = afterFirst.clone(); p.play(d);
      const pv = matePV(p, Math.ceil((sol.length - 1) / 2));
      if (!pv || pv[0] === sol[2]) continue;
      const side = playLine(start, [sol[0], makeUci(d), ...pv]);
      if (!side) continue;
      const qa = finalQuestions(line, 'Main line: at the end, ').filter(q => q.kind === 'square').slice(0, 1);
      const qb = finalQuestions(side, `In the side line ${moveLabel(1, start.turn, side.san[1])}, at the end, `);
      const qbs = qb.filter(q => q.kind === 'square').slice(0, 1);
      const qbc = qb.filter(q => q.kind === 'choice');
      if (!qa.length || !qbs.length) continue;
      branch.push({ ...base, type: 'branch', main: line, side, branchPly: 1, questions: [...qa, ...qbs, ...qbc],
        rating: Math.round(1000 + 110 * (line.san.length + side.san.length) + 0.2 * (rating - 1500)) });
      seenGames.add(game);
      break;
    }
  }
  if (follow.length >= 160 && recall.length >= 120 && branch.length >= 70) break;
}

writeFileSync(outPath, JSON.stringify({ source: 'Lichess puzzle database (CC0), database.lichess.org', follow, recall, branch }));
console.log({ follow: follow.length, recall: recall.length, branch: branch.length });
