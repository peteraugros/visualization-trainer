// Validates Chess Visualization Course exercises extracted from the book PDF
// (see the extractor notes in the README): replays every move with chessops and
// checks the result against the answer key's diagram and the book's ply count.
// Usage: npx tsx scripts/import-cvc.ts <raw.json> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseFen, makeFen, makeBoardFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';

const [, , inPath, outPath] = process.argv;
const raw = JSON.parse(readFileSync(inPath, 'utf8'));

function castling(board: string): string {
  const rows = board.split('/').map(r => r.replace(/\d/g, d => '.'.repeat(+d)));
  const at = (sq: string) => rows[8 - +sq[1]]['abcdefgh'.indexOf(sq[0])];
  let c = '';
  if (at('e1') === 'K') { if (at('h1') === 'R') c += 'K'; if (at('a1') === 'R') c += 'Q'; }
  if (at('e8') === 'k') { if (at('h8') === 'r') c += 'k'; if (at('a8') === 'r') c += 'q'; }
  return c || '-';
}

function clean(text: string) {
  return text.replace(/-\n(?=[a-z])/g, '').replace(/\n/g, ' ').replace(/\s+/g, ' ').replace(/\.\.\./g, '…').trim();
}

type Out = { num: number; ok: boolean; reason?: string; [k: string]: unknown };
const results: Out[] = [];

