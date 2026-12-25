// Unit checks for src/explain.ts:  npx tsx scripts/test-explain.ts
import { scoreShape, forcingReport, lineFromSans, materialChange, consequence, band, reviewCop, evalNote } from '../src/explain';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`);
};
// Replay lines: castling both sides, en passant, promotion with check, checkmate.
const castle = lineFromSans('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['O-O', 'O-O-O']);
eq('castling kingside then queenside', castle && castle.uci, ['e1g1', 'e8c8']);
eq('castling SAN kept', castle && castle.san, ['O-O', 'O-O-O']);
const ep = lineFromSans('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', ['exd6']);
eq('en passant removes the pawn', ep && ep.fens[0].split(' ')[0], '4k3/8/3P4/8/8/8/8/4K3');
const promo = lineFromSans('7k/1P6/8/8/8/8/8/K7 w - - 0 1', ['b8=Q+']);
eq('promotion with check', promo && [promo.uci[0], promo.san[0]], ['b7b8q', 'b8=Q+']);
const mate = lineFromSans('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['Ra8']);
eq('checkmate SAN is canonical (Ra8 becomes Ra8#)', mate && mate.san[0], 'Ra8#');
eq('illegal move gives null', lineFromSans('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['Rh9']), null);
eq('alternative continuation from mid-line', lineFromSans('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['Ke2', 'Kd8'])?.san, ['Ke2', 'Kd8']);
// Material in chess words, from the player's side.
eq('lose a queen', materialChange('4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'white').text, 'you lose a queen');
eq('win a rook (as black)', materialChange('4k3/8/8/8/8/8/R7/4K3 b - - 0 1', '4k3/8/8/8/8/8/8/4K3 b - - 0 1', 'black').text, 'you win a rook');
eq('exchange down: rook for bishop', materialChange('4k3/8/2b5/8/8/8/R7/4K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'white').text, 'you give up a rook for a bishop');
eq('equal trade is not a loss', materialChange('4k3/8/2b5/8/8/8/N7/4K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'white').net, 0);
eq('own promotion is named, not a pawn lost', materialChange('7k/1P6/8/8/8/8/8/K7 w - - 0 1', '1Q5k/8/8/8/8/8/8/K7 b - - 0 1', 'white'), { net: 8, text: 'you promote to a queen' });
// the case found in the browser test: rook taken, then the opponent's pawn promotes
eq('rook captured, opponent promotes: from the loser side', materialChange('4k3/4P3/8/8/8/8/8/2r1K3 b - - 0 1', '4R3/8/8/8/8/8/8/4K2k b - - 0 1', 'black').text, 'you lose a rook, and your opponent promotes to a rook');
eq('two pawns', materialChange('4k3/8/8/8/8/8/PP6/4K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'white').text, 'you lose two pawns');
// Evaluation, always the player's point of view, never mixed with material.
eq('bands', [band(900), band(150), band(0), band(-150), band(-900)], ['winning', 'better', 'roughly equal', 'worse', 'losing']);
eq('winning to losing', consequence(720, -730), 'This turns a winning position into a losing one.');
eq('advantage mostly gone', consequence(1500, 650), 'This gives up most of your advantage.');
eq('small drop says nothing', consequence(40, 0), '');
eq('eval note is labelled', evalNote(720, -730), 'Engine evaluation for you: +7.2 before, −7.3 after.');
eq('mate in eval note', evalNote(9997, 0), 'Engine evaluation for you: forced mate in 3 before, 0.0 after.');
// Review: the three kinds of error stay distinct.
eq('recognition beats the rest', reviewCop(false, false, 2, true).error, 'recognition');
eq('first move error', reviewCop(true, false, 0, false).error, 'first-move');
eq('continuation corrected', reviewCop(true, true, 1, false), { callOk: true, firstOk: true, continuation: 'corrected', error: 'continuation' });
eq('continuation shown', reviewCop(true, true, 2, true).continuation, 'shown');
eq('quiet, no follow-through', reviewCop(true, true, null, false), { callOk: true, firstOk: true, continuation: 'none', error: 'none' });
// Calculate or Play teaching: the score shape and what the forcing moves do.
const quietMoves: [string, string, number, number][] = [['c8b8', 'Rb8', 8, 0], ['g7e5', 'Be5', 8, 0], ['b2c3', 'Bxc3', 5, 0.4], ['h7h5', 'h5', 1, 0.6], ['d1d8', 'Rxd8+', -400, 45]];
const critMoves: [string, string, number, number][] = [['g2g7', 'Rxg7+', 9998, 0], ['f6d4', 'Bxd4', -155, 63.5], ['f6g5', 'Bg5', -566, 88.5]];
eq('flat top', scoreShape(quietMoves).text, 'A flat top: 4 of your 5 moves are within 6 points of the best. No single move matters much.');
eq('standout', scoreShape(critMoves).text, 'One move stands out. Every other move gives up at least 64 points of winning chances.');
eq('quiet: captures are only trades', forcingReport(quietMoves, 'play'), "You had 2 checks or captures, but they gain nothing a quiet move doesn't: Bxc3 scores about the same as Rb8 and Be5. A capture that is only a trade doesn't make a position critical.");
eq('quiet: forcing moves all bad', forcingReport([['a', 'Kf1', 0, 0], ['b', 'Ke1', 0, 1], ['c', 'Rxa7', -300, 40]], 'play'), "You had 1 check or capture, and none of them helps: the best of them, Rxa7, gives up 40 points. Forcing moves that don't win anything are not a reason to calculate.");
eq('critical: one forcing move works', forcingReport(critMoves, 'calculate', 'attack'), 'Of your 2 checks or captures, only Rxg7+ works; the next best of them, Bxd4, gives up 64 points. That is the signal to calculate: one forcing move that does something the others don\'t.');
eq('critical: quiet winning move', forcingReport([['a', 'Qg4', 300, 0], ['b', 'Bxf7+', -50, 40], ['c', 'h3', 0, 30]], 'calculate', 'attack'), 'The winning move is a quiet one, Qg4. Your only check or capture, Bxf7+, gives up 40 points.');
eq('defend: quiet save', forcingReport([['a', 'Rf1', 0, 0], ['b', 'Qxb7', -500, 60]], 'calculate', 'defend'), "Only one move holds, and it is a quiet one: Rf1. Everything else lets your opponent's threat through.");
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
