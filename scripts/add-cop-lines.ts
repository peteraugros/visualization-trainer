// Adds the follow-through line to each "calculate" position in src/cop.json:
// the engine's best line, cut where the forcing part is over, so the player
// can finish the combination (or the defence) on the board.
// Usage: npx tsx scripts/add-cop-lines.ts src/cop.json [stockfish path]
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Chess } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { makeSan } from 'chessops/san';

const [, , file, sfPath = 'stockfish'] = process.argv;
const data: any[] = JSON.parse(readFileSync(file, 'utf8'));
const DEPTH = +(process.env.LINE_DEPTH ?? 22);

const sf = spawn(sfPath);
const rl = createInterface({ input: sf.stdout });
let waiter: ((l: string) => boolean) | null = null;
rl.on('line', l => { if (waiter && waiter(l)) waiter = null; });
const send = (s: string) => sf.stdin.write(s + '\n');
const until = (pred: (l: string) => boolean) => new Promise<void>(r => { waiter = l => { if (pred(l)) { r(); return true; } return false; }; });

async function pv(fen: string): Promise<string[]> {
  let last: string[] = [];
  send(`position fen ${fen}`); send(`go depth ${DEPTH}`);
  await new Promise<void>(r => {
    waiter = l => {
      if (l.startsWith('info') && l.includes(' pv ') && !l.includes(' multipv 2')) last = l.split(' pv ')[1].trim().split(' ');
      if (l.startsWith('bestmove')) { r(); return true; }
      return false;
    };
  });
  return last;
}

// Forcing = capture, check or promotion.
function forcing(pos: Chess, uci: string): boolean {
  const m = parseUci(uci)!; const p = pos.clone();
  const capture = 'from' in m && (p.board.get(m.to) !== undefined || (p.board.get(m.from)?.role === 'pawn' && (m.from & 7) !== (m.to & 7)));
  const promo = 'promotion' in m && !!m.promotion;
  p.play(m);
  return capture || promo || p.isCheck();
}

// Keep the line while it is forcing. Stop after one of the player's moves
// (at least `min` of them) when the opponent's reply and the player's next
// move would both be quiet. Never more than 7 of the player's moves.
function cut(fen: string, moves: string[], min: number) {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const out: string[] = []; const san: string[] = [];
  for (let i = 0; i < moves.length && i < 13; i++) {
    const m = parseUci(moves[i]); if (!m || !pos.isLegal(m)) break;
    san.push(makeSan(pos, m)); out.push(moves[i]); pos.play(m);
    if (pos.isEnd()) break;
    if (i % 2 === 0 && (i / 2 + 1) >= min) {
      const reply = moves[i + 1], next = moves[i + 2];
      if (!reply || !next) break;
      const r = parseUci(reply); if (!r || !pos.isLegal(r)) break;
      const afterReply = pos.clone(); afterReply.play(r);
      const n = parseUci(next); if (!n || !afterReply.isLegal(n)) break;
      if (!forcing(pos, reply) && !forcing(afterReply, next)) break;
    }
  }
  if (out.length % 2 === 0) { out.pop(); san.pop(); }
  return { uci: out, san };
}

async function main() {
  send('uci'); await until(l => l === 'uciok');
  send(`setoption name Threads value ${process.env.COP_THREADS ?? 4}`); send('setoption name Hash value 256');
  send('isready'); await until(l => l === 'readyok');
  let n = 0;
  for (const e of data) {
    if (e.kind === 'quiet') { delete e.line; continue; }
    if (e.line && !process.env.LINE_REDO) continue;
    send('ucinewgame');
    const moves = await pv(e.startFen);
    if (moves[0] !== e.moves[0][0]) moves.splice(0, moves.length, e.moves[0][0], ...(await pv(afterFen(e.startFen, e.moves[0][0]))));
    e.line = cut(e.startFen, moves, e.kind === 'defend' ? 1 : 2);
    if (++n % 20 === 0) { writeFileSync(file, JSON.stringify(data)); console.log(n, e.kind, e.line.san.join(' ')); }
  }
  writeFileSync(file, JSON.stringify(data));
  const lens = data.filter(e => e.line).map(e => Math.ceil(e.line.uci.length / 2));
  console.log(`done: ${lens.length} lines; player moves per line:`, Object.entries(lens.reduce((a: any, l) => ((a[l] = (a[l] || 0) + 1), a), {})));
  sf.kill();
}
function afterFen(fen: string, uci: string) {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap(); pos.play(parseUci(uci)!);
  return makeFen(pos.toSetup());
}
main();
