// Follow and Branches questions must need the board, not the notation (teaching spec
// 2.1 and section 8). Checks every bundled exercise. Run with `npm test`.
import data from '../src/exercises.json';
import { leaks } from '../src/questions';
import { posFromFen, type Line, type Q } from '../src/chesslogic';
import { Chess } from 'chess.js';

type F = { id: string; startFen: string; line: Line; cut?: number; questions: Q[] };
type B = { id: string; startFen: string; main: Line; side: Line; branchPly: number; questions: Q[] };
const db = data as unknown as { follow: F[]; branch: B[] };
let fails = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `  (${detail})` : ''}`); if (!ok) fails++; };

const visibleF = (e: F) => e.line.san.slice(0, e.cut ?? e.line.san.length).join(' ');
const visibleB = (e: B) => [...e.main.san, ...e.side.san].join(' ');
const all: [string, Q, string][] = [
  ...db.follow.flatMap(e => e.questions.map(q => [e.id, q, visibleF(e)] as [string, Q, string])),
  ...db.branch.flatMap(e => e.questions.map(q => [e.id, q, visibleB(e)] as [string, Q, string])),
];
const leaky = all.filter(([, q, v]) => leaks(q, v));
check('no Follow or Branches question can be answered from the visible moves', leaky.length === 0, `${leaky.length} of ${all.length}, e.g. ${leaky[0]?.[0]}: ${leaky[0]?.[1].prompt}`);
check('no check / checkmate / neither questions', all.every(([, q]) => !/checkmate or neither/.test(q.prompt)));
check('every exercise has exactly 3 questions', [...db.follow, ...db.branch].every(e => e.questions.length === 3));
const cut = db.follow.filter(e => e.cut !== undefined);
check('at least 30% of Follow lines stop before the mate', cut.length >= 0.3 * db.follow.length, `${cut.length} of ${db.follow.length}`);
check('a shown line that stops early never ends in mate', cut.every(e => !e.line.san[e.cut! - 1].endsWith('#')));
const yn = all.filter(([, q]) => q.kind === 'choice' && q.options.join() === 'Yes,No');
const yes = yn.filter(([, q]) => q.answer === 'Yes').length;
check('Yes and No answers are balanced (35% to 65% Yes)', yes >= 0.35 * yn.length && yes <= 0.65 * yn.length, `${yes} of ${yn.length}`);
// Answers are correct: recompute mate-in-one answers from the rules.
let badMate = 0;
for (const e of cut) {
  const q = e.questions.find(x => x.prompt.includes('checkmate in one'));
  if (!q || q.kind !== 'square') { badMate++; continue; }
  const c = new Chess(e.line.fens[e.cut! - 1]);
  const real = c.moves({ verbose: true }).filter(m => m.san.endsWith('#')).map(m => m.to);
  if (!real.length || !(q.answers ?? [q.answer]).every(s => real.includes(s as never)) || !real.includes(e.line.uci[e.cut!].slice(2, 4) as never)) badMate++;
}
check('every stopped line asks for the mate, and the answer squares are real mates', badMate === 0, `${badMate} wrong`);
// Square answers are on the board; "protects" answers hold a piece of that colour.
let badSq = 0;
for (const e of db.follow) for (const q of e.questions) if (q.kind === 'square' && /protects/.test(q.prompt)) {
  const p = posFromFen(e.line.fens[(e.cut ?? e.line.san.length) - 1]).get(q.answer as never);
  if (!p || !q.prompt.includes(p.color)) badSq++;
}
check('every "protects" answer is a piece of the right colour', badSq === 0, `${badSq} wrong`);

// Inference leaks the square rule can't see.
let mateKing = 0, lonePiece = 0;
const endOf = (L: Line, n: number) => L.fens[n - 1];
const items: [string, Line, number, Q[], string][] = [
  ...db.follow.map(e => [e.startFen, e.line, e.cut ?? e.line.san.length, e.questions, 'At the end, '] as [string, Line, number, Q[], string]),
  ...db.branch.flatMap(e => [[e.startFen, e.main, e.main.san.length, e.questions.filter(q => q.prompt.includes('main line')), 'main'], [e.startFen, e.side, e.side.san.length, e.questions.filter(q => q.prompt.includes('side line')), 'side']] as [string, Line, number, Q[], string][]),
];
for (const [start, L, n, qs] of items) {
  const end = new Chess(endOf(L, n));
  for (const q of qs) {
    const km = q.prompt.match(/how many squares can the (white|black) king/);
    if (km && end.isCheckmate() && (end.turn() === 'w' ? 'white' : 'black') === km[1]) mateKing++;
    const st = q.prompt.match(/is the (white|black) (\w+) still on/);
    if (st) {
      const col = st[1][0], role = { knight: 'n', bishop: 'b', rook: 'r', queen: 'q' }[st[2]]!;
      const count = new Chess(start).board().flat().filter(p => p && p.color === col && p.type === role).length;
      if (count < 2) lonePiece++;
    }
  }
}
check('never asks how many moves a checkmated king has (the # says 0)', mateKing === 0, `${mateKing}`);
check('"still on" questions only for a piece the side has two or more of', lonePiece === 0, `${lonePiece}`);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('all question checks passed');
