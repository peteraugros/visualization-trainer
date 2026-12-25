// The three Calculate or Play labels. "Points" are winning chances on a 0 to 100
// scale; a move's loss is how many points it gives up against the best move.
//   calm:     no emergency, improve your position
//   critical: one move matters, stop and work it out
//   sharp:    danger is here, but you have choices
// The numbers are starting values, kept together so they can be retuned (and, later,
// tightened for stronger players) without touching the rules.
import { Chess, type Square } from 'chess.js';

export type Label3 = 'calm' | 'sharp' | 'critical';
export type MoveScore = [string, string, number, number]; // [uci, san, cp, loss]

export const LABEL_RULES = {
  close: 6,            // a move within this many points of the best is "about as good"
  calmMinClose: 10,    // calm: at least this many moves are about as good as the best
  bigLoss: 20,         // a move losing more than this is a real mistake
  calmMaxBigShare: 1 / 3, // calm: FEWER than this share of moves are real mistakes
  calmMaxPass: 12,     // calm: passing would cost at most this many points
  criticalGap: 20,     // critical: the second-best move is at least this much worse
};

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
/** A piece of the side to move that is attacked and can be won: attacked by a cheaper
 *  piece, or attacked and not defended. The pass test can't see such a threat when every
 *  move loses the piece anyway (review 2026-12-25, position 15). */
export function hangingPiece(fen: string): string | null {
  const c = new Chess(fen, { skipValidation: true });
  const me = c.turn(), them = me === 'w' ? 'b' : 'w';
  for (const p of c.board().flat()) {
    if (!p || p.color !== me || p.type === 'k') continue;
    const att = c.attackers(p.square as Square, them);
    if (!att.length) continue;
    const cheapest = Math.min(...att.map(s => { const q = c.get(s as Square)!; return q.type === 'k' ? 100 : VALUE[q.type]; }));
    const defended = c.attackers(p.square as Square, me).length > 0;
    if (cheapest < VALUE[p.type] || !defended) return p.square;
  }
  return null;
}
/** Every good move scores exactly 0.00: the signature of a forced draw (perpetual check
 *  or repetition), which looks flat but is not calm (review 2026-12-25, position 11). */
export function forcedDraw(moves: MoveScore[], rules = LABEL_RULES): boolean {
  const good = moves.filter(m => m[3] <= rules.close);
  return moves[0]?.[2] === 0 && good.filter(m => m[2] === 0).length >= 3;
}

/** pass: points lost if the side to move could skip its turn; null when in check.
 *  fen, when given, adds the hanging-piece check. */
export function classify(moves: MoveScore[], pass: number | null, fen?: string, rules = LABEL_RULES): Label3 {
  if (moves.length < 2 || moves[1][3] >= rules.criticalGap) return 'critical';
  const close = moves.filter(m => m[3] <= rules.close).length;
  const big = moves.filter(m => m[3] > rules.bigLoss).length;
  const calm = pass !== null && close >= rules.calmMinClose && big < moves.length * rules.calmMaxBigShare && pass <= rules.calmMaxPass
    && !forcedDraw(moves, rules) && !(fen && hangingPiece(fen));
  return calm ? 'calm' : 'sharp';
}

/** Labels at two search depths; a position is used only when they agree. */
export function stableLabel(a: { moves: MoveScore[]; pass: number | null }, b: { moves: MoveScore[]; pass: number | null }, fen?: string) {
  const la = classify(a.moves, a.pass, fen), lb = classify(b.moves, b.pass, fen);
  return { label: lb, stable: la === lb, shallow: la };
}
