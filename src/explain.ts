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
  error: 'none' | 'blunder' | 'recognition' | 'first-move' | 'continuation';
};
// misses is null when there was no continuation to score (none, or only forced moves).
// A blunder outranks a wrong call: it is what the player most needs to hear about.
export function reviewCop(callOk: boolean, firstOk: boolean, misses: number | null, shown: boolean, blunder = false): CopReview {
  const continuation = misses === null ? 'none' : misses === 0 ? 'clean' : shown ? 'shown' : 'corrected';
  const error = blunder ? 'blunder' : !callOk ? 'recognition' : !firstOk ? 'first-move' : continuation === 'corrected' || continuation === 'shown' ? 'continuation' : 'none';
  return { callOk, firstOk, continuation, error };
}

// ---------- Calculate or Play: teaching the difference ----------
// Every legal move is stored as [uci, san, engine cp, loss], where loss is how many
// points of winning chances (0 to 100 scale) the move gives up against the best one.
// What decides the label is the SHAPE of these scores: one standout move (critical)
// or several moves about equally good (quiet). These helpers turn that into words.
export type ScoredMove = [string, string, number, number];
export const CLOSE = 6; // within this many points of the best counts as "about as good"

const isForcing = (san: string) => /[x+#]/.test(san);
const list = (sans: string[]) => sans.length <= 1 ? (sans[0] ?? '') : `${sans.slice(0, -1).join(', ')} and ${sans[sans.length - 1]}`;
const pts = (loss: number) => `${Math.round(loss)} point${Math.round(loss) === 1 ? '' : 's'}`;

export function scoreShape(moves: ScoredMove[]): { close: number; gap: number; text: string } {
  const close = moves.filter(m => m[3] <= CLOSE).length;
  const gap = moves[1] ? moves[1][3] : 0;
  const n = moves.length;
  const text = n <= 1
    ? 'You had only one legal move.'
    : close === 1
      ? `One move stands out. Every other move gives up at least ${pts(gap)} of winning chances.`
      : close >= 3
        ? `A flat top: ${close} of your ${n} moves are within ${CLOSE} points of the best. No single move matters much.`
        : `Two moves are about equally good; the rest drop off.`;
  return { close, gap, text };
}

// What the checks and captures in this position actually do. This replaces counting
// them: nearly every position has some, so the count alone tells you nothing.
export function forcingReport(moves: ScoredMove[], label: 'calculate' | 'play' | 'sharp', kind?: string): string {
  if (label === 'sharp') return sharpReport(moves);
  const forcing = moves.filter(m => isForcing(m[1]));
  const n = forcing.length;
  const what = (k: number) => `${k} check${k === 1 ? '' : 's'} or capture${k === 1 ? '' : 's'}`;
  const best = moves[0];
  if (label === 'play') {
    if (!n) return 'You had no checks or captures, and nothing needed one.';
    const fine = forcing.filter(m => m[3] <= CLOSE);
    const quiet = moves.filter(m => m[3] <= CLOSE && !isForcing(m[1])).slice(0, 2).map(m => m[1]);
    if (!fine.length) {
      return `You had ${what(n)}, and none of them helps: the best of them, ${forcing[0][1]}, gives up ${pts(forcing[0][3])}. Forcing moves that don't win anything are not a reason to calculate.`;
    }
    return `You had ${what(n)}, but they gain nothing a quiet move doesn't: ${list(fine.slice(0, 3).map(m => m[1]))} score${fine.length === 1 ? 's' : ''} about the same as ${quiet.length ? list(quiet) : 'the quiet moves'}. A capture that is only a trade doesn't make a position critical.`;
  }
  if (kind === 'defend') {
    return isForcing(best[1])
      ? `Only one move holds, and it is forcing: ${best[1]}. Everything else lets your opponent's threat through.`
      : `Only one move holds, and it is a quiet one: ${best[1]}. Everything else lets your opponent's threat through.`;
  }
  if (isForcing(best[1])) {
    const others = forcing.filter(m => m[0] !== best[0]);
    return others.length
      ? `Of your ${what(n)}, only ${best[1]} works; the next best of them, ${others[0][1]}, gives up ${pts(others[0][3])}. That is the signal to calculate: one forcing move that does something the others don't.`
      : `${best[1]} is your only check or capture, and it is the move that makes the difference.`;
  }
  if (!n) return `The winning move is a quiet one, ${best[1]}.`;
  return n === 1
    ? `The winning move is a quiet one, ${best[1]}. Your only check or capture, ${forcing[0][1]}, gives up ${pts(forcing[0][3])}.`
    : `The winning move is a quiet one, ${best[1]}, and none of your ${what(n)} comes close (the best of them, ${forcing[0][1]}, gives up ${pts(forcing[0][3])}).`;
}

// The test a player can actually run at the board.
export const COP_TEST = [
  'Is something under attack or threatened, for either side: a piece that can be won, or a mate?',
  'Do any of your checks or captures win something after your opponent\'s best reply, rather than just trade?',
  'If only one move deals with it, the position is critical: calculate until you find that move.',
  'If there is danger but several moves deal with it, the position is sharp: still calculate, to sort the safe moves from the losing ones.',
  'If nothing is threatened and your forcing moves are only trades, the position is calm: play a sound move.',
];

// ---------- Phase 1 feedback (teaching spec, section 3) ----------
// A move losing at least this many points is a serious mistake (a blunder): it is
// addressed before anything else about the attempt.
export const BLUNDER = 20;

export type Part = { text: string; ok: boolean | null };
// B1: the call and the move are judged separately, each with its own colour.
// callOk null: a half-right call (sharp and critical swapped); wrongCall is its text then.
export function headline(callOk: boolean | null, moveOk: boolean, mySan: string, bestSan: string,
  wrongCall = 'Not this time: this position needed calculation.'): Part[] {
  const call: Part = callOk ? { text: 'Right call.', ok: true } : { text: wrongCall, ok: callOk === null ? null : false };
  if (moveOk) return [call, { text: callOk ? `${mySan} is right.` : `But ${mySan} is right.`, ok: true }];
  return [call, { text: callOk ? `But ${mySan} isn't the move.` : `${mySan} isn't the move either.`, ok: false }, { text: `The move was ${bestSan}.`, ok: null }];
}

// B4: the only legal move, or null when there is a choice.
export function onlyMove(fen: string): string | null {
  const ms = posFromFen(fen).c.moves({ verbose: true });
  return ms.length === 1 ? ms[0].from + ms[0].to + (ms[0].promotion ?? '') : null;
}

// B3: the first thing to say about the player's move. A blunder comes first, described
// by what the engine's line actually does (material, or mate), never as "you thought
// too much". `line` is the opponent's reply and the engine continuation after it.
export function firstProblem(fen: string, mine: ScoredMove, best: ScoredMove, lineAfter: string[] | null): { kind: 'blunder' | 'none'; text: string } {
  if (mine[3] < BLUNDER) return { kind: 'none', text: '' };
  const me = posFromFen(fen).turn;
  const L = lineAfter && lineAfter.length ? lineFromSans(fen, [mine[1], ...lineAfter]) : null;
  if (L) {
    const end = posFromFen(L.fens[L.fens.length - 1]);
    const shown = L.san.slice(1).join(' ');
    if (end.isCheckmate() && end.turn === me) return { kind: 'blunder', text: `Your ${mine[1]} is a serious mistake: it allows checkmate (${shown}).` };
    const mat = materialChange(fen, L.fens[L.fens.length - 1], me);
    if (mat.net < 0) return { kind: 'blunder', text: `Your ${mine[1]} is a serious mistake. After ${L.san[1]}, ${mat.text} (engine line: ${shown}).` };
  }
  const cons = consequence(best[2], mine[2]);
  return { kind: 'blunder', text: `Your ${mine[1]} is a serious mistake.${cons ? ' ' + cons : ''}` };
}

// B5 and B6: why a move fails, from the engine's reply and line. The evaluations shown
// are always the stored ones (one number per move everywhere). A move the player never
// played is worded as a "what if".
export function whySentence(o: { mySan: string; replySan: string; replyIs: string; line: string; material: string;
  beforeCp: number | null; afterCp: number; hypothetical?: boolean; oppMate?: boolean; lineComplete?: boolean; beforeMate?: number | null }): string {
  const lead = o.hypothetical ? `If you had played ${o.mySan}, your opponent has ${o.replySan}` : `After ${o.mySan}, you overlooked ${o.replySan}`;
  const evalTxt = o.beforeCp !== null ? ` ${evalNote(o.beforeCp, o.afterCp)}` : '';
  if (/#/.test(o.replySan)) return `${lead}, which is checkmate.`;
  if (o.oppMate) return `${lead}${o.replyIs}. Stockfish finds a forced checkmate for your opponent: ${o.line}${o.lineComplete ? '' : '…'}`;
  if (o.beforeMate) return `You had a forced mating sequence (Stockfish: mate in ${o.beforeMate}), and ${o.mySan} misses it. ${o.beforeCp !== null ? consequence(o.beforeCp, o.afterCp) : ''}${evalTxt}`.trim();
  const matTxt = o.material ? ` In the engine's line (${o.line}) ${o.material}.` : '';
  const cons = o.beforeCp !== null ? consequence(o.beforeCp, o.afterCp) : '';
  if (!matTxt && !cons) return '';
  return `${lead}${o.replyIs}.${matTxt}${cons ? ' ' + cons : ''}${evalTxt}`;
}

// B7: what a played-through sequence achieved, as a sentence. A defence is judged by
// whether it holds, not by the material count wherever the line happened to stop.
export function sequenceResult(kind: string | undefined, startFen: string, endFen: string, me: Color, bestCp: number, secondCp: number): string {
  const end = posFromFen(endFen);
  if (end.isCheckmate()) return end.turn === me ? 'You were mated.' : 'It ends in checkmate.';
  if (kind === 'defend') {
    const other = band(secondCp);
    return `You survive: the position stays ${band(bestCp)}, while every other first move ${other === 'losing' ? 'loses' : `leaves you ${other}`}.`;
  }
  const mat = materialChange(startFen, endFen, me);
  return mat.text ? `${mat.text[0].toUpperCase()}${mat.text.slice(1)}.` : 'Material stays level.';
}

// ---------- Calm, Sharp, Critical (Peter, 2026-12-25) ----------
// The scale runs calm -> sharp -> critical. Sharp and critical both need calculation.
// Internal labels: 'play' (calm), 'sharp', 'calculate' (critical).
export type CopLabel = 'play' | 'sharp' | 'calculate';
export const LABEL_NAME: Record<CopLabel, string> = { play: 'calm', sharp: 'sharp', calculate: 'critical' };
/** The call: full credit for the exact label; half when sharp and critical are swapped
 *  (calculating was right either way); none when calm is confused with either. */
export function callVerdict(choice: CopLabel, label: CopLabel): { pts: number; ok: boolean | null; text: string } {
  if (choice === label) return { pts: 1, ok: true, text: 'Right call.' };
  const calc = (l: CopLabel) => l !== 'play';
  if (calc(choice) && calc(label)) {
    return { pts: 0.5, ok: null, text: label === 'calculate'
      ? 'Half right: it did need calculation, but it is critical. One move matters here, not several.'
      : 'Half right: it did need calculation, but it is sharp, not critical. Several moves hold; many others lose.' };
  }
  return { pts: 0, ok: false, text: label === 'play'
    ? 'Not this time: this position is calm. Nothing is threatened and many moves are fine.'
    : `Not this time: this position is ${LABEL_NAME[label]}, so it needed calculation.` };
}
/** Sharp positions: what the move scores say. */
export function sharpReport(moves: ScoredMove[]): string {
  const close = moves.filter(m => m[3] <= CLOSE).length;
  const big = moves.filter(m => m[3] > BLUNDER).length;
  return `${close} of your ${moves.length} moves keep the balance, but ${big} lose more than ${BLUNDER} points. That mix is what makes a position sharp: there are choices, and a careless move is punished.`;
}
