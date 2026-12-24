// Plain-language pieces for Calculate or Play feedback. Kept free of the DOM and
// the engine so they can be tested on their own (scripts/test-explain.ts).
// Two things are never mixed: MATERIAL (pieces actually won or lost on the board
// in a concrete line) and EVALUATION (the engine's judgment of the position).
import { posFromFen, type Line } from './chesslogic';
import type { Color, Role } from './board';
import { winPct } from './engine';

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const ORDER: Role[] = ['queen', 'rook', 'bishop', 'knight', 'pawn'];
const NUM = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

function counts(fen: string, color: Color) {
  const c: Record<Role, number> = { king: 0, queen: 0, rook: 0, bishop: 0, knight: 0, pawn: 0 };
  for (const [, p] of posFromFen(fen).pieces()) if (p.color === color) c[p.role]++;
  return c;
}
// "a queen", "two pawns", "a rook and a pawn"
function piecesText(m: Partial<Record<Role, number>>) {
  const parts = ORDER.filter(r => (m[r] ?? 0) > 0).map(r => {
    const n = m[r]!;
    return n === 1 ? (r === 'pawn' ? 'a pawn' : `a ${r}`) : `${NUM[n] ?? n} ${r}s`;
  });
  return parts.length <= 1 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}
const worth = (m: Partial<Record<Role, number>>) => ORDER.reduce((s, r) => s + (m[r] ?? 0) * VALUE[r], 0);

// What `me` concretely won or lost between two positions of the same line, in chess
// words. Captures are matched role for role (a knight for a knight is a trade), and
// promotions are named separately ("your opponent promotes to a queen") instead of
// being counted as a pawn lost. `net` is the true change in material value.
export function materialChange(fromFen: string, toFen: string, me: Color): { net: number; text: string } {
  const them: Color = me === 'white' ? 'black' : 'white';
  const side = (c: Color) => {
    const a = counts(fromFen, c), b = counts(toFen, c);
    const dec: Partial<Record<Role, number>> = {}, inc: Partial<Record<Role, number>> = {};
    for (const r of ORDER) { if (a[r] > b[r]) dec[r] = a[r] - b[r]; else if (b[r] > a[r]) inc[r] = b[r] - a[r]; }
    const promoted = ORDER.reduce((n, r) => n + (inc[r] ?? 0), 0);
    if (promoted && dec.pawn) dec.pawn = Math.max(0, dec.pawn - promoted);
    return { dec, inc, value: worth(b as Partial<Record<Role, number>>) - worth(a as Partial<Record<Role, number>>) };
  };
  const m = side(me), t = side(them);
  for (const r of ORDER) { const k = Math.min(m.dec[r] ?? 0, t.dec[r] ?? 0); if (k) { m.dec[r]! -= k; t.dec[r]! -= k; } }
  const net = m.value - t.value;
  const L = piecesText(m.dec), W = piecesText(t.dec);
  let text = '';
  if (L && !W) text = `you lose ${L}`;
  else if (W && !L) text = `you win ${W}`;
  else if (L && W) text = worth(m.dec) === worth(t.dec) ? `you trade ${L} for ${W}` : worth(m.dec) > worth(t.dec) ? `you give up ${L} for ${W}` : `you win ${W} for ${L}`;
  const promo = (inc: Partial<Record<Role, number>>) => ORDER.filter(r => r !== 'pawn' && inc[r]).map(r => `a ${r}`).join(' and ');
  const pm = promo(m.inc), pt = promo(t.inc);
  const extra = [pm && `you promote to ${pm}`, pt && `your opponent promotes to ${pt}`].filter(Boolean).join(' and ');
  if (extra) text = text ? `${text}, and ${extra}` : extra;
  return { net, text };
}

// Engine evaluation (centipawns, the player's point of view) as a band of words.
export function band(cp: number): string {
  const w = winPct(cp);
  return w >= 80 ? 'winning' : w >= 62 ? 'better' : w > 38 ? 'roughly equal' : w > 20 ? 'worse' : 'losing';
}
const article = (b: string) => `a ${b}`;
// How the engine's view of the position changed for the player, in words.
export function consequence(beforeCp: number, afterCp: number): string {
  const b1 = band(beforeCp), b2 = band(afterCp);
  if (b1 !== b2) return `This turns ${article(b1)} position into ${article(b2)} one.`;
  if (beforeCp - afterCp >= 150 && beforeCp > 100) return 'This gives up most of your advantage.';
  if (beforeCp - afterCp >= 150) return 'This makes your position clearly worse.';
  return '';
}
// The engine's numbers, always labelled as evaluation and from the player's side.
export const evalText = (cp: number) => Math.abs(cp) >= 9000
  ? (cp > 0 ? `forced mate in ${10000 - cp}` : `mated in ${10000 + cp}`)
  : Math.abs(cp) < 5 ? '0.0' : `${cp >= 0 ? '+' : '−'}${(Math.abs(cp) / 100).toFixed(1)}`;
export const evalNote = (beforeCp: number, afterCp: number) =>
  `Engine evaluation for you: ${evalText(beforeCp)} before, ${evalText(afterCp)} after.`;

// A line from SAN moves played from a position (null if any move is illegal there).
export function lineFromSans(fen: string, sans: string[]): Line | null {
  const pos = posFromFen(fen);
  const L: Line = { san: [], uci: [], fens: [] };
  for (const s of sans) {
    const u = pos.clone().playSan(s); if (!u) return null;
    L.san.push(pos.play(u).san); L.uci.push(u); L.fens.push(pos.fen());
  }
  return L;
}

// The review of one Calculate or Play attempt: which of the three steps went wrong.
// recognition: the call (calculate or play); first-move; continuation.
export type CopReview = {
  callOk: boolean; firstOk: boolean;
  continuation: 'clean' | 'corrected' | 'shown' | 'none';
  error: 'none' | 'recognition' | 'first-move' | 'continuation';
};
export function reviewCop(callOk: boolean, firstOk: boolean, misses: number | null, shown: boolean): CopReview {
  const continuation = misses === null ? 'none' : misses === 0 ? 'clean' : shown ? 'shown' : 'corrected';
  const error = !callOk ? 'recognition' : !firstOk ? 'first-move' : continuation === 'corrected' || continuation === 'shown' ? 'continuation' : 'none';
  return { callOk, firstOk, continuation, error };
}
