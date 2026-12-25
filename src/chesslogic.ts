// Chess rules for the app, on chess.js (BSD-2-Clause). The build scripts use
// scripts/lib/chesslogic-ops.ts instead; the two must agree on SAN and FEN.
import { Chess, type Square } from 'chess.js';
import type { Color, Role, Key, Piece } from './board';

export type Q =
  | { kind: 'square'; prompt: string; answer: string; answers?: string[] } // answers: every accepted square
  | { kind: 'choice'; prompt: string; options: string[]; answer: string };

export type Line = { san: string[]; uci: string[]; fens: string[] };

const ROLE: Record<string, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** A position: a thin wrapper so the app reads like it did with chessops. */
export class Pos {
  c: Chess;
  constructor(fen: string) { this.c = new Chess(fen, { skipValidation: true }); }
  get turn(): Color { return this.c.turn() === 'w' ? 'white' : 'black'; }
  fen() { return this.c.fen(); }
  clone() { return new Pos(this.c.fen()); }
  isCheck() { return this.c.isCheck(); }
  isCheckmate() { return this.c.isCheckmate(); }
  isEnd() { return this.c.isGameOver(); }
  /** Every piece with its square. */
  pieces(): [Key, Piece][] {
    const out: [Key, Piece][] = [];
    for (const row of this.c.board()) for (const s of row) if (s) out.push([s.square, { role: ROLE[s.type], color: s.color === 'w' ? 'white' : 'black' }]);
    return out;
  }
  get(k: Key): Piece | undefined {
    const s = this.c.get(k as Square);
    return s ? { role: ROLE[s.type], color: s.color === 'w' ? 'white' : 'black' } : undefined;
  }
  /** Legal destinations for each piece of the side to move. */
  dests(): Map<Key, Key[]> {
    const m = new Map<Key, Key[]>();
    for (const mv of this.c.moves({ verbose: true })) {
      const l = m.get(mv.from) ?? [];
      if (!l.includes(mv.to)) l.push(mv.to);
      m.set(mv.from, l);
    }
    return m;
  }
  /** Is this UCI move legal here? */
  isLegal(uci: string) {
    return this.c.moves({ verbose: true }).some(m => m.from === uci.slice(0, 2) && m.to === uci.slice(2, 4) && (m.promotion ?? '') === (uci[4] ?? ''));
  }
  /** SAN of a UCI move without playing it, or null if illegal. */
  san(uci: string): string | null {
    const c = new Chess(this.c.fen(), { skipValidation: true });
    try { return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return null; }
  }
  /** Play a UCI move. Throws if illegal. */
  play(uci: string) {
    const m = this.c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { san: m.san, captured: !!m.captured, promotion: !!m.promotion };
  }
  /** Play a SAN move; returns its UCI, or null if it isn't legal. */
  playSan(san: string): string | null {
    try { const m = this.c.move(san); return m.from + m.to + (m.promotion ?? ''); } catch { return null; }
  }
}

export function posFromFen(fen: string): Pos { return new Pos(fen); }

export function moveLabel(i: number, startTurn: Color, san: string) {
  const off = startTurn === 'black' ? 1 : 0;
  const n = 1 + Math.floor((i + off) / 2);
  return (i + off) % 2 === 0 ? `${n}.${san}` : `${n}...${san}`;
}

// "1.Qh5+ Kg8 2.Qh7#", or "1...h3+ 2.Kf1 Qd1#" when Black starts. `from` continues numbering mid-line.
export function formatLine(san: string[], startTurn: Color, from = 0): string {
  const off = startTurn === 'black' ? 1 : 0;
  return san
    .map((s, j) => {
      const i = j + from;
      const white = (i + off) % 2 === 0;
      if (white) return moveLabel(i, startTurn, s);
      return j === 0 ? moveLabel(i, startTurn, s) : s;
    })
    .join(' ');
}

export function playLine(start: Pos, ucis: string[]): Line | null {
  const pos = start.clone();
  const line: Line = { san: [], uci: [], fens: [] };
  for (const u of ucis) {
    if (!pos.isLegal(u)) return null;
    line.san.push(pos.play(u).san);
    line.uci.push(u);
    line.fens.push(pos.fen());
  }
  return line;
}

// Questions about the final position of a line (used for the daily puzzle; the
// bundled exercises were built by scripts/build-exercises.ts the same way).
export function finalQuestions(line: Line, label: string): Q[] {
  const qs: Q[] = [];
  const end = posFromFen(line.fens[line.fens.length - 1]);
  const all = end.pieces();
  const moved = new Set(line.uci.map(u => u.slice(2, 4)));
  const candidates: { color: Color; role: Role; sq: Key }[] = [];
  for (const sq of moved) {
    const p = end.get(sq); if (!p) continue;
    if (all.filter(([, q]) => q.color === p.color && q.role === p.role).length === 1) candidates.push({ color: p.color, role: p.role, sq });
  }
  candidates.sort((a, b) => (a.color === end.turn ? -1 : 1) - (b.color === end.turn ? -1 : 1));
  for (const c of candidates.slice(0, 2)) {
    qs.push({ kind: 'square', prompt: `${label}where is the ${c.color} ${c.role}?`, answer: c.sq });
  }
  const king = all.find(([, p]) => p.role === 'king' && p.color === end.turn)?.[0];
  if (king !== undefined && !moved.has(king) && !qs.some(q => q.kind === 'square' && q.answer === king)) {
    qs.push({ kind: 'square', prompt: `${label}where is the ${end.turn} king?`, answer: king });
  }
  const status = end.isCheckmate() ? 'Checkmate' : end.isCheck() ? 'Check' : 'Neither';
  qs.push({ kind: 'choice', prompt: `${label}is the final position check, checkmate or neither?`, options: ['Check', 'Checkmate', 'Neither'], answer: status });
  return qs;
}
