// Phase 1 checks from the teaching spec (section 8), run with `npm test`.
// Feedback wording, forced moves, training difficulty and Calculate or Play labels.
import copAll from '../src/cop.json';
import { callVerdict, headline, firstProblem, whySentence, sequenceResult, onlyMove, reviewCop } from '../src/explain';
import { classify, stableLabel, hangingPiece, forcedDraw } from '../src/labels';
import { trainingCandidates } from '../src/pools';
import { lineFromSans, evalText } from '../src/explain';
import cop from '../src/cop.json';
import ex from '../src/exercises.json';
import { existsSync, readFileSync } from 'node:fs';

let fails = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `  (${detail})` : ''}`); if (!ok) fails++; };
type C = { id: string; startFen: string; moves: [string, string, number, number][] };
const COP = cop as unknown as C[];
const byFen = (f: string) => COP.find(e => e.startFen.startsWith(f))!;
const P1 = byFen('4rr1k/1p6/3p1pQp/p2Pp1pP/P1Pq2P1/1P1P4/7K/1R3R2 b');
const P2 = byFen('r7/p4p2/2p2B2/7B/7P/5Kbk/1PP5/8 b');
const P3 = byFen('r2nk2r/ppp2p2/1N3qn1/1P2p3/4P3/2P2p2/P4PP1/R1BQR1K1 w');
const mv = (e: C, san: string) => e.moves.find(m => m[1] === san)!;

// B1: right call, wrong move. The call and the move are judged separately.
{
  const h = headline(true, false, 'Nd5', 'Qd7+');
  const text = h.map(p => p.text).join(' ');
  check('B1 P3 right call + Nd5: says Nd5 is not the move', /Nd5 isn't the move/.test(text), text);
  check('B1 the call part is marked right and the move part wrong', h[0].ok === true && h.some(p => p.ok === false && /Nd5/.test(p.text)));
}
// B3: a blunder is addressed first, never "you thought too much".
{
  // Stockfish 18's line after 1...Bxh4 (depth 18): the bishop is lost to an in-between check.
  const p = firstProblem(P2.startFen, mv(P2, 'Bxh4'), P2.moves[0], ['Bg4+', 'Kh2', 'Bxh4', 'f5']);
  check('B3 P2 Calculate then Bxh4: first message is about the lost bishop', p.kind === 'blunder' && /bishop/.test(p.text), p.text);
  check('B3 the message never says the student calculated too much', !/spent calculation|thought too much/.test(p.text));
  const rv = reviewCop(false, false, null, false, true);
  check('B3 review error is the blunder, not the call', rv.error === 'blunder');
}
// B4: forced moves are not scored.
{
  const L = lineFromSans(P1.startFen, ['e4', 'Qxh6+'])!;
  check('B4 P1 after 1...e4 2.Qxh6+: Kg8 is the only legal move', onlyMove(L.fens[1]) === 'h8g8');
  check('B4 a position with choices has no only move', onlyMove(P1.startFen) === null);
  check('B4 a continuation of only forced moves is not scored', reviewCop(true, true, null, false).continuation === 'none');
}
// B5 and B6: one evaluation per move; unplayed moves are hypothetical.
{
  const s = whySentence({ mySan: 'Qe3', replySan: 'Rxf6', replyIs: '', line: 'Rxf6 Qxf6', material: '', beforeCp: P1.moves[0][2], afterCp: mv(P1, 'Qe3')[2], hypothetical: true });
  check('B6 the next-best move is worded as "If you had played"', /^If you had played Qe3/.test(s) && !/you overlooked/.test(s), s);
  const evals = s.match(/[+−]\d+\.\d/g) ?? [];
  const stored = evalText(mv(P1, 'Qe3')[2]), before = evalText(P1.moves[0][2]);
  check('B5 the stored evaluation of Qe3 is the one shown', s.includes(`${stored} after`), `${stored}: ${s}`);
  check('B5 Qe3 shows exactly one "after" evaluation', evals.filter(x => x !== before).length === 1, evals.join(','));
}
// B7: the e4 line is described by what it achieves.
{
  const L = lineFromSans(P1.startFen, ['e4', 'Qxh6+', 'Kg8', 'Qg6+', 'Kh8'])!;
  const r = sequenceResult('defend', P1.startFen, L.fens[L.fens.length - 1], 'black', P1.moves[0][2], P1.moves[1][2]);
  check('B7 P1 e4 line: not summed up as losing a pawn', !/lose a pawn/.test(r), r);
  check('B7 P1 e4 line: says the student survives', /survive/i.test(r), r);
}
// B12: training starts near or below the student's level.
{
  type E = { id: string; rating: number };
  const branch = (ex as unknown as { branch: E[] }).branch;
  const c = trainingCandidates(branch, 1200, new Set());
  const easiest = [...branch].sort((a, b) => a.rating - b.rating).slice(0, 12).map(e => e.rating);
  check('B12 a 1200 player gets only the easiest Branches', c.every(e => e.rating <= easiest[easiest.length - 1]), `max ${Math.max(...c.map(e => e.rating))}`);
  const recall = (ex as unknown as { recall: E[] }).recall;
  check('B12 a 1200 player never gets Rebuild above 1350', trainingCandidates(recall, 1200, new Set()).every(e => e.rating <= 1350));
  check('B12 a 2000 player still gets variety', trainingCandidates(recall, 2000, new Set()).length >= 8);
}
// The three-way call (Peter, 2026-12-25): calm -> sharp -> critical; sharp and critical both calculate.
{
  check('call: exact label earns full credit', callVerdict('sharp', 'sharp').pts === 1 && callVerdict('play', 'play').pts === 1);
  check('call: sharp for critical earns half', callVerdict('sharp', 'calculate').pts === 0.5 && callVerdict('calculate', 'sharp').pts === 0.5);
  check('call: calm confused with sharp or critical earns nothing', callVerdict('play', 'sharp').pts === 0 && callVerdict('calculate', 'play').pts === 0);
  check('call: the half-right message says calculating was right', /did need calculation/.test(callVerdict('sharp', 'calculate').text));
}
// Danger signs (src/signs.ts): the checklist answers come from the board and stored analysis.
{
  const { signsOf } = await import('../src/signs');
  const by = (id: string) => (copAll as unknown as any[]).find(e => e.id === id);
  const p1 = signsOf(by('10jZz-before'));
  check('signs: P1 has their threat Rxf6 and the loose piece on h6', p1.signs.includes('their-threat') && p1.threat === 'Rxf6' && p1.mine === 'h6', JSON.stringify(p1));
  check('signs: a capture that loses is not a loose piece', signsOf(by('1098a-before')).theirs === null);
  const calm = (copAll as unknown as any[]).filter(e => e.label3 === 'calm' && e.stable);
  check('signs: every calm position shows nothing urgent', calm.every(e => signsOf(e).signs.join() === 'nothing-urgent'), String(calm.length));
}
// Teaching report 2026-12-25, Part 4 (feedback bugs), on the positions it reviewed.
{
  const { signsOf } = await import('../src/signs');
  const { whyLabel } = await import('../src/learn');
  const by = (id: string) => (copAll as unknown as any[]).find(e => e.id === id);
  const mix1 = by('2IfI5-puzzle'), mix2 = by('2J5Mk-puzzle'), test = by('10Aic-before'), tog = by('2IfuL-before');
  check('bug 2: a queen escaping (Qc5) is not a threat', !signsOf(mix1).signs.includes('their-threat'), JSON.stringify(signsOf(mix1).signs));
  check('bug 1: a check that wins a rook is a threat, not king danger', signsOf(tog).signs.includes('their-threat') && !signsOf(tog).signs.includes('king-danger'), JSON.stringify(signsOf(tog).signs));
  const w = whyLabel(mix2, signsOf(mix2), 'sharp');
  check('bug 3: Show me why explains critical against the call made', /Only Rd1\+ works/.test(w) && /critical, not sharp/.test(w), w);
  const ws = whyLabel(tog, signsOf(tog), 'play');
  check('bug 3: sharp names the threat in pieces', /Qxc8\+ would win a rook/.test(ws) && /sharp, not calm/.test(ws), ws);
  check('bug 6: the calm Test position names the tempting capture', test.tempting?.sans[0] === 'Rxd5' && test.tempting.net < 0);
}
// Labels: unit rules.
{
  const flat = Array.from({ length: 30 }, (_, i) => [`m${i}`, `m${i}`, 40 - i, i < 12 ? i / 3 : 10] as [string, string, number, number]);
  check('label: a flat position with a harmless pass is calm', classify(flat, 5) === 'calm');
  check('label: the same position with a big pass test is sharp', classify(flat, 40) === 'sharp');
  check('label: in check (no pass test) is never calm', classify(flat, null) !== 'calm');
  const gap = [['a', 'a', 0, 0], ['b', 'b', 0, 25], ['c', 'c', 0, 30]] as [string, string, number, number][];
  check('label: a second-best 25 points worse is critical', classify(gap, 3) === 'critical');
  check('label: a piece attacked by a cheaper piece is hanging', hangingPiece('4k3/8/8/8/2b5/8/8/R3K3 w - - 0 1') === null && hangingPiece('4k3/8/8/8/8/8/1b6/R3K3 w - - 0 1') === 'a1');
  check('label: an attacked, undefended piece is hanging', hangingPiece('4k3/8/8/8/8/8/r7/N3K3 w - - 0 1') === 'a1');
  check('label: a defended piece attacked by an equal piece is not hanging', hangingPiece('4k3/8/8/8/8/8/1n6/N2K4 w - - 0 1') === null);
  const draw = Array.from({ length: 30 }, (_, i) => [`m${i}`, `m${i}`, i < 4 ? 0 : -300, i < 4 ? 0 : 30] as [string, string, number, number]);
  check('label: several moves at exactly 0.00 read as a forced draw', forcedDraw(draw));
  check('label: exactly a third of moves losing is not calm', classify(Array.from({ length: 33 }, (_, i) => [`m${i}`, `m${i}`, 0, i < 11 ? 0 : i < 22 ? 30 : 3] as [string, string, number, number]), 5) !== 'calm');
}
// Labels on the spec fixtures (needs scripts/data/cop-analysis.json).
{
  const A = existsSync('scripts/data/cop-analysis.json') ? JSON.parse(readFileSync('scripts/data/cop-analysis.json', 'utf8')) : {};
  const lab = (id: string) => A[id] ? stableLabel(A[id].d[14], A[id].d[16], A[id].fen) : null;
  const have = ['C1', 'C2', 'C4', P2.id, '2LJJA-before', '11upq-before'].every(id => A[id]);
  check('label fixtures analysed', have);
  if (have) {
    for (const [n, id] of [['P2', P2.id], ['P5', '2LJJA-before'], ['P6', '11upq-before']]) check(`label: ${n} is never calm`, lab(id)!.label !== 'calm' && lab(id)!.shallow !== 'calm', JSON.stringify(lab(id)));
    for (const id of ['C1', 'C2', 'C4']) check(`label: ${id} is calm`, lab(id)!.label === 'calm', JSON.stringify(lab(id)));
    // Peter's review (2026-12-25): three positions labelled calm that are not.
    for (const [n, id] of [['#15 rook on h1 attacked, cannot be saved', '13Wd0-before'], ['#11 perpetual check, all 0.00', '2JvPc-before'], ['#16 exactly a third of moves lose', '2IOvi-before']]) {
      if (A[id]) check(`label: review ${n} is not calm`, lab(id)!.label !== 'calm', JSON.stringify(lab(id)));
    }
  }
}

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('all phase 1 checks passed');
