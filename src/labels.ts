// The three Calculate or Play labels. "Points" are winning chances on a 0 to 100
// scale; a move's loss is how many points it gives up against the best move.
//   calm:     no emergency, improve your position
//   critical: one move matters, stop and work it out
//   sharp:    danger is here, but you have choices
// The numbers are starting values, kept together so they can be retuned (and, later,
// tightened for stronger players) without touching the rules.
export type Label3 = 'calm' | 'sharp' | 'critical';
export type MoveScore = [string, string, number, number]; // [uci, san, cp, loss]

export const LABEL_RULES = {
  close: 6,            // a move within this many points of the best is "about as good"
  calmMinClose: 10,    // calm: at least this many moves are about as good as the best
  bigLoss: 20,         // a move losing more than this is a real mistake
  calmMaxBigShare: 1 / 3, // calm: at most this share of moves are real mistakes
  calmMaxPass: 12,     // calm: passing would cost at most this many points
  criticalGap: 20,     // critical: the second-best move is at least this much worse
};

/** pass: points lost if the side to move could skip its turn; null when in check. */
export function classify(moves: MoveScore[], pass: number | null, rules = LABEL_RULES): Label3 {
  if (moves.length >= 2 && moves[1][3] >= rules.criticalGap) return 'critical';
  if (moves.length < 2) return 'critical';
  const close = moves.filter(m => m[3] <= rules.close).length;
  const big = moves.filter(m => m[3] > rules.bigLoss).length;
  const calm = pass !== null && close >= rules.calmMinClose && big <= moves.length * rules.calmMaxBigShare && pass <= rules.calmMaxPass;
  return calm ? 'calm' : 'sharp';
}

/** Labels at two search depths; a position is used only when they agree. */
export function stableLabel(a: { moves: MoveScore[]; pass: number | null }, b: { moves: MoveScore[]; pass: number | null }) {
  const la = classify(a.moves, a.pass), lb = classify(b.moves, b.pass);
  return { label: lb, stable: la === lb, shallow: la };
}
