// Danger signs for Calculate or Play: the four checklist questions, answered for one
// position from the rules library (chess.js) and the stored engine analysis only.
//   king-danger:      checkmate is in the air: you have a forced mate, or they would mate
//                     you if you passed. A check on its own is not danger (teaching report
//                     2026-12-25, bug 1: a fork that starts with a check is about the rook).
//   loose-piece:      a piece that can really be won (either side's)
//   their-threat:     if you passed, their line gives mate or wins material. An evaluation
//                     swing alone is not a threat (report bug 2: a queen escaping is not one).
//   my-forcing-move:  your best move is a check or capture that does something no quiet
//                     move does
//   nothing-urgent:   none of the above
// The pass line and the tempting forcing move come from scripts/analyse-cop-lines.py.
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
/** A line with what changes hands. For passLine, mine/theirs are from the opponent's side
 *  (mine = what the opponent gives up); for tempting, from the side to move. */
export type LineInfo = { sans: string[]; uci: string[]; mine: string[]; theirs: string[]; net: number; mate: boolean; scoreMate?: boolean };
export type SignInput = { startFen: string; moves: MoveScore[]; pass?: number | null; threat?: string | null;
  passLine?: LineInfo | null; tempting?: LineInfo | null; forcingCount?: number };
export type SignDetail = { signs: Sign[]; mine: string | null; theirs: string | null; threat: string | null; threatUci: string | null;
  threatWins: string[]; threatGives: string[]; threatMate: boolean; forcing: string | null; myMate: boolean };

const forcing = (san: string) => /[x+#]/.test(san);
const flip = (fen: string) => { const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return f.join(' '); };

export function signsOf(e: SignInput): SignDetail {
  const c = new Chess(e.startFen, { skipValidation: true });
  const out: Sign[] = [];
  const best = e.moves[0];
  const pl = !c.isCheck() ? e.passLine ?? null : null;
  const threatMate = !!pl && (pl.mate || !!pl.scoreMate);
  // Without a stored pass line (older data), fall back to the pass score.
  const threatGood = pl ? threatMate || pl.net >= 1
    : e.pass !== undefined && e.pass !== null && e.pass > LABEL_RULES.calmMaxPass;
  const threat = threatGood ? (pl?.sans[0] ?? e.threat ?? null) : null;
  let threatUci: string | null = null;
  if (threat) {
    if (pl) threatUci = pl.uci[0];
    else try { const m = new Chess(flip(e.startFen), { skipValidation: true }).move(threat); threatUci = m.from + m.to; } catch { threatUci = null; }
  }
  const myMate = !!best && best[2] >= 9000;
  if (myMate || threatMate) out.push('king-danger');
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
  return { signs: out, mine, theirs, threat, threatUci,
    threatWins: pl && threatGood ? pl.theirs : [], threatGives: pl && threatGood ? pl.mine : [], threatMate,
    forcing: strongForcing ? best[1] : null, myMate };
}

/** The piece on a square, in words: "your knight on f3", "their queen on d8". */
export function pieceAt(fen: string, sq: string): string {
  const c = new Chess(fen, { skipValidation: true });
  const p = c.get(sq as Square);
  if (!p) return sq;
  const names: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  return `${p.color === c.turn() ? 'your' : 'their'} ${names[p.type]} on ${sq}`;
}
const an = (p: string) => `a ${p}`;
export const listOf = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
/** "win a rook for a knight", "give checkmate", "win a pawn". */
export function winsText(wins: string[], gives: string[], mate: boolean): string {
  if (mate) return 'give checkmate';
  if (!wins.length) return 'win material';
  return `win ${listOf(wins.map(an))}${gives.length ? ` for ${listOf(gives.map(an))}` : ''}`;
}