for (const [k, ex] of Object.entries<any>(raw.exercises)) {
  const num = +k;
  const ans = raw.answers[k];
  const text = clean(ex.text);
  const body = text.replace(/^\d+\.\s*/, '').replace(/(after the moves? )+/g, 'after the moves ');
  // Find the move sequence directly: the first run of tokens that plays legally from the diagram.
  // Works for every phrasing ("Visualize the position after the moves …", "How does White mate after …", "After 17 exf5 …").
  // Search only the prompt, not the footnotes: it ends at the first "?" that is followed by a footnote or the end.
  // Book 2 also follows some questions with a pointer sentence ("See the last footnote for a hint.", "Consider both 26…Ke8 and 26…Ke6.").
  const qEndM = [...body.matchAll(/\?(?=\s*(?:\d{1,2}\s|$|See the last footnote|Consider both))/g)][0];
  const region = qEndM ? body.slice(0, qEndM.index! + 1) : body;
  const toks = [...region.matchAll(/\S+/g)].map(t => ({ s: t[0], i: t.index! }));
  const moveNo = (t: string) => /^\d+(…|\.\.\.)?$/.test(t);
  let run: { from: number; to: number; san: string[]; uci: string[]; fens: string[]; firstMoveNo: number; black: boolean; fen: string } | null = null;
  let err = '';
  for (let i = 0; i < toks.length; i++) {
    const t0 = toks[i].s.replace(/^\(/, '');
    const mm = t0.match(/^(\d+)(…)?(\S*)$/);
    if (!mm || +mm[1] < 1 || +mm[1] > 150) continue;
    const black = !!mm[2];
    const ep = body.match(/just played (?:\d+…)?([a-h])([27])-\1([45])/);
    const epSq = ep ? ep[1] + (ep[2] === '7' ? '6' : '3') : '-';
    const fen = `${ex.board} ${black ? 'b' : 'w'} ${castling(ex.board)} ${epSq} 0 1`;
    const setup = parseFen(fen); if (setup.isErr) { err = 'bad diagram'; break; }
    const p0 = Chess.fromSetup(setup.value);
    if (p0.isErr) { err = `illegal diagram (${p0.error.message})`; continue; }
    const pos = p0.value.clone();
    const san: string[] = [], uci: string[] = [], fens: string[] = [];
    let j = i, last = i;
    const first = mm[3] ? [mm[3]] : [];
    for (; j < toks.length; j++) {
      let t = j === i ? (first[0] ?? '') : toks[j].s;
      if (j === i && !t) continue;
      const endHere = /[?]$/.test(t) || /\.$/.test(t) && !/e\.p\.$/.test(t);
      t = t.replace(/[,;:?)]+$/, '').replace(/\.$/, '').replace(/e\.p$/, '').replace(/0-0-0/, 'O-O-O').replace(/0-0/, 'O-O');
      if (j > i && moveNo(t)) { if (endHere) break; continue; }
      const m2 = t.match(/^(\d+)…(\S+)$/); if (m2) t = m2[2];
      let mv = parseSan(pos, t);
      for (let cut = 1; !mv && cut <= 2 && /\d$/.test(t); cut++) mv = parseSan(pos, t.slice(0, -cut));
      // Book 2 marks some moves with a superscript R (a pointer to a preparatory position), sometimes next to footnote digits.
      if (!mv && /R\d{0,2}$/.test(t)) {
        const noR = t.replace(/R(?=\d{0,2}$)/, '');
        for (const c of [noR, noR.replace(/\d$/, ''), noR.replace(/\d\d$/, '')]) { if (!mv && c && c !== t) mv = parseSan(pos, c); }
      }
      if (!mv) break;
      san.push(makeSan(pos, mv)); uci.push(makeUci(mv)); pos.play(mv); fens.push(makeFen(pos.toSetup()));
      last = j;
      if (endHere) break;
    }
    // Keep the longest run: a single move mentioned in passing ("Can White play 35 Qf8+?") isn't the exercise.
    if (san.length >= 1 && (!run || san.length > run.san.length)) run = { from: i, to: last, san, uci, fens, firstMoveNo: +mm[1], black, fen };
  }
  if (!run) { results.push({ num, ok: false, reason: err || 'no move list', body }); continue; }
  // The prompt as written, up to the first "?" after the moves; footnote numbers dropped from the moves.
  const afterRun = toks[run.to].i + toks[run.to].s.length;
  const q = body.indexOf('?', toks[run.from].i);
  const promptEnd = q >= 0 ? q + 1 : afterRun;
  let prompt = body.slice(0, promptEnd);
  const notes = body.slice(promptEnd).trim();
  {
    let k = 0; const parts: string[] = []; let cursor = 0;
    for (let j = run.from; j <= run.to; j++) {
      const t = toks[j];
      parts.push(prompt.slice(cursor, t.i));
      const mm = t.s.match(/^(\(?)(\d+…?)?(.*?)([,;:.?)]*)$/)!;
      const isNum = /^\d+…?$/.test(t.s.replace(/[.?,]$/, ''));
      parts.push(isNum ? t.s : `${mm[1]}${mm[2] ?? ''}${run.san[k++] ?? mm[3]}${mm[4]}`);
      cursor = t.i + t.s.length;
    }
    parts.push(prompt.slice(cursor));
    prompt = parts.join('');
  }
  const { san, uci, fens, firstMoveNo, fen } = run;
  const blackFirst = run.black;
  const pos = Chess.fromSetup(parseFen(fens[fens.length - 1]).unwrap()).unwrap();
  const endBoard = makeBoardFen(pos.board);
  const answer = clean(ans?.text ?? '').replace(/^\d+\.\s*/, '').replace(/\s*APPENDIX 1\..*$/s, '');
  // For "how does White mate / win" questions the answer key's diagram shows the position after
  // the solution. Find the solution moves in the answer text and play them too.
  const solution: { san: string[]; uci: string[]; fens: string[] } = { san: [], uci: [], fens: [] };
  let keyMatch: boolean | null = ans?.board ? ans.board === endBoard : null;
  {
    // The answer's own moves, if any (e.g. "White mates in two with 34 e8=N+ Rxe8 35 Rxd7, mate").
    const atoks = answer.replace(/\((?:1-0|0-1|½-½|1\/2-1\/2)[^)]*\)/g, ' ').replace(/(\d+)…/g, '$1… ').replace(/[(),;:]/g, ' ').split(/\s+/).filter(Boolean);
    let best: typeof solution | null = null;
    for (let i = 0; i < atoks.length; i++) {
      const mm = atoks[i].match(/^(\d+)(…)?$/);
      if (!mm || (!!mm[2]) !== (pos.turn === 'black')) continue;
      const p = pos.clone(); const sol = { san: [] as string[], uci: [] as string[], fens: [] as string[] };
      for (let j = i + 1; j < atoks.length; j++) {
        let t = atoks[j].replace(/[.,!?]+$/, '');
        if (/^\d+…?$/.test(t)) continue;
        let mv = parseSan(p, t);
        for (let cut = 1; !mv && cut <= 2 && /\d$/.test(t); cut++) mv = parseSan(p, t.slice(0, -cut));
        if (!mv) break;
        sol.san.push(makeSan(p, mv)); sol.uci.push(makeUci(mv)); p.play(mv); sol.fens.push(makeFen(p.toSetup()));
        if (keyMatch === false && makeBoardFen(p.board) === ans.board) { keyMatch = true; break; }
      }
      if (sol.san.length && (!best || sol.san.length > best.san.length)) best = sol;
    }
    if (best) Object.assign(solution, best);
  }
  if (keyMatch === false) {
    const toks = answer.replace(/(\d+)…/g, '$1… ').replace(/[(),;:]/g, ' ').split(/\s+/).filter(Boolean);
    for (let i = 0; i < toks.length && keyMatch === false; i++) {
      if (!/^\d+…?$/.test(toks[i])) continue;
      const p = pos.clone(); const sol = { san: [] as string[], uci: [] as string[], fens: [] as string[] };
      for (let j = i; j < toks.length; j++) {
        let t = toks[j].replace(/[.,]$/, '');
        if (/^\d+…?$/.test(t)) continue;
        if (t === 'mate' || t === 'mate.') break;
        let mv = parseSan(p, t);
        for (let cut = 1; !mv && cut <= 2 && /\d$/.test(t); cut++) mv = parseSan(p, t.slice(0, -cut));
        if (!mv) break;
        sol.san.push(makeSan(p, mv)); sol.uci.push(makeUci(mv)); p.play(mv); sol.fens.push(makeFen(p.toSetup()));
        if (makeBoardFen(p.board) === ans.board) { keyMatch = true; Object.assign(solution, sol); break; }
      }
    }
  }
  const total = san.length + solution.san.length;
  const plyMatch = ex.ply ? [san.length, total].includes(ex.ply) || (ex.ply >= 12 && total >= 12) : null;
  // Ply counts are only a warning: the book counts some answers inside the ply total and a few are off by one.
  const reasons = [keyMatch === false && 'final position differs from answer key'].filter(Boolean);
  results.push({
    num, ok: reasons.length === 0, reason: reasons.join('; ') || undefined,
    page: ex.page, ply: ex.ply, eco: ex.eco, startFen: fen, firstMoveNo, turn: blackFirst ? 'black' : 'white',
    prompt, notes, answer, line: { san, uci, fens }, solution, keyMatch, plyMatch,
  });
}

results.sort((a, b) => a.num - b.num);
const ok = results.filter(r => r.ok);
const byReason: Record<string, number> = {};
for (const r of results.filter(r => !r.ok)) {
  const key = String(r.reason).replace(/"[^"]*"/, '"…"').replace(/after \d+ ply/, 'after N ply').replace(/ply \d+ vs book \d+/, 'ply mismatch');
  byReason[key] = (byReason[key] ?? 0) + 1;
}
writeFileSync(outPath, JSON.stringify(results, null, 1));
console.log(`${ok.length} / ${results.length} fully verified`);
console.log(byReason);
