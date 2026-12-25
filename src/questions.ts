// Questions for Follow and Branches that can only be answered by seeing the position,
// never by reading the moves (teaching spec, section 2.1). Every answer is worked out
// with the rules library. Rules:
//   - no check / checkmate / neither questions: the notation prints + and #;
//   - no square named in a question or accepted as an answer may appear anywhere in
//     the moves the student was shown (`leaks` enforces this; the build rejects leaks);
//   - some Follow lines stop one move before mate, so the student finds the mate.
import { Chess, type Square } from 'chess.js';
import type { Line, Q } from './chesslogic';

const ROLE: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COLOR = (c: string) => (c === 'w' ? 'white' : 'black');
const SQ = /[a-h][1-8]/g;

/** Squares written anywhere in a text. */
export const squaresIn = (text: string) => new Set(text.match(SQ) ?? []);

/** True if the question gives itself away to someone who can read the moves. */
export function leaks(q: Q, visible: string): boolean {
  if (/check, checkmate or neither/i.test(q.prompt)) return true;
  const shown = squaresIn(visible);
  const named = [...squaresIn(q.prompt), ...(q.kind === 'square' ? (q.answers ?? [q.answer]) : [])];
  return named.some(s => shown.has(s));
}

// Small deterministic random numbers from a string, so rebuilding gives the same questions.
export function seeded(key: string) {
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => ((h = (Math.imul(h, 1103515245) + 12345) >>> 0) / 4294967296);
}

function flipTurn(fen: string) {
  const f = fen.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  return f.join(' ');
}
function kingMoves(fen: string, color: 'w' | 'b'): number {
  const c = new Chess(fen, { skipValidation: true });
  const g = c.turn() === color ? c : new Chess(flipTurn(fen), { skipValidation: true });
  if (g.turn() !== color) return -1;
  // The side that just moved can't be in check, so the flipped position is legal for it.
  return g.moves({ verbose: true }).filter(m => m.piece === 'k').length;
}

type Cand = { q: Q; type: string; yes?: boolean };

/** Which pieces moved in shown moves, as colour + piece letter ('wq', 'bn', 'wp'). */
export function moversOf(startFen: string, sans: string[]): string[] {
  const c = new Chess(startFen, { skipValidation: true });
  const out: string[] = [];
  for (const san of sans) { const m = c.move(san); out.push(m.color + m.piece); }
  return out;
}

/** Candidate questions about the position `fen` reached at the end of a shown line. */
function candidates(startFen: string, fen: string, where: string, movers: string[]): Cand[] {
  const c = new Chess(fen, { skipValidation: true });
  const start = new Chess(startFen, { skipValidation: true });
  const out: Cand[] = [];
  const pieces = c.board().flat().filter((p): p is NonNullable<typeof p> => !!p);
  for (const p of pieces) {
    if (p.type === 'k') continue;
    const them = p.color === 'w' ? 'b' : 'w';
    const attacked = c.isAttacked(p.square, them);
    out.push({ type: 'attacked', yes: attacked, q: { kind: 'choice', prompt: `${where}is the ${COLOR(p.color)} ${ROLE[p.type]} on ${p.square} under attack?`, options: ['Yes', 'No'], answer: attacked ? 'Yes' : 'No' } });
    const def = c.attackers(p.square, p.color as 'w' | 'b');
    if (def.length === 1 && p.type !== 'p') {
      const d = c.get(def[0] as Square)!;
      out.push({ type: 'protects', q: { kind: 'square', prompt: `${where}click the ${COLOR(p.color)} piece that protects the ${ROLE[p.type]} on ${p.square}.`, answer: def[0], answers: [def[0]] } });
      void d;
    }
  }
  // Pieces from the starting position: still there, or not? Only asked when the side has
  // two or more of that piece and one of them moved, so the notation can't settle it
  // (with a single queen, "Qa5" alone would tell you the queen left).
  const movedLetters = new Set(movers);
  for (const p of start.board().flat()) {
    if (!p || p.type === 'k' || p.type === 'p') continue;
    const same = start.board().flat().filter(x => x && x.type === p.type && x.color === p.color).length;
    if (same < 2 || !movedLetters.has(p.color + p.type)) continue;
    const now = c.get(p.square);
    const still = !!now && now.type === p.type && now.color === p.color;
    out.push({ type: 'still', yes: still, q: { kind: 'choice', prompt: `${where}is the ${COLOR(p.color)} ${ROLE[p.type]} still on ${p.square}?`, options: ['Yes', 'No'], answer: still ? 'Yes' : 'No' } });
  }
  // King moves. Never for a checkmated king: the # in the notation already says 0.
  for (const col of ['w', 'b'] as const) {
    if (c.isCheckmate() && c.turn() === col) continue;
    const n = kingMoves(fen, col);
    if (n < 0) continue;
    const opts = ['0', '1', '2', '3', '4 or more'];
    out.push({ type: 'kingmoves', q: { kind: 'choice', prompt: `${where}how many squares can the ${COLOR(col)} king move to?`, options: opts, answer: opts[Math.min(n, 4)] } });
  }
  return out;
}

