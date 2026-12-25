// Analysis for the three Calculate or Play labels (calm, sharp, critical). For every
// position in src/cop.json, plus the spec's fixture positions, it scores every legal
// move at two search depths and runs the "pass test" (if the side to move could skip
// its turn, how much would the opponent gain?). The labels themselves are decided
// from this file by src/labels.ts, so thresholds can be retuned without rerunning.
// Resumable: positions already in the output file are skipped.
// Usage: npx tsx scripts/analyse-cop-labels.ts [stockfish path]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';

const [, , sfPath = 'stockfish'] = process.argv;
// Optional sharding for parallel runs: SHARD=i/n writes scripts/data/cop-analysis.i.json;
// merge the shard files into cop-analysis.json afterwards (scripts/merge-cop-analysis.ts).
const MAIN = 'scripts/data/cop-analysis.json';
const [shard, shards] = (process.env.SHARD ?? '0/1').split('/').map(Number);
const OUT = shards > 1 ? `scripts/data/cop-analysis.${shard}.json` : MAIN;
const THREADS = process.env.THREADS ?? '6';
const DEPTHS = [14, 16];

const FIXTURES: Record<string, string> = {
  C1: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7',
  C2: 'r1bq1rk1/pp1nbppp/2p1pn2/3p2B1/2PP4/2N1PN2/PPQ2PPP/R3KB1R w KQ - 0 8',
  C4: 'rnbq1rk1/pp2bppp/4pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R b KQ - 0 7',
};

const sf = spawn(sfPath);
const rl = createInterface({ input: sf.stdout });
let waiter: ((l: string) => boolean) | null = null;
rl.on('line', l => { if (waiter && waiter(l)) waiter = null; });
const send = (s: string) => sf.stdin.write(s + '\n');

type PV = { move: string; cp: number };
async function analyse(fen: string, multipv: number, depth: number): Promise<PV[]> {
  const lines = new Map<number, PV>();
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
const win = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
const r1 = (x: number) => Math.round(x * 10) / 10;

// The same position with the other side to move (no en passant). Null when the side
// to move is in check: passing is then not a meaningful question.
function passFen(fen: string): string | null {
  if (new Chess(fen).isCheck()) return null;
  const f = fen.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  return f.join(' ');
}

export type DepthResult = { moves: [string, string, number, number][]; pass: number | null; passBest: string | null };
async function atDepth(fen: string, depth: number): Promise<DepthResult> {
  const c = new Chess(fen);
  const all = await analyse(fen, 256, depth);
  const best = win(all[0].cp);
  const moves = all.map(l => {
    const san = new Chess(fen).move({ from: l.move.slice(0, 2), to: l.move.slice(2, 4), promotion: l.move[4] }).san;
    return [l.move, san, l.cp, r1(best - win(l.cp))] as [string, string, number, number];
  });
  if (moves.length !== c.moves().length) throw new Error(`move count mismatch in ${fen}`);
  const pf = passFen(fen);
  let pass: number | null = null, passBest: string | null = null;
  if (pf) {
    const [top] = await analyse(pf, 1, depth);
    // The opponent's evaluation after the pass, turned back to the passer's side.
    pass = r1(best - win(-top.cp));
    passBest = top.move;
  }
  return { moves, pass, passBest };
}

const cop = JSON.parse(readFileSync('src/cop.json', 'utf8')) as { id: string; startFen: string }[];
const out: Record<string, { fen: string; d: Record<number, DepthResult> }> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const done = shards > 1 && existsSync(MAIN) ? JSON.parse(readFileSync(MAIN, 'utf8')) : {};
// Fixtures first, then the positions in a fixed shuffled order, so a partial run is a fair sample.
let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const shuffled = cop.map(e => [e.id, e.startFen] as [string, string]).map(j => [rand(), j] as [number, [string, string]]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
// The spec's P1 to P7 come right after C1, C2 and C4.
const P_IDS = ['10jZz-before', '1098a-before', '1B8Dh-before', '2IsZ8-puzzle', '2LJJA-before', '11upq-before', '263OE-before'];
const pFirst = [...shuffled.filter(([id]) => P_IDS.includes(id)), ...shuffled.filter(([id]) => !P_IDS.includes(id))];
const jobs: [string, string][] = [...Object.entries(FIXTURES), ...pFirst]
  .filter(([id], i) => !done[id] && i % shards === shard);
send('uci');
send(`setoption name Threads value ${THREADS}`);
send('setoption name Hash value 64');
let n = 0;
const t0 = Date.now();
for (const [id, fen] of jobs) {
  n++;
  if (out[id]) continue;
  const d: Record<number, DepthResult> = {};
  for (const depth of DEPTHS) d[depth] = await atDepth(fen, depth);
  out[id] = { fen, d };
  writeFileSync(OUT, JSON.stringify(out)); // after every position, so a stop loses nothing
  process.stdout.write(`${n}/${jobs.length} ${Math.round((Date.now() - t0) / 1000)}s\n`);
}
writeFileSync(OUT, JSON.stringify(out));
console.log('done');
sf.kill();
