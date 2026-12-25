// Beta study checks: the assessment forms are well formed, difficulty matched, and
// never reach training. Run with `npm test`.
import data from '../src/exercises.json';
import assess from '../src/assessment.json';
import { trainingPools, heldOutIds, type AssessForms } from '../src/pools';

type E = { id: string; type: string; rating: number; questions: unknown[] };
const db = data as unknown as { follow: E[]; branch: E[]; recall: E[] };
const a = assess as AssessForms;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); if (!ok) failed++; };

const byId = new Map([...db.follow, ...db.branch].map(e => [e.id, e]));
const A = a.forms.A.items, B = a.forms.B.items;
check('forms are versioned A2/B2 with scoring s2', a.forms.A.version === 'A2' && a.forms.B.version === 'B2' && a.scoring === 's2');
check('every form item exists in the exercise data', [...A, ...B].every(id => byId.has(id)));
check('forms share no exercise', A.filter(id => B.includes(id)).length === 0);
for (const [name, f] of [['A', A], ['B', B]] as const) {
  const items = f.map(id => byId.get(id)!);
  check(`form ${name}: 12 Follow + 6 Branches`, items.filter(e => e.type === 'follow').length === 12 && items.filter(e => e.type === 'branch').length === 6);
  check(`form ${name}: every item has 3 questions (54 total)`, items.every(e => e.questions.length === 3));
}
const mean = (ids: string[]) => ids.reduce((s, id) => s + byId.get(id)!.rating, 0) / ids.length;
const sorted = (ids: string[]) => ids.map(id => byId.get(id)!.rating).sort((x, y) => x - y);
const median = (ids: string[]) => { const r = sorted(ids); return (r[8] + r[9]) / 2; };
check('difficulty matched: mean ratings within 25', Math.abs(mean(A) - mean(B)) <= 25, `A ${mean(A).toFixed(0)}, B ${mean(B).toFixed(0)}`);
check('difficulty matched: median ratings within 25', Math.abs(median(A) - median(B)) <= 25, `A ${median(A)}, B ${median(B)}`);
for (const t of ['follow', 'branch']) {
  const ma = mean(A.filter(id => byId.get(id)!.type === t)), mb = mean(B.filter(id => byId.get(id)!.type === t));
  check(`difficulty matched within ${t}: means within 40`, Math.abs(ma - mb) <= 40, `A ${ma.toFixed(0)}, B ${mb.toFixed(0)}`);
}
// pairwise: the i-th easiest item of A and of B are close
const ra = sorted(A), rb = sorted(B);
const worst = Math.max(...ra.map((r, i) => Math.abs(r - rb[i])));
check('rank-matched items differ by at most 120 rating points', worst <= 120, `largest gap ${worst}`);

const pools = trainingPools(db, a);
const held = heldOutIds(a);
const leaked = [...pools.follow, ...pools.branch, ...pools.recall].filter(e => held.has(e.id)).length;
check('no assessment exercise is in any training pool', leaked === 0);
check('training pools lose exactly the 36 held-out items', db.follow.length + db.branch.length - pools.follow.length - pools.branch.length === 36);
check('recall pool unaffected', pools.recall.length === db.recall.length);

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all assessment checks passed');
