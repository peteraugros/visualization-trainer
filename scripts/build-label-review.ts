// Builds the label review page: 50 Calculate or Play positions (the spec's fixtures plus
// a seeded sample across calm, sharp and critical) for Peter to agree or disagree with.
//   npx tsx scripts/build-label-review.ts <out.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { stableLabel, LABEL_RULES, type MoveScore } from '../src/labels';
import { seeded } from '../src/questions';

const out = process.argv[2] ?? 'label-review.html';
const A = JSON.parse(readFileSync('scripts/data/cop-analysis.json', 'utf8'));
const cop = JSON.parse(readFileSync('src/cop.json', 'utf8')) as any[];
const byId = new Map(cop.map(e => [e.id, e]));
const FIX: Record<string, string> = { '10jZz-before': 'P1', '1098a-before': 'P2', '1B8Dh-before': 'P3', '2IsZ8-puzzle': 'P4', '2LJJA-before': 'P5', '11upq-before': 'P6', '263OE-before': 'P7', C1: 'C1', C2: 'C2', C4: 'C4' };

type Item = { id: string; tag: string; fen: string; label: string; stable: boolean; old: string; close: number; big: number; n: number; pass: number | null; gap: number; top: [string, number][]; threat: string | null; url: string };
function item(id: string): Item | null {
  const a = A[id]; if (!a) return null;
  const d = a.d[16]; const { label, stable } = stableLabel(a.d[14], d);
  const m: MoveScore[] = d.moves;
  let threat: string | null = null;
  if (d.passBest) { const f = a.fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; try { threat = new Chess(f.join(' '), { skipValidation: true }).move({ from: d.passBest.slice(0, 2), to: d.passBest.slice(2, 4), promotion: d.passBest[4] }).san; } catch { threat = null; } }
  const e = byId.get(id);
  return { id, tag: FIX[id] ?? '', fen: a.fen, label, stable, old: e ? (e.kind ?? e.label) : 'new',
    close: m.filter(x => x[3] <= LABEL_RULES.close).length, big: m.filter(x => x[3] > LABEL_RULES.bigLoss).length, n: m.length,
    pass: d.pass, gap: m[1]?.[3] ?? 0, top: m.slice(0, 6).map(x => [x[1], x[3]]), threat,
    url: `https://lichess.org/analysis/standard/${a.fen.replace(/ /g, '_')}` };
}
const fixed = Object.keys(FIX).map(item).filter(Boolean) as Item[];
const rnd = seeded('label-review-1');
const pool = Object.keys(A).filter(id => !FIX[id]).map(item).filter((x): x is Item => !!x && x.stable);
const want: Record<string, number> = { calm: 14, critical: 14, sharp: 12 };
const sample: Item[] = [];
for (const [lab, k] of Object.entries(want)) {
  const xs = pool.filter(x => x.label === lab).sort(() => rnd() - 0.5);
  // Prefer positions whose label changed from the old two-way label: those need the most checking.
  const changed = xs.filter(x => !(x.old === 'quiet' && lab === 'calm') && !((x.old === 'attack' || x.old === 'defend') && lab === 'critical'));
  sample.push(...[...changed, ...xs.filter(x => !changed.includes(x))].slice(0, k));
}
// Too few calm positions to fill their share: top up from the others, critical and sharp in turn.
for (const lab of ['critical', 'sharp', 'critical', 'sharp']) {
  if (sample.length >= 40) break;
  const extra = pool.filter(x => x.label === lab && !sample.includes(x)).sort(() => rnd() - 0.5)[0];
  if (extra) sample.push(extra);
}
const items = [...fixed, ...sample];
const counts = Object.fromEntries(['calm', 'sharp', 'critical'].map(l => [l, Object.keys(A).map(item).filter(x => x && x.stable && x.label === l).length]));
const total = Object.keys(A).length;

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Calm, sharp or critical: label review</title>
<meta name="claude:search" content="A review sheet of chess positions, each shown on a board with an automatic label: calm, sharp or critical. The reviewer agrees or picks a different label for each one and copies the answers at the end. Like a grading sheet for a chess trainer's position labels.">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#0e0e0e);--ink:light-dark(#111,#eee);--mut:light-dark(#555,#aaa);--line:light-dark(#ddd,#333);--lt:#f0d9b5;--dk:#b58863;--calm:#1f7a4d;--sharp:#c47f00;--crit:#e4002b}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Archivo,system-ui,sans-serif;overflow-x:clip}
header{border-top:8px solid var(--ink);padding:24px 16px 8px;max-width:1240px;margin:auto}
h1{font:800 clamp(32px,5vw,48px)/1.05 Archivo,system-ui,sans-serif;margin:0 0 8px}
header p{max-width:70ch;margin:6px 0;color:var(--mut)}
.rules{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;margin:16px 0}
.rules div{border-top:4px solid;padding-top:6px}.rules b{display:block}
.bar{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);z-index:2}
.bar div{max-width:1240px;margin:auto;padding:10px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
main{max-width:1240px;margin:auto;padding:16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:28px}
article{border-top:3px solid var(--ink);padding-top:10px}
article.done{opacity:.6}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.lab{font-weight:800;font-size:20px}.calm{color:var(--calm)}.sharp{color:var(--sharp)}.critical{color:var(--crit)}
.board{display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr);aspect-ratio:1;margin:8px 0;border:1px solid var(--line)}
.board span{display:grid;place-items:center;font-size:min(7vw,34px);line-height:1;color:#000}
.board .l{background:var(--lt)}.board .d{background:var(--dk)}
.board .w{color:#fff;-webkit-text-stroke:1px #000;text-shadow:0 0 1px #000}
.mv{display:grid;grid-template-columns:5em 1fr 3em;gap:6px;align-items:center;font-size:14px}
.mv i{display:block;height:8px;background:var(--ink);border-radius:4px}
.why{font-size:14px;color:var(--mut);margin:6px 0}
.pick{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
button{font:inherit;min-height:44px;padding:0 14px;border:2px solid var(--ink);background:none;color:var(--ink);border-radius:6px;cursor:pointer}
button.on{background:var(--ink);color:var(--bg)}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid var(--crit);outline-offset:2px}
input[type=text]{font:inherit;font-size:16px;width:100%;margin-top:6px;min-height:44px;padding:6px 8px;border:1px solid var(--line);background:none;color:var(--ink);border-radius:6px}
textarea{width:100%;font:13px/1.4 ui-monospace,monospace;min-height:120px;background:none;color:var(--ink);border:1px solid var(--line)}
footer{max-width:1240px;margin:auto;padding:16px 16px 48px}
a{color:inherit}
</style></head><body>
<header>
<h1>Calm, sharp or critical?</h1>
<p>50 positions from Calculate or Play, labelled by Stockfish 18 at two depths (14 and 16). Agree, or pick the label you think is right. Your answers stay in this browser until you copy them at the bottom.</p>
<p>The first 10 are the spec's test positions (P1 to P7, C1, C2, C4). Of all ${total} positions analysed, ${counts.calm} are calm, ${counts.sharp} sharp and ${counts.critical} critical with a label that holds at both depths.</p>
<div class="rules">
<div style="border-color:var(--calm)"><b class="calm">Calm</b>No emergency. At least ${LABEL_RULES.calmMinClose} moves within ${LABEL_RULES.close} points of the best, at most a third lose more than ${LABEL_RULES.bigLoss}, and passing would cost ${LABEL_RULES.calmMaxPass} or less.</div>
<div style="border-color:var(--crit)"><b class="critical">Critical</b>One move matters: the second-best move is at least ${LABEL_RULES.criticalGap} points worse.</div>
<div style="border-color:var(--sharp)"><b class="sharp">Sharp</b>Everything else: danger is here, but there are choices. Not used in the app yet.</div>
</div>
<p>Points are winning chances from 0 to 100. The pass test: if the side to move could skip its turn, how much would the opponent gain?</p>
</header>
<div class="bar"><div><b id="count">0 of ${items.length} reviewed</b><button id="copy">Copy my answers</button><span id="msg"></span></div></div>
<main id="list"></main>
<footer><p>Answers (also what the Copy button copies; paste them back to Claude):</p><textarea id="out" readonly></textarea></footer>
<script>
{
const ITEMS = ${JSON.stringify(items)};
const G = {K:'\\u265A',Q:'\\u265B',R:'\\u265C',B:'\\u265D',N:'\\u265E',P:'\\u265F'};
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let ans = {};
try { ans = JSON.parse(localStorage.getItem('label-review-1') || '{}'); } catch {}
const save = () => { try { localStorage.setItem('label-review-1', JSON.stringify(ans)); } catch {} render(); };
function board(fen) {
  const rows = fen.split(' ')[0].split('/'); const black = fen.split(' ')[1] === 'b';
  const cells = [];
  rows.forEach((r, y) => { let x = 0; for (const ch of r) { if (/\\d/.test(ch)) { for (let k = 0; k < +ch; k++) cells.push([y, x++, '']); } else cells.push([y, x++, ch]); } });
  const ord = black ? cells.slice().reverse() : cells;
  return '<div class="board" aria-label="' + esc(fen) + '">' + ord.map(([y, x, ch]) => '<span class="' + ((x + y) % 2 ? 'd' : 'l') + (ch && ch === ch.toUpperCase() ? ' w' : '') + '">' + (ch ? G[ch.toUpperCase()] : '') + '</span>').join('') + '</div>';
}
function card(it, i) {
  const a = ans[it.id] || {};
  const side = it.fen.split(' ')[1] === 'w' ? 'White' : 'Black';
  const why = it.label === 'critical' ? 'Second best is ' + Math.round(it.gap) + ' points worse.'
    : it.close + ' of ' + it.n + ' moves within 6 of the best; ' + it.big + ' lose more than 20; pass test ' + (it.pass === null ? 'n/a (in check)' : Math.round(it.pass)) + '.';
  return '<article class="' + (a.v ? 'done' : '') + '" id="c' + i + '">' +
    '<div class="top"><span>' + (i + 1) + '. ' + (it.tag ? '<b>' + esc(it.tag) + '</b> · ' : '') + side + ' to move</span><span class="lab ' + it.label + '">' + it.label + '</span></div>' +
    board(it.fen) +
    '<p class="why">' + esc(why) + (it.threat && it.pass !== null && it.pass > 12 ? ' If passed, the opponent plays ' + esc(it.threat) + '.' : '') + (it.old !== 'new' ? ' Old label: ' + esc(it.old) + '.' : '') + '</p>' +
    it.top.map(([s, l]) => '<div class="mv"><span>' + esc(s) + '</span><i style="width:' + Math.max(2, 100 - l) + '%"></i><span>' + (l < 0.5 ? 'best' : '−' + Math.round(l)) + '</span></div>').join('') +
    '<p class="why"><a href="' + esc(it.url) + '">Open on Lichess</a></p>' +
    '<div class="pick">' + ['agree', 'calm', 'sharp', 'critical'].filter(v => v !== it.label).map(v => '<button data-i="' + i + '" data-v="' + v + '" class="' + (a.v === v ? 'on' : '') + '">' + (v === 'agree' ? 'Agree' : 'Should be ' + v) + '</button>').join('') + '</div>' +
    '<input type="text" id="n' + i + '" data-i="' + i + '" placeholder="Note (optional)" value="' + esc(a.note || '') + '">' +
    '</article>';
}
function render() {
  const list = document.getElementById('list');
  list.innerHTML = ITEMS.map(card).join('');
  const done = ITEMS.filter(it => ans[it.id] && ans[it.id].v).length;
  document.getElementById('count').textContent = done + ' of ' + ITEMS.length + ' reviewed';
  document.getElementById('out').value = JSON.stringify(ITEMS.filter(it => ans[it.id]).map(it => ({ id: it.id, tag: it.tag || undefined, label: it.label, verdict: ans[it.id].v || null, note: ans[it.id].note || undefined })));
}
document.getElementById('list').addEventListener('click', e => {
  const b = e.target.closest('button[data-v]'); if (!b) return;
  const it = ITEMS[+b.dataset.i]; const a = ans[it.id] || {};
  a.v = a.v === b.dataset.v ? undefined : b.dataset.v; ans[it.id] = a; save();
});
document.getElementById('list').addEventListener('change', e => {
  const t = e.target; if (!t.matches('input[data-i]')) return;
  const it = ITEMS[+t.dataset.i]; const a = ans[it.id] || {}; a.note = t.value; ans[it.id] = a; save();
});
document.getElementById('copy').addEventListener('click', async () => {
  const msg = document.getElementById('msg');
  try { await navigator.clipboard.writeText(document.getElementById('out').value); msg.textContent = 'Copied.'; }
  catch { msg.textContent = 'Copy is blocked here: select the text at the bottom and copy it.'; }
});
render();
}
</script>
</body></html>`;
writeFileSync(out, html);
console.log(`${items.length} positions written to ${out} (fixtures ${fixed.length}); usable: ${JSON.stringify(counts)} of ${total} analysed`);