/** The mate-in-one question for a line shown up to (not including) its mating move. */
function findMate(fen: string): Q | null {
  const c = new Chess(fen, { skipValidation: true });
  const mates = c.moves({ verbose: true }).filter(m => m.san.endsWith('#'));
  if (!mates.length) return null;
  const answers = [...new Set(mates.map(m => m.to))];
  return { kind: 'square', prompt: `At the end, ${c.turn() === "w" ? "White" : "Black"} has checkmate in one move. Click the square the mating piece moves to.`, answer: answers[0], answers };
}

// Pick n questions, one per type where possible, with Yes and No answers balanced.
function choose(cands: Cand[], visible: string, n: number, rnd: () => number, wantYes: boolean): Q[] {
  const ok = cands.filter(c => !leaks(c.q, visible));
  const byType = new Map<string, Cand[]>();
  for (const c of ok) byType.set(c.type, [...(byType.get(c.type) ?? []), c]);
  const order = ['protects', 'attacked', 'kingmoves', 'still'].filter(t => byType.has(t)).sort(() => rnd() - 0.5);
  const picked: Q[] = [];
  const pickFrom = (list: Cand[]) => {
    const yn = list.filter(c => c.yes === undefined || c.yes === wantYes);
    const pool = yn.length ? yn : list;
    const c = pool[Math.floor(rnd() * pool.length)];
    wantYes = !wantYes;
    return c;
  };
  for (const t of order) { if (picked.length >= n) break; picked.push(pickFrom(byType.get(t)!).q); }
  const rest = ok.filter(c => !picked.includes(c.q) && !picked.some(p => p.prompt === c.q.prompt));
  while (picked.length < n && rest.length) picked.push(rest.splice(Math.floor(rnd() * rest.length), 1)[0].q);
  return picked;
}

export type FollowQs = { cut?: number; questions: Q[] };
/** Follow: about half the lines (of 3 or more moves) stop one move before mate. */
export function followQuestions(id: string, startFen: string, line: Line, n = 3): FollowQs {
  const rnd = seeded(id);
  const wantCut = line.san.length >= 3 && line.san[line.san.length - 1].endsWith('#') && rnd() < 0.5;
  const wantYes = rnd() < 0.5;
  if (wantCut) {
    const cut = line.san.length - 1;
    const visible = line.san.slice(0, cut).join(' ');
    const m = findMate(line.fens[cut - 1]);
    if (m && !leaks(m, visible)) {
      return { cut, questions: [m, ...choose(candidates(startFen, line.fens[cut - 1], 'At the end, ', moversOf(startFen, line.san.slice(0, cut))), visible, n - 1, rnd, wantYes)] };
    }
  }
  const visible = line.san.join(' ');
  return { questions: choose(candidates(startFen, line.fens[line.fens.length - 1], 'At the end, ', moversOf(startFen, line.san)), visible, n, rnd, wantYes) };
}

/** Branches: questions about the end of the main line and the end of the side line. */
export function branchQuestions(id: string, startFen: string, main: Line, side: Line, n = 3): Q[] {
  const rnd = seeded(id);
  const visible = [...main.san, ...side.san].join(' ');
  const wantYes = rnd() < 0.5;
  const a = choose(candidates(startFen, main.fens[main.fens.length - 1], 'At the end of the main line, ', moversOf(startFen, main.san)), visible, 2, rnd, wantYes);
  const b = choose(candidates(startFen, side.fens[side.fens.length - 1], 'At the end of the side line, ', moversOf(startFen, side.san)), visible, n - Math.min(2, a.length), rnd, !wantYes);
  return [...a.slice(0, 2), ...b].slice(0, n);
}
