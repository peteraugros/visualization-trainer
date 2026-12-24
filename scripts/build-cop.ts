// "Calculate or Play?" exercises, labelled by Stockfish.
// Critical (calculate): the best move is far better than the second best.
// Defence (calculate): only one move holds; everything else collapses.
// Quiet (play): several moves are about equally good, and nothing is decided.
// Re-running keeps what the output file already has and fills only the buckets that are short.
// Usage: npx tsx scripts/build-cop.ts <puzzles.csv> <out.json> [stockfish path]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Chess } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { makeSan } from 'chessops/san';
import { legalMoves } from './lib/chesslogic-ops.ts';
import { makeUci } from 'chessops/util';

const [, , csvPath, outPath, sfPath = 'stockfish'] = process.argv;
const N_ATTACK = +(process.env.COP_ATTACK ?? 90), N_QUIET = +(process.env.COP_QUIET ?? 90), N_DEFEND = +(process.env.COP_DEFEND ?? 70);

// ---- engine ----
const sf = spawn(sfPath);
const rl = createInterface({ input: sf.stdout });
let waiter: ((l: string) => boolean) | null = null;
rl.on('line', l => { if (waiter && waiter(l)) waiter = null; });
const send = (s: string) => sf.stdin.write(s + '\n');
const until = (pred: (l: string) => boolean) => new Promise<void>(r => { waiter = l => { if (pred(l)) { r(); return true; } return false; }; });

type Line = { move: string; cp: number };
async function analyse(fen: string, multipv: number, depth: number): Promise<Line[]> {
  const lines = new Map<number, Line>();
  send(`setoption name MultiPV value ${multipv}`);
  send(`position fen ${fen}`);
  send(`go depth ${depth}`);
  await new Promise<void>(r => {
    waiter = l => {
      if (l.startsWith('info') && l.includes(' multipv ') && l.includes(' pv ')) {
        const k = +l.match(/ multipv (\d+)/)![1];
        const mate = l.match(/ score mate (-?\d+)/);
        const cp = l.match(/ score cp (-?\d+)/);
        const v = mate ? (+mate[1] > 0 ? 10000 - +mate[1] : -10000 - +mate[1]) : +cp![1];
        lines.set(k, { move: l.split(' pv ')[1].split(' ')[0], cp: v });
      }
      if (l.startsWith('bestmove')) { r(); return true; }
      return false;
    };
  });
  return [...lines.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
}
// Lichess's win-chance curve, 0-100 from the side to move.
const win = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);

// ---- candidates ----
let seed = 777;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const rows = readFileSync(csvPath, 'utf8').trim().split('\n').slice(1);
const prev: any[] = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : [];
const kindOf = (e: any) => e.kind ?? (e.label === 'play' ? 'quiet' : 'attack');
const critical: any[] = prev.filter(e => kindOf(e) === 'attack').map(e => ({ ...e, kind: 'attack' }));
const defend: any[] = prev.filter(e => kindOf(e) === 'defend');
const quiet: any[] = prev.filter(e => kindOf(e) === 'quiet').map(e => ({ ...e, kind: 'quiet' }));
const seen = new Set(prev.map(e => e.startFen));
// COP_EXCLUDE=<file.json>: also skip positions already in another set.
if (process.env.COP_EXCLUDE) for (const e of JSON.parse(readFileSync(process.env.COP_EXCLUDE, 'utf8'))) seen.add(e.startFen);

async function main() {
  send('uci'); await until(l => l === 'uciok');
  send(`setoption name Threads value ${process.env.COP_THREADS ?? 4}`); send('setoption name Hash value 128');
  send('isready'); await until(l => l === 'readyok');
  let looked = 0;
  const offset = +(process.env.COP_OFFSET ?? 150000);
  seed += offset;
  for (const row of rows.slice(offset)) {   // a different slice from the visualization exercises
    const full = () => critical.length >= N_ATTACK && quiet.length >= N_QUIET && defend.length >= N_DEFEND;
    if (full()) break;
    if (rand() > 0.08) continue;
    const [id, fen, movesStr, ratingS, rdS, popS, playsS, , gameUrl] = row.split(',');
    if (+rdS > 90 || +popS < 80 || +playsS < 200) continue;
    const pos0 = Chess.fromSetup(parseFen(fen).unwrap());
    if (pos0.isErr) continue;
    const before = pos0.value;                       // opponent to move, about to err: often quiet
    const after = before.clone(); after.play(parseUci(movesStr.split(' ')[0])!);  // puzzle start: often critical
    for (const [pos, src] of [[before, 'before'], [after, 'puzzle']] as const) {
      if (pos.board.occupied.size() < 10 || legalMoves(pos).length < 6) continue;
      const f = makeFen(pos.toSetup());
      if (seen.has(f)) continue;
      looked++;
      const top = await analyse(f, 3, 14);
      if (top.length < 3) continue;
      const [w1, w2, w3] = top.map(t => win(t.cp));
      const isAttack = w1 - w2 >= 25 && w1 >= 55;
      const isDefend = w1 - w2 >= 25 && w1 < 55 && w1 >= 15;
      const isQuiet = w1 - w3 <= 4 && w1 >= 30 && w1 <= 70;
      const isCritical = isAttack || isDefend;
      if (isAttack && critical.length >= N_ATTACK) continue;
      if (isDefend && defend.length >= N_DEFEND) continue;
      if (isQuiet && quiet.length >= N_QUIET) continue;
      if (!isCritical && !isQuiet) continue;
      // Full pass: every legal move, so any move the player tries can be judged.
      const all = await analyse(f, 256, 12);
      const best = win(all[0].cp);
      const moves = all.map(l => {
        const m = parseUci(l.move)!;
        return { uci: l.move, san: makeSan(pos, m), cp: l.cp, loss: Math.round((best - win(l.cp)) * 10) / 10 };
      });
      // Recheck the label at the full pass's depth; drop anything that changed.
      const ok = isCritical ? moves[1] && moves[1].loss >= 20 : moves[2] && moves[2].loss <= 6;
      if (!ok) continue;
      let checks = 0, captures = 0;
      for (const m of legalMoves(pos)) {
        if (pos.board.occupied.has((m as any).to)) captures++;
        const p2 = pos.clone(); p2.play(m); if (p2.isCheck()) checks++;
      }
      const ex = {
        type: 'cop', id: `${id}-${src}`, gameUrl, startFen: f, turn: pos.turn, pieces: pos.board.occupied.size(),
        label: isCritical ? 'calculate' : 'play', kind: isAttack ? 'attack' : isDefend ? 'defend' : 'quiet', checks, captures,
        moves: moves.map(m => [m.uci, m.san, m.cp, m.loss]),
        rating: isAttack ? Math.round(900 + 0.45 * (+ratingS - 1000)) : isDefend ? Math.round(1100 + 0.45 * (+ratingS - 1000)) : 1150,
        lichessRating: +ratingS,
      };
      seen.add(f);
      (isAttack ? critical : isDefend ? defend : quiet).push(ex);
      process.stdout.write(`looked ${looked} · attack ${critical.length} · defend ${defend.length} · quiet ${quiet.length}\n`);
      if (defend.length % 10 === 0) writeFileSync(outPath, JSON.stringify([...critical, ...defend, ...quiet]));
    }
  }
  send('quit');
  const out = [...critical, ...defend, ...quiet].sort(() => rand() - 0.5);
  writeFileSync(outPath, JSON.stringify(out));
  console.log(`\nwrote ${out.length} (attack ${critical.length}, defend ${defend.length}, quiet ${quiet.length})`);
}
main();
void makeUci;
