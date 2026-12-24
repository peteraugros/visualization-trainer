// Chess logic for the build scripts (Node only, never shipped to browsers). Rules come from chessops (Lichess, GPL-3.0); the app itself uses src/chesslogic.ts on chess.js.
import { Chess, Position } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { parseUci, makeSquare, makeUci } from 'chessops/util';
import { makeSan } from 'chessops/san';
import type { Move, NormalMove, Role, Color } from 'chessops/types';

export type Q =
  | { kind: 'square'; prompt: string; answer: string }
  | { kind: 'choice'; prompt: string; options: string[]; answer: string };

export type Line = { san: string[]; uci: string[]; fens: string[] };

export function posFromFen(fen: string): Position {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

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

export function legalMoves(pos: Position): Move[] {
  const out: Move[] = [];
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const p = pos.board.get(from)!;
      const rank = to >> 3;
      if (p.role === 'pawn' && (rank === 0 || rank === 7)) {
        for (const promotion of ['queen', 'knight', 'rook', 'bishop'] as Role[]) out.push({ from, to, promotion });
      } else out.push({ from, to });
    }
  }
  return out;
}

export function playLine(start: Position, ucis: string[]): Line | null {
  const pos = start.clone();
  const line: Line = { san: [], uci: [], fens: [] };
  for (const u of ucis) {
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) return null;
    line.san.push(makeSan(pos, m));
    line.uci.push(u);
    pos.play(m);
    line.fens.push(makeFen(pos.toSetup()));
  }
  return line;
}

// Can the side to move force mate within n of its own moves? Returns the mating move.
let nodes = 0;
export function mateIn(pos: Position, n: number): Move | null {
  if (n <= 0) return null;
  for (const m of legalMoves(pos)) {
    if (++nodes > 400000) return null;
    const p2 = pos.clone(); p2.play(m);
    if (p2.isCheckmate()) return m;
    if (n === 1 || p2.isEnd()) continue;
    let all = true;
    for (const d of legalMoves(p2)) {
      const p3 = p2.clone(); p3.play(d);
      if (!mateIn(p3, n - 1)) { all = false; break; }
    }
    if (all) return m;
  }
  return null;
}
export function mateDist(pos: Position, max: number): number {
  for (let k = 1; k <= max; k++) { nodes = 0; if (mateIn(pos, k)) return k; }
  return 0;
}
// Forced-mate line: attacker plays the shortest mate, defender resists longest.
export function matePV(pos: Position, max: number): string[] | null {
  const k = mateDist(pos, max); if (!k) return null;
  const p = pos.clone(); const pv: string[] = [];
  for (let left = k; left >= 1; left--) {
    nodes = 0; const m = mateIn(p, left); if (!m) return null;
    pv.push(makeUci(m)); p.play(m);
    if (p.isCheckmate()) return pv;
    let best: Move | null = null; let bestD = -1;
    for (const d of legalMoves(p)) {
      const p3 = p.clone(); p3.play(d);
      const dd = mateDist(p3, left - 1);
      if (dd > bestD) { bestD = dd; best = d; }
    }
    if (!best) return null;
    pv.push(makeUci(best)); p.play(best);
  }
  return p.isCheckmate() ? pv : null;
}

// Questions about the final position of a line.
export function finalQuestions(line: Line, label: string): Q[] {
  const qs: Q[] = [];
  const end = posFromFen(line.fens[line.fens.length - 1]);
  const moved = new Set<number>();
  for (const u of line.uci) { const m = parseUci(u) as NormalMove; moved.add(m.to); }
  const candidates: { color: Color; role: Role; sq: number }[] = [];
  for (const sq of moved) {
    const p = end.board.get(sq); if (!p) continue;
    if ([...end.board.pieces(p.color, p.role)].length === 1) candidates.push({ color: p.color, role: p.role, sq });
  }
  candidates.sort((a, b) => (a.color === end.turn ? -1 : 1) - (b.color === end.turn ? -1 : 1));
  for (const c of candidates.slice(0, 2)) {
    qs.push({ kind: 'square', prompt: `${label}where is the ${c.color} ${c.role}?`, answer: makeSquare(c.sq) });
  }
  const k = end.board.kingOf(end.turn);
  if (k !== undefined && !moved.has(k) && !qs.some(q => q.kind === 'square' && q.answer === makeSquare(k))) {
    qs.push({ kind: 'square', prompt: `${label}where is the ${end.turn} king?`, answer: makeSquare(k) });
  }
  const status = end.isCheckmate() ? 'Checkmate' : end.isCheck() ? 'Check' : 'Neither';
  qs.push({ kind: 'choice', prompt: `${label}is the final position check, checkmate or neither?`, options: ['Check', 'Checkmate', 'Neither'], answer: status });
  return qs;
}
