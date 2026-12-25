// Danger signs for Calculate or Play: the four checklist questions, answered for one
// position from the rules library (chess.js) and the stored engine analysis only.
//   king-danger:      a king is in danger (in check now, a check or mate threatened if you
//                     passed, or a forced mate for you)
//   loose-piece:      a piece that can be won: attacked by a cheaper piece, or attacked and
//                     not defended (either side's)
//   their-threat:     if you could skip your move, your opponent would gain a lot (pass test)
//   my-forcing-move:  your best move is a check or capture that does something no quiet
//                     move does
//   nothing-urgent:   none of the above
import { Chess, type Square } from 'chess.js';
import { hangingPiece, LABEL_RULES, type MoveScore } from './labels';

export type Sign = 'king-danger' | 'loose-piece' | 'their-threat' | 'my-forcing-move' | 'nothing-urgent';
export const SIGN_TEXT: Record<Sign, string> = {
  'king-danger': 'A king is in danger',
  'loose-piece': 'A piece is loose',
  'their-threat': 'They have a threat',
  'my-forcing-move': 'I have a strong forcing move',
  'nothing-urgent': 'Nothing urgent',
};
export type SignInput = { startFen: string; moves: MoveScore[]; pass?: number | null; threat?: string | null };
export type SignDetail = { signs: Sign[]; mine: string | null; theirs: string | null; threat: string | null; threatUci: string | null; forcing: string | null };

const forcing = (san: string) => /[x+#]/.test(san);
const flip = (fen: string) => { const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return f.join(' '); };

export function signsOf(e: SignInput): SignDetail {
  const c = new Chess(e.startFen, { skipValidation: true });
  const out: Sign[] = [];
  const best = e.moves[0];
  const threatGood = e.pass !== undefined && e.pass !== null && e.pass > LABEL_RULES.calmMaxPass;
  // The threat as a move: the opponent's best move if you passed.
  let threatUci: string | null = null;
  if (e.threat && !c.isCheck()) {
    try { const m = new Chess(flip(e.startFen), { skipValidation: true }).move(e.threat); threatUci = m.from + m.to; } catch { threatUci = null; }
  }
  if (c.isCheck() || (threatGood && e.threat && /[+#]/.test(e.threat)) || (best && best[2] >= 9000)) out.push('king-danger');
  // A loose piece only counts when it can really be won: yours when their threat is real,
  // theirs when taking it keeps the balance (a capture that loses is bait, not a target).
  const mine = threatGood ? hangingPiece(e.startFen) : null;
  let theirs: string | null = null;
  if (!c.isCheck()) {
    const sq = hangingPiece(flip(e.startFen));
    if (sq && e.moves.some(m => m[0].slice(2, 4) === sq && m[3] <= LABEL_RULES.close)) theirs = sq;
  }
  if (mine || theirs) out.push('loose-piece');
  if (threatGood) out.push('their-threat');
  const bestQuiet = e.moves.find(m => !forcing(m[1]));
  const strongForcing = !!best && forcing(best[1]) && (!bestQuiet || bestQuiet[3] > LABEL_RULES.close);
  if (strongForcing) out.push('my-forcing-move');
  if (!out.length) out.push('nothing-urgent');
  return { signs: out, mine, theirs, threat: threatGood ? (e.threat ?? null) : null, threatUci: threatGood ? threatUci : null, forcing: strongForcing ? best[1] : null };
}

/** The piece on a square, in words: "your knight on f3", "their queen on d8". */
export function pieceAt(fen: string, sq: string): string {
  const c = new Chess(fen, { skipValidation: true });
  const p = c.get(sq as Square);
  if (!p) return sq;
  const names: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  return `${p.color === c.turn() ? 'your' : 'their'} ${names[p.type]} on ${sq}`;
}
