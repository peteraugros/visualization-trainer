// Applies the three labels (src/labels.ts) to src/cop.json from the analysis in
// scripts/data/cop-analysis.json (scripts/analyse-cop-labels.ts). Every move's score
// is replaced with the deeper search's, so each move has one evaluation everywhere.
// A position is used in the app only when its label is the same at both depths (and,
// for a critical position, its prepared line still starts with the best move).
//   npx tsx scripts/apply-cop-labels.ts
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { stableLabel } from '../src/labels';
import { Chess } from 'chess.js';

const win = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
const A = JSON.parse(readFileSync('scripts/data/cop-analysis.json', 'utf8'));
const cop = JSON.parse(readFileSync('src/cop.json', 'utf8'));
const tally: Record<string, number> = {};
const add = (k: string) => { tally[k] = (tally[k] ?? 0) + 1; };
let missing = 0;
for (const e of cop) {
  const a = A[e.id];
  if (!a) { missing++; continue; }
  const old = e.kind ?? (e.label === 'play' ? 'quiet' : 'attack');
  const { label, stable, shallow } = stableLabel(a.d[14], a.d[16], a.fen);
  e.moves = a.d[16].moves;
  e.pass = a.d[16].pass;
  // The threat: the opponent's best move if the side to move could pass.
  const pb = a.d[16].passBest;
  if (pb) { const f = e.startFen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-';
    try { e.threat = new Chess(f.join(' '), { skipValidation: true }).move({ from: pb.slice(0, 2), to: pb.slice(2, 4), promotion: pb[4] }).san; } catch { e.threat = null; } }
  else e.threat = null;
  e.label3 = label;
  e.labelShallow = shallow;
  let usable = stable;
  if (label === 'critical') {
    e.label = 'calculate';
    e.kind = win(e.moves[0][2]) >= 55 ? 'attack' : 'defend';
    if (e.line && e.line.uci[0] !== e.moves[0][0]) usable = false;
  } else if (label === 'calm') { e.label = 'play'; e.kind = 'quiet'; delete e.line; }
  else { e.label = 'sharp'; delete e.kind; }
  e.stable = usable;
  add(`${old} -> ${label}${usable ? '' : ' (not used)'}`);
}
// Engine lines for the feedback (scripts/analyse-cop-lines.py): the opponent's line after a
// pass, and the most tempting losing check or capture with its refutation.
const keep = (l: any) => l && { sans: l.sans, uci: l.uci, mine: l.mine, theirs: l.theirs, net: l.net, mate: l.mate, ...(l.scoreMate ? { scoreMate: true } : {}) };
if (existsSync('scripts/data/cop-lines.json')) {
  const L = JSON.parse(readFileSync('scripts/data/cop-lines.json', 'utf8'));
  for (const e of cop) {
    const l = L[e.id]; if (!l) continue;
    e.passLine = keep(l.pass) ?? null; e.tempting = keep(l.tempting) ?? null; e.forcingCount = l.forcing;
  }
}
writeFileSync('src/cop.json', JSON.stringify(cop));
console.log(Object.entries(tally).sort().map(([k, v]) => `${k}: ${v}`).join('\n'));
const use = cop.filter((e: any) => e.stable);
console.log(`usable: calm ${use.filter((e: any) => e.label3 === 'calm').length}, critical ${use.filter((e: any) => e.label3 === 'critical').length} (attack ${use.filter((e: any) => e.kind === 'attack').length}, defend ${use.filter((e: any) => e.kind === 'defend').length}), sharp ${use.filter((e: any) => e.label3 === 'sharp').length}; not analysed ${missing}`);
