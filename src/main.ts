import { createBoard, readFen, pieceSvg, type Key, type Piece, type Role, type Color, type DrawShape } from './board';
import './style.css';
import data from './exercises.json';
import copData from './cop.json';
import book from '@cvc-book';
import { formatLine, finalQuestions, playLine, posFromFen, type Q, type Line } from './chesslogic';
import { analyse, warmEngine, winPct, type Eval } from './engine';
import { callVerdict, LABEL_NAME, type CopLabel } from './explain';
import { materialChange, lineFromSans, reviewCop, scoreShape, forcingReport, COP_TEST, CLOSE, BLUNDER, headline, onlyMove, firstProblem, whySentence, sequenceResult, type ScoredMove, type Part } from './explain';
import assessmentData from './assessment.json';
import * as R from './research';
import * as Lib from './library';
import { trainingPools, trainingCandidates, type AssessForms } from './pools';
import { followQuestions } from './questions';
import { runStep, MEANING, pathBar, bindPath, type Ctx as LearnCtx, type LearnState, type Twin } from './learn';
import twinData from './twins.json';
import { runForkLesson, cleanupLesson } from './lesson-fork';

type Base = { id: string; gameUrl: string; lichessRating: number; startFen: string; turn: Color; pieces: number; rating: number };
// cut: how many plies of the line are shown (the rest, the mate, is for the student to find).
type FollowEx = Base & { type: 'follow'; line: Line; cut?: number; questions: Q[]; daily?: string };
type BranchEx = Base & { type: 'branch'; main: Line; side: Line; branchPly: number; questions: Q[] };
type RecallEx = Base & { type: 'recall' };
// moves: [uci, san, centipawns for the side to move, win-chance loss vs best]
// label3 (src/labels.ts): calm -> 'play', sharp -> 'sharp', critical -> 'calculate'.
// pass: points the opponent would gain if you could skip your move (null when in check);
// threat: the opponent's best move in that case. stable: same label at two search depths.
type CopEx = Base & { type: 'cop'; label: CopLabel; kind?: 'attack' | 'defend' | 'quiet'; checks: number; captures: number; moves: [string, string, number, number][]; line?: { uci: string[]; san: string[] };
  label3?: 'calm' | 'sharp' | 'critical'; pass?: number | null; threat?: string | null; stable?: boolean };
type Ex = FollowEx | BranchEx | RecallEx | CopEx;
// Only analysed positions (label3 set by scripts/apply-cop-labels.ts) whose label holds at
// two search depths are used; the older two-way labels are never served.
const COP = (copData as unknown as CopEx[]).filter(e => e.label3 !== undefined && e.stable !== false);
// Quiet positions were all built with one rating, so rated picks could never
// tell them apart. Rate them by how tempting they are to over-calculate: the
// more checks and captures on offer, the harder it is to just play.
for (const e of COP) {
  if (e.kind === 'quiet') {
    const lr = (e as unknown as { lichessRating?: number }).lichessRating ?? 1500;
    e.rating = Math.round(Math.max(800, Math.min(1750, 950 + 45 * (e.checks + e.captures) + 0.15 * (lr - 1500))));
  }
}

const DB = data as unknown as { follow: FollowEx[]; branch: BranchEx[]; recall: RecallEx[] };

// Beta study assessment forms (src/assessment.json, scripts/build-assessment.py). Their
// exercises are taken out of every training pool, so assessment items are always unseen.
type FormId = 'A' | 'B';
const ASSESS = assessmentData as AssessForms;
const ASSESS_ITEMS = new Map<string, FollowEx | BranchEx>([...DB.follow, ...DB.branch].map(e => [e.id, e]));
Object.assign(DB, trainingPools(DB as unknown as Record<string, { id: string }[]>, ASSESS));

// ---------- saved progress ----------
type Result = { t: number; type: string; id: string; score: number; delta: number; rated: boolean };
type Store = { readAloud?: boolean; learn?: LearnState; rating: number; ratedCount: number; mode: 'training' | 'rated'; source: 'lichess' | 'cvc'; cvc: Record<number, number>; cvc2?: Record<number, number>; cvcBook?: number; history: Result[]; daily: Record<string, { score: number; total: number; secs: number }> };
const KEY = 'vt-progress-v1';
const store: Store = Object.assign(
  { rating: 1200, ratedCount: 0, mode: 'training', source: 'lichess', cvc: {}, history: [], daily: {} },
  (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })(),
);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage unavailable */ } };

// ---------- board ----------
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const panel = $('#panel');
const note = $('#boardnote');
let onSquare: ((k: Key) => void) | null = null;
// Clicks are ignored unless onSquare is set.
const cg = createBoard($('#board'), { onSelect: k => onSquare?.(k) });

function showFen(fen: string, orientation: Color, lastMove?: [Key, Key]) {
  onSquare = null;
  cg.set({ fen, orientation, lastMove, check: false, movable: { color: undefined, dests: new Map() }, draggable: { enabled: false }, selectable: { enabled: false } });
  cg.setAutoShapes([]);
}
function blankBoard(orientation: Color, click: (k: Key) => void) {
  onSquare = click;
  cg.set({ fen: '8/8/8/8/8/8/8/8', orientation, lastMove: undefined, check: false });
  cg.setAutoShapes([]);
}
const circle = (k: Key, brush: DrawShape['brush']): DrawShape => ({ orig: k, brush });

// ---------- helpers ----------
const ctl = $('#boardctl');
// Every new screen clears the strip under the board and the result-scroll mode.
const h = (html: string) => {
  ctl.innerHTML = ''; note.after(ctl); // the strip goes back under the board, empty
  panel.innerHTML = html; panel.classList.remove('scroll'); panel.style.maxHeight = '';
  document.body.classList.remove('ctl-on', 'side');
};
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const toMove = (c: Color) => (c === 'white' ? 'White' : 'Black') + ' to move';
const isRated = () => store.mode === 'rated';
// A retry repeats an exercise you've already seen, so it never changes the rating.
let retrying = false;
const counts = () => isRated() && !retrying;
const modeTag = () => (retrying ? ' · retry, unrated' : isRated() ? '' : ' · training mode');
function ratingLine(delta: number, training: string) {
  if (retrying) return 'Retry: unrated';
  return isRated() ? `Rating ${delta >= 0 ? '+' : ''}${delta} → <b>${store.rating}</b>` : training;
}
function retry(run: () => void) {
  timers.splice(0).forEach(t => clearInterval(t));
  retrying = true;
  note.textContent = '';
  run();
}
const retryBtn = '<button class="ghost" id="retry">Try again (unrated)</button>';

function elo(exRating: number, score: number) {
  const expected = 1 / (1 + Math.pow(10, (exRating - store.rating) / 400));
  const k = store.ratedCount < 20 ? 40 : 24;
  return Math.round(k * (score - expected));
}
// Research events (beta participants only; see research.ts). exStart is set when an
// exercise starts, so a finish can report its time when the caller doesn't.
let exStart = 0;
const modeOf = (ex: Ex) => ((ex as FollowEx).daily ? 'daily' : ex.type);
function startEx(ex: Ex) {
  exStart = Date.now();
  if (import.meta.env.DEV) (window as unknown as { __vtEx?: string }).__vtEx = ex.id; // browser tests (dev server only)
  R.track('start', { mode: modeOf(ex), id: ex.id, rating: ex.rating, rated: counts(), retry: retrying });
}
function record(ex: Ex, score: number, unrated = false, extra: Record<string, unknown> = {}): number {
  const ratingBefore = store.rating;
  let delta = 0;
  if (counts() && !unrated) {
    delta = elo(ex.rating, score);
    store.rating += delta;
    store.ratedCount++;
  }
  store.history.unshift({ t: Date.now(), type: ex.type, id: ex.id, score, delta, rated: counts() && !unrated });
  store.history = store.history.slice(0, 200);
  save();
  renderHeader();
  R.track('finish', { mode: modeOf(ex), id: ex.id, score, rated: counts() && !unrated, retry: retrying,
    rating_before: ratingBefore, rating_after: store.rating, secs: exStart ? Math.round((Date.now() - exStart) / 1000) : null,
    ...extra, assisted: !!extra.assisted || retrying });
  return delta;
}
// Browser tests only (dev server): ?ex=<id> always serves that exercise when it is in the pool.
const FORCE = import.meta.env.DEV ? new URLSearchParams(location.search).get('ex') : null;
function pick<T extends Ex>(pool: T[]): T {
  const forced = FORCE ? pool.find(e => e.id === FORCE) : undefined;
  if (forced) return forced;
  const recent = new Set(store.history.slice(0, 60).map(r => r.id));
  let cands: T[];
  if (isRated()) {
    cands = pool.filter(e => !recent.has(e.id));
    if (!cands.length) cands = pool;
    cands = [...cands].sort((a, b) => Math.abs(a.rating - store.rating) - Math.abs(b.rating - store.rating)).slice(0, 12);
  } else cands = trainingCandidates(pool, store.rating, recent); // B12: near or below your level
  return cands[Math.floor(Math.random() * cands.length)];
}

// Calculate or Play: decide the answer first, then pick by rating within that
// kind. The odds lean gently toward whichever answer has come up less in the
// last eight, so long runs are rare but the next answer is never certain
// (always between 20% and 80%).
const copRecent: CopEx['label'][] = [];
function pickCop(): CopEx {
  const forced = FORCE ? COP.find(e => e.id === FORCE) : undefined;
  if (forced) return forced;
  // Calm, sharp and critical in roughly equal measure, leaning away from whichever came
  // up most in the last nine, so the next answer is never certain.
  const recent = copRecent.slice(-9);
  const labels = (['play', 'sharp', 'calculate'] as CopLabel[]).filter(l => COP.some(e => e.label === l));
  const w = labels.map(l => 1 / (1 + recent.filter(x => x === l).length));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  const label = labels[w.findIndex(x => (r -= x) < 0)] ?? labels[0];
  let pool = COP.filter(e => e.label === label);
  if (label === 'calculate') {
    const kind = Math.random() < 0.5 ? 'attack' : 'defend';
    const k = pool.filter(e => e.kind === kind);
    if (k.length) pool = k;
  }
  const ex = pick(pool);
  copRecent.push(ex.label);
  return ex;
}

// ---------- header ----------
function renderHeader() {
  $('#source').hidden = false;
  document.querySelectorAll<HTMLButtonElement>('#source button').forEach(b => b.classList.toggle('on', b.dataset.src === store.source));
  document.querySelectorAll<HTMLButtonElement>('#nav button').forEach(b => { b.hidden = !!b.dataset.only && b.dataset.only !== store.source; });
  const credit = $('#credit');
  credit.hidden = store.source !== 'cvc' || !HAS_CVC();
  credit.textContent = !credit.hidden ? `Course exercises: ${BOOK.title}. ${BOOK.credit}` : '';
  $('#rating').innerHTML = `<span>${store.rating}</span><small>${store.ratedCount < 20 ? 'provisional' : 'rating'}</small>`;
  document.querySelectorAll<HTMLButtonElement>('#mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === store.mode));
}
document.querySelectorAll<HTMLButtonElement>('#mode button').forEach(b =>
  b.addEventListener('click', () => { store.mode = b.dataset.mode as Store['mode']; save(); renderHeader(); go(current); }),
);
document.querySelectorAll<HTMLButtonElement>('#source button').forEach(b =>
  b.addEventListener('click', () => { store.source = b.dataset.src as Store['source']; save(); renderHeader(); go(store.source === 'cvc' ? 'course' : 'follow'); }),
);
let current = 'follow';
const timers: number[] = [];
document.querySelectorAll<HTMLButtonElement>('#nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.view!)));
// Bumped whenever a new exercise or view starts; async work (engine analysis,
// key handlers) checks it so it can never act on a later exercise.
let viewGen = 0;
function go(view: string) {
  viewGen++;
  cleanupLesson();
  if (store.source === 'cvc' && !['course', 'profile'].includes(view)) view = 'course';
  if (store.source === 'lichess' && view === 'course') view = 'follow';
  current = view;
  retrying = false;
  timers.splice(0).forEach(t => clearInterval(t));
  document.querySelectorAll<HTMLButtonElement>('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  note.textContent = '';
  if (view === 'follow') runLines(pick(DB.follow));
  else if (view === 'branch') runLines(pick(DB.branch));
  else if (view === 'recall') runRecall(pick(DB.recall));
  else if (view === 'cop') runLearn();
  else if (view === 'daily') runDaily();
  else if (view === 'course') runCourse();
  else runProfile();
}

// ---------- follow the moves & branches ----------
function linesHtml(ex: FollowEx | BranchEx) {
  if (ex.type === 'follow') return `<div class="moves">${esc(formatLine(ex.line.san.slice(0, ex.cut ?? ex.line.san.length), ex.turn))}${ex.cut ? ' …' : ''}</div>`;
  return `<div class="moves"><span class="lbl">Main line</span>${esc(formatLine(ex.main.san, ex.turn))}</div>
    <div class="moves side"><span class="lbl">Side line · instead of ${esc(formatLine(ex.main.san.slice(ex.branchPly, ex.branchPly + 1), ex.turn, ex.branchPly))}</span>${esc(formatLine(ex.side.san.slice(ex.branchPly), ex.turn, ex.branchPly))}</div>
    <p class="hint">The side line starts from the same position, after ${esc(formatLine(ex.main.san.slice(0, 1), ex.turn))}. Keep both lines separate in your head.</p>`;
}

function runLines(ex: FollowEx | BranchEx, onDone?: (score: number, total: number, secs: number) => void, assess?: { label: string }) {
  const title = assess ? assess.label : ex.daily ? `Daily challenge · ${ex.daily}` : ex.type === 'follow' ? 'Follow the moves' : 'Branches';
  if (!assess) startEx(ex);
  showFen(ex.startFen, ex.turn);
  note.textContent = `${toMove(ex.turn)} · starting position`;
  const t0 = Date.now();
  h(`<h2>${title}</h2>
    <p class="meta">${assess ? `${ex.type === 'follow' ? 'Follow the moves' : 'Branches'} · no hints in the assessment` : `Exercise rating ${ex.rating}${modeTag()}`} · ${toMove(ex.turn)}</p>
    <p class="instr">Study the position. Read the moves below and play them out <b>in your head</b>. The board won't move. The moves disappear when the questions start.</p>
    ${linesHtml(ex)}${ex.type === 'follow' && ex.cut ? '<p class="hint">The line stops before the end: you will be asked to find the finish.</p>' : ''}
    <button class="primary" id="go">I've got it. Ask me</button>`);
  $('#go').onclick = () => ask(0, 0, false);
  let showedMoves = false; // Training hint: the moves were shown again during the questions

  function ask(i: number, correct: number, peeked: boolean) {
    if (i >= ex.questions.length) return finish(correct, peeked || showedMoves);
    const q = ex.questions[i];
    const hints = isRated() || assess ? '' : `<button class="ghost" id="peek">Peek at the starting position</button>${showedMoves ? '' : '<button class="ghost" id="showmoves">Show the moves (hint)</button>'}`;
    // The moves are hidden during the questions, so they have to be seen, not read.
    const head = `<h2>${title}</h2><p class="meta">Question ${i + 1} of ${ex.questions.length}</p><div id="mvs">${showedMoves ? linesHtml(ex) : ''}</div><p class="q">${esc(q.prompt)}</p>`;
    const peekBtn = hints;
    const next = (ok: boolean) => {
      // The assessment gives no feedback until the whole form is done.
      const ans = q.kind === 'square' && q.answers && q.answers.length > 1 ? q.answers.join(' or ') : q.answer;
      $('#fb').innerHTML = assess ? '<span class="meta">Answer recorded.</span>' : ok ? '<span class="ok">Correct</span>' : `<span class="bad">Not quite: the answer is ${esc(ans)}</span>`;
      const btn = document.createElement('button');
      btn.className = 'primary'; btn.textContent = i + 1 < ex.questions.length ? 'Next question' : 'See results';
      btn.onclick = () => ask(i + 1, correct + (ok ? 1 : 0), peeked);
      $('#fb').appendChild(btn);
    };
    if (q.kind === 'square') {
      h(`${head}<p class="instr">Click the square on the board.</p><div id="fb"></div>${peekBtn}`);
      note.textContent = 'Answer board: click a square';
      let answered = false;
      blankBoard(ex.turn, k => {
        if (answered) return; answered = true; onSquare = null;
        const right = (q.answers ?? [q.answer]) as Key[];
        const ok = right.includes(k);
        cg.setAutoShapes(assess ? [circle(k, 'blue')] : ok ? [circle(k, 'green')] : [circle(k, 'red'), ...right.map(r => circle(r, 'green'))]);
        next(ok);
      });
    } else {
      h(`${head}<div class="choices">${q.options.map(o => `<button data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div><div id="fb"></div>${peekBtn}`);
      blankBoard(ex.turn, () => {});
      panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(b => (b.onclick = () => {
        panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => {
          x.disabled = true;
          if (x.dataset.o === q.answer && !assess) x.classList.add('right');
        });
        const ok = b.dataset.o === q.answer;
        if (assess) b.classList.add('chosen'); else if (!ok) b.classList.add('wrong');
        next(ok);
      }));
    }
    const sm = document.getElementById('showmoves');
    if (sm) sm.onclick = () => { showedMoves = true; $('#mvs').innerHTML = linesHtml(ex); sm.remove(); };
    const pk = document.getElementById('peek');
    if (pk) pk.onclick = () => {
      peeked = true;
      const saved = onSquare;
      showFen(ex.startFen, ex.turn);
      note.textContent = 'Peeking (training only)';
      pk.textContent = 'Hide it again';
      const hide = () => { blankBoard(ex.turn, saved ?? (() => {})); note.textContent = 'Answer board'; pk.remove(); };
      pk.onclick = hide;
      // A click on the board while peeking hides the position and is taken as the answer.
      if (saved) onSquare = k => { hide(); saved(k); };
    };
  }

  function finish(correct: number, peeked: boolean) {
    const total = ex.questions.length;
    const secs = Math.round((Date.now() - t0) / 1000);
    const score = correct / total;
    if (assess) { onDone?.(correct, total, secs); return; } // the assessment keeps its own record
    const delta = record(ex, score, false, { secs, assisted: peeked, show_moves: showedMoves });
    if (!retrying) onDone?.(correct, total, secs);
    const lines: [string, Line][] = ex.type === 'follow' ? [['the line', ex.line]] : [['the main line', ex.main], ['the side line', ex.side]];
    h(`<h2>${title}</h2>
      <div class="result"><div class="big">${correct} / ${total}</div>
      <div>${ratingLine(delta, peeked ? 'Training (you used a hint, that\'s fine here)' : 'Training: switch to Rated to count it')}</div>
      <div class="meta">${secs} s</div></div>
      ${ex.daily ? `<button class="ghost" id="share">Copy my result</button>` : ''}
      <p class="instr">Now watch it on the board:</p>
      <div class="replay">${lines.map(([n], j) => `<button data-l="${j}">Replay ${n}</button>`).join('')}</div>
      <div class="stepper"><button id="prev">◀</button><span id="mv"></span><button id="nxt">▶</button></div>
      <p class="meta">From <a href="${ex.gameUrl}" target="_blank" rel="noopener">this Lichess game</a>.</p>
      <button class="primary" id="again">${ex.daily ? 'Train some more' : 'Next exercise'}</button>${retryBtn}`);
    reportButton(modeOf(ex), ex.id);
    let L = lines[0][1]; let ply = -1;
    const show = () => {
      const mv = document.getElementById('mv'); if (!mv) return;
      note.textContent = `Replay: ${L === lines[0][1] ? lines[0][0] : lines[1][0]}`;
      if (ply < 0) { showFen(ex.startFen, ex.turn); mv.textContent = 'Start'; return; }
      const u = L.uci[ply];
      showFen(L.fens[ply], ex.turn, [u.slice(0, 2) as Key, u.slice(2, 4) as Key]);
      mv.textContent = formatLine([L.san[ply]], ex.turn, ply);
    };
    const play = () => { timers.splice(0).forEach(t => clearInterval(t)); ply = -1; show(); const iv = window.setInterval(() => { if (ply >= L.san.length - 1) return clearInterval(iv); ply++; show(); }, 900); timers.push(iv); };
    panel.querySelectorAll<HTMLButtonElement>('.replay button').forEach(b => (b.onclick = () => { L = lines[+b.dataset.l!][1]; play(); }));
    $('#prev').onclick = () => { ply = Math.max(-1, ply - 1); show(); };
    $('#nxt').onclick = () => { ply = Math.min(L.san.length - 1, ply + 1); show(); };
    $('#again').onclick = () => go(ex.daily ? 'follow' : current);
    $('#retry').onclick = () => retry(() => runLines(ex, onDone));
    const sh = document.getElementById('share');
    if (sh) sh.onclick = () => {
      const marks = ex.questions.map((_, j) => (j < correct ? '🟩' : '⬜')).join('');
      navigator.clipboard?.writeText(`Visualization Daily ${ex.daily}\n${correct}/${total} ${marks} in ${secs}s`)
        .then(() => { sh.textContent = 'Copied'; }, () => { sh.textContent = "Couldn't copy here"; });
    };
    play();
  }
}

// ---------- rebuild the position ----------
const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
function runRecall(ex: RecallEx) {
  startEx(ex);
  const target = readFen(ex.startFen);
  const studySecs = Math.max(8, Math.min(35, Math.round(ex.pieces * 2.5)));
  showFen(ex.startFen, ex.turn);
  note.textContent = `${toMove(ex.turn)} · memorize it`;
  h(`<h2>Rebuild the position</h2>
    <p class="meta">Exercise rating ${ex.rating} · ${ex.pieces} pieces${modeTag()}</p>
    <p class="instr">Memorize where every piece is. When time runs out (or you click Ready) the board clears and you put the pieces back.</p>
    <div class="timer"><div id="bar"></div></div>
    <button class="primary" id="ready">Ready</button>`);
  const t0 = Date.now();
  const iv = window.setInterval(() => {
    const f = (Date.now() - t0) / 1000 / studySecs;
    const bar = document.getElementById('bar');
    if (!bar) return clearInterval(iv);
    bar.style.width = `${Math.max(0, 100 - f * 100)}%`;
    if (f >= 1) { clearInterval(iv); build(); }
  }, 100);
  timers.push(iv);
  $('#ready').onclick = () => { clearInterval(iv); build(); };

  function build() {
    let sel: Piece | 'erase' = { role: 'king', color: 'white' };
    const pal = (c: Color) => ROLES.map(r => `<button class="pc" data-c="${c}" data-r="${r}">${pieceSvg({ color: c, role: r })}</button>`).join('');
    h(`<h2>Rebuild the position</h2>
      <p class="instr">Pick a piece, then click squares to place it. Click a square again to remove it.</p>
      <div class="palette">${pal('white')}</div><div class="palette">${pal('black')}<button class="pc erase" data-e="1">✕</button></div>
      <button class="primary" id="check">Check my board</button>`);
    const mark = () => panel.querySelectorAll<HTMLButtonElement>('.pc').forEach(b =>
      b.classList.toggle('on', sel === 'erase' ? !!b.dataset.e : b.dataset.c === sel.color && b.dataset.r === sel.role));
    panel.querySelectorAll<HTMLButtonElement>('.pc').forEach(b => (b.onclick = () => {
      sel = b.dataset.e ? 'erase' : { color: b.dataset.c as Color, role: b.dataset.r as Role };
      mark();
    }));
    mark();
    note.textContent = 'Put the pieces back';
    blankBoard(ex.turn, k => {
      const cur = cg.state.pieces.get(k);
      const same = cur && sel !== 'erase' && cur.role === sel.role && cur.color === sel.color;
      cg.setPieces(new Map([[k, sel === 'erase' || same ? undefined : { ...(sel as Piece) }]]));
    });
    $('#check').onclick = () => {
      onSquare = null;
      const placed = new Map(cg.state.pieces);
      const shapes: DrawShape[] = [];
      let right = 0, extra = 0;
      for (const [k, p] of target) {
        const q = placed.get(k);
        if (q && q.role === p.role && q.color === p.color) { right++; shapes.push(circle(k, 'green')); }
        else shapes.push(circle(k, 'red'));
      }
      for (const [k] of placed) if (!target.has(k)) { extra++; shapes.push(circle(k, 'yellow')); }
      const score = Math.max(0, (right - 0.5 * extra) / target.size);
      const delta = record(ex, score);
      cg.setAutoShapes(shapes);
      h(`<h2>Rebuild the position</h2>
        <div class="result"><div class="big">${right} / ${target.size}</div>
        <div>${extra ? `${extra} extra piece${extra > 1 ? 's' : ''} · ` : ''}${ratingLine(delta, 'Training: switch to Rated to count it')}</div></div>
        <p class="instr"><span class="dot g"></span>right <span class="dot r"></span>missing or wrong <span class="dot y"></span>shouldn't be there</p>
        <div class="replay"><button id="mine">My board</button><button id="real">The real position</button></div>
        <button class="primary" id="again">Next exercise</button>${retryBtn}`);
      reportButton('recall', ex.id);
      $('#mine').onclick = () => { cg.set({ fen: '8/8/8/8/8/8/8/8' }); cg.setPieces(placed); cg.setAutoShapes(shapes); note.textContent = 'Your board'; };
      $('#real').onclick = () => { showFen(ex.startFen, ex.turn); cg.setAutoShapes(shapes); note.textContent = 'The real position'; };
      $('#again').onclick = () => go('recall');
      $('#retry').onclick = () => retry(() => runRecall(ex));
    };
  }
}

// ---------- calculate or play? ----------
const pawns = (cp: number) => Math.abs(cp) >= 9000
  ? (cp > 0 ? `mate in ${10000 - cp}` : `you get mated in ${10000 + cp}`)
  : Math.abs(cp) < 5 ? '0.0' : `${cp >= 0 ? '+' : '−'}${(Math.abs(cp) / 100).toFixed(1)}`;
// "gives +1.2", "forces mate in 3", "allows mate in 2"
const gives = (cp: number) => cp >= 9000 ? `forces mate in ${10000 - cp} (Stockfish)` : cp <= -9000 ? `allows mate in ${10000 + cp} (Stockfish)` : `gives ${pawns(cp)} (engine evaluation)`;
// How good each legal move is, best first: one standout move means calculate, a flat
// top means play. Named only once the player has moved, so it never gives the answer away.
function scoreChart(moves: ScoredMove[], named: boolean, mine?: string) {
  const row = (m: ScoredMove) => `<div class="sc${named && mine === m[0] ? ' mine' : ''}">${named ? `<span class="sn">${esc(m[1])}</span>` : ''}<span class="sb"><i style="width:${Math.max(2, 100 - m[3])}%"></i></span><span class="sv">${m[3] < 0.5 ? 'best' : '−' + Math.round(m[3])}</span></div>`;
  const top = moves.slice(0, 8);
  const extra = named && mine && !top.some(m => m[0] === mine) ? moves.find(m => m[0] === mine) : undefined;
  return `<div class="scores${named ? '' : ' anon'}">${top.map(row).join('')}${extra ? '<div class="meta">…</div>' + row(extra) : ''}
    ${moves.length > top.length ? `<div class="meta">${moves.length - top.length} more move${moves.length - top.length === 1 ? '' : 's'}, all lower</div>` : ''}</div>`;
}
// The pass test, in words: what the opponent would do if you could skip your move.
function passHtml(ex: CopEx) {
  // In an attack, a big number can just mean the opponent would use a free move to
  // defend, so the sentence is only shown where it means a threat (or its absence).
  if (ex.pass === undefined || ex.pass === null || ex.kind === 'attack') return '';
  if (ex.pass <= 12) return `<p class="instr">The pass test: if you could skip your move, your opponent would gain almost nothing. Nothing is threatened.</p>`;
  return `<p class="instr">The pass test: if you could skip your move, your opponent would play${ex.threat ? ` <b>${esc(ex.threat)}</b> and` : ''} gain a lot. That is the threat you had to deal with.</p>`;
}
// ---------- Calculate or Play: the learning path (src/learn.ts) ----------
// Twins are pairs Peter has approved (src/twins.json); none are shown until he has.
let lessonOpened = false; // ?lesson=fork opens the fork lesson once, e.g. from a link a coach sends
const learnCtx: LearnCtx = {
  h, panel, ctl, note, esc,
  show: (fen, o, lm) => showFen(fen, o, lm),
  shapes: s => cg.setAutoShapes(s),
  pool: COP, twins: twinData as unknown as Twin[],
  pick: p => pick(p as CopEx[]),
  state: () => (store.learn ??= { step: 1, last: [], misses: 0, together: 0 }),
  save,
  runTest: () => runCop(pickCop()),
  // The study server accepts a fixed list of event kinds; learning-path events wait for
  // a 'learn' kind there (see BACKLOG.md), so nothing is sent for now.
  track: () => {},
  chart: (m, named, mine) => scoreChart(m, named, mine),
  newView: () => { const g = ++viewGen; return () => g === viewGen; },
  moveInput: (fen, color, after) => cg.set({ fen, turnColor: color,
    movable: { free: false, color, dests: posFromFen(fen).dests(), showDests: true,
      events: { after: (o: Key, d: Key) => { cg.set({ movable: { color: undefined, dests: new Map() }, draggable: { enabled: false }, selectable: { enabled: false } }); after(uciFrom(fen, o, d)); } } },
    draggable: { enabled: true }, selectable: { enabled: true } }),
  runLesson: () => runForkLesson({
    cg, h, note, esc,
    newView: () => { const g = ++viewGen; return () => g === viewGen; },
    back: () => go('cop'),
    readAloud: { get: () => !!store.readAloud, set: v => { store.readAloud = v; save(); } },
  }),
};
function runLearn() {
  if (new URLSearchParams(location.search).get('lesson') === 'fork' && !lessonOpened) { lessonOpened = true; return learnCtx.runLesson(); }
  const forced = FORCE && COP.some(e => e.id === FORCE);
  if (forced) { learnCtx.state().step = 5; return runCop(pickCop()); }
  // Practice leads; the learning steps are optional, inside the "Learn step by step" fold.
  if (import.meta.env.DEV) (window as unknown as { __vtResume?: () => void }).__vtResume = () => runStep(learnCtx); // browser tests: resume a seeded step
  runCop(pickCop());
}
const partsHtml = (ps: Part[]) => ps.map(p => `<span class="${p.ok === true ? 'ok' : p.ok === false ? 'bad' : ''}">${esc(p.text)}</span>`).join(' ');
const copTestHtml = `<ol class="small">${COP_TEST.map(t => `<li>${esc(t)}</li>`).join('')}</ol>`;
function runCop(ex: CopEx) {
  const gen = ++viewGen;
  const live = () => gen === viewGen;
  startEx(ex);
  if (import.meta.env.DEV) (window as unknown as { __vtCop?: CopEx }).__vtCop = ex; // automated browser tests (dev server only)
  showFen(ex.startFen, ex.turn);
  note.textContent = `${toMove(ex.turn)} · you are ${ex.turn}`;
  const t0 = Date.now();
  h(`${pathBar(learnCtx, 5)}<h2>Calculate or play?</h2>
    <p class="meta">Exercise rating ${ex.rating}${modeTag()} · ${toMove(ex.turn)}</p>
    <p class="instr">It's your move in a real game. How much danger is in this position?</p>
    <ul class="small scale"><li><b>Calm:</b> nothing is threatened. Play a good, safe move.</li>
      <li><b>Sharp:</b> danger is here, but several moves deal with it. Calculate to tell the safe moves from the losing ones.</li>
      <li><b>Critical:</b> one move matters. Calculate until you find it.</li></ul>
    <div class="choices big3"><button data-c="play" data-tip="${MEANING.play}">Calm</button><button data-c="sharp" data-tip="${MEANING.sharp}">Sharp</button><button data-c="calculate" data-tip="${MEANING.calculate}">Critical</button></div>
    <p class="hint">Take your time. You'll play a move next.</p>
    <details class="howto"><summary>How to decide</summary>${copTestHtml}</details>`);
  bindPath(learnCtx);
  panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(b => (b.onclick = () => chosen(b.dataset.c as CopEx['label'])));

  function chosen(choice: CopEx['label']) {
    const decideSecs = Math.round((Date.now() - t0) / 1000);
    const verdict = callVerdict(choice, ex.label);
    const okChoice = verdict.pts === 1;
    const why = ex.label === 'calculate'
      ? 'This is a critical moment: one move is far better than everything else.'
      : ex.label === 'sharp'
        ? 'This is a sharp position: several moves hold, but many others lose.'
        : 'This is a calm position: several moves are about equally good, and nothing is threatened.';
    h(`<h2>Calculate or play?</h2>
      <p class="meta">${toMove(ex.turn)} · decided in ${decideSecs} s</p>
      <p class="${verdict.ok ? 'ok' : verdict.ok === null ? '' : 'bad'}">${esc(verdict.text)}</p>
      <p class="instr">${why}</p>
      <p class="small meta">How good each of your moves is (names hidden until you've played):</p>
      ${scoreChart(ex.moves, false)}
      <p class="small">${esc(scoreShape(ex.moves).text)}</p>
      <p class="q">Now play your move on the board.</p>
      <p class="hint">${ex.label === 'calculate' ? 'Find the move that makes the difference.' : ex.label === 'sharp' ? 'Find a move that holds. Check your opponent\'s forcing replies before you play it.' : 'Any sound move is fine. Just check it doesn\'t hang anything.'}</p>`);
    note.textContent = 'Your move: drag or click a piece';
    const pos = posFromFen(ex.startFen);
    cg.set({
      movable: { free: false, color: ex.turn, dests: pos.dests(), showDests: true,
        events: { after: (orig: Key, dest: Key) => moved(orig, dest, okChoice, choice) } },
      draggable: { enabled: true }, selectable: { enabled: true }, turnColor: ex.turn,
    });
  }

  function moved(orig: Key, dest: Key, okChoice: boolean, choice: CopLabel) {
    cg.set({ movable: { color: undefined, dests: new Map() }, draggable: { enabled: false }, selectable: { enabled: false } });
    const uci = uciFrom(ex.startFen, orig, dest);
    const mine = ex.moves.find(m => m[0] === uci) ?? ex.moves.find(m => m[0].startsWith(orig + dest));
    const best = ex.moves[0];
    const okMove = !!mine && mine[3] <= 6;
    const sum: CopSummary = { okChoice, okMove, mine, best, orig, dest, choice };
    // Critical positions: play the rest of the combination (or the defence) out.
    if (ex.label === 'calculate' && ex.line && ex.line.uci.length >= 3) return finishIt(sum, uci);
    report(sum, null);
  }

  // ---- follow-through: the player finishes the sequence on the board ----
  function finishIt(sum: CopSummary, firstUci: string) {
    const line = ex.line!.uci;
    const target = Math.ceil(line.length / 2);   // the player's moves in the prepared line
    let fen = ex.startFen;
    const sans: string[] = [];
    let played = 0, userMoves = 0, misses = 0, onLine = true, shown = false;
    let scored = 0; // the player's continuation moves that had a real choice (B4)
    let wrongStart: string[] | null = null; // B2: the player's own first move and the reply that punishes it
    let firstMiss = sum.okMove ? -2 : -1; // ply before the first mistake (-1: the start; -2: none)
    warmEngine();
    const mySan = sanOf(ex.startFen, firstUci);
    h(`<h2>Finish it</h2>
      <p class="meta">${toMove(ex.turn)}${modeTag()}</p>
      <p id="ft-head">${(() => { const v = callVerdict(sum.choice, ex.label); return partsHtml(headline(v.pts === 1 ? true : v.pts ? null : false, sum.okMove, mySan, sum.best[1], v.text)); })()}</p>
      <p class="instr" id="ft-instr">${sum.okMove ? `Now play the ${ex.kind === 'defend' ? 'defence' : 'combination'} through to the end. Your opponent answers with the best replies.` : 'First, see what your move runs into.'}</p>
      <div class="ftmoves" id="ft-moves"></div>
      <p id="ft-msg" class="q"></p>
      <div id="ft-act"></div>`);
    const alive = () => live() && !!document.getElementById('ft-msg');
    const msg = (t: string, cls = 'q') => { const el = document.getElementById('ft-msg'); if (el) { el.className = cls; el.innerHTML = t; } };
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

    function apply(u: string) {
      const r = playUci(fen, u);
      fen = r.fen; sans.push(r.san); played++;
      const turn = posFromFen(fen).turn;
      cg.set({ fen, lastMove: [u.slice(0, 2) as Key, u.slice(2, 4) as Key], turnColor: turn, check: r.check ? turn : false,
        movable: { color: undefined, dests: new Map() } });
      cg.setAutoShapes([]);
      const el = document.getElementById('ft-moves'); if (el) el.textContent = formatLine(sans, ex.turn);
    }

    void (async () => {
      if (!sum.okMove) {
        // B2: play the player's real move and the reply that punishes it, then go back.
        apply(firstUci);
        let reply = '';
        if (!posFromFen(fen).isEnd()) {
          msg('Your opponent is answering…', 'hint');
          const e = await analyse(fen, 700);
          if (!alive()) return;
          if (e && e.best) { await sleep(400); if (!alive()) return; apply(e.best); reply = sans[1]; }
        }
        wrongStart = [...sans];
        msg(reply ? `After ${esc(mySan)}, your opponent plays <b>${esc(reply)}</b>. That's why ${esc(mySan)} isn't the move.` : `${esc(mySan)} isn't the move.`, 'bad');
        const act = document.getElementById('ft-act');
        if (!act) return;
        act.innerHTML = `<button class="primary" id="ft-go">Show me the right move</button>`;
        await new Promise<void>(r => { $('#ft-go').onclick = () => r(); });
        if (!alive()) return;
        act.innerHTML = '';
        fen = ex.startFen; sans.length = 0; played = 0;
        cg.set({ fen, lastMove: undefined, check: false });
        const ins = document.getElementById('ft-instr');
        if (ins) ins.textContent = `The move was ${sum.best[1]}. Now play the ${ex.kind === 'defend' ? 'defence' : 'combination'} through to the end. Your opponent answers with the best replies.`;
      }
      apply(sum.okMove ? firstUci : line[0]);
      userMoves = 1;
      onLine = (sum.okMove ? firstUci : line[0]) === line[0];
      void opponent();
    })();

    async function opponent() {
      if (!alive()) return;
      if (posFromFen(fen).isEnd()) return done();
      msg('Your opponent is thinking…', 'hint');
      let reply = onLine ? line[played] : undefined;
      if (!reply) {
        const e = await analyse(fen, 600);
        if (!alive()) return;
        if (!e || !e.best) return done();
        reply = e.best;
      }
      await sleep(450);
      if (!alive()) return;
      apply(reply);
      void userTurn();
    }

    async function userTurn() {
      if (!alive()) return;
      const pos = posFromFen(fen);
      if (pos.isEnd()) return done();
      if (userMoves >= target) {
        if (onLine && played >= line.length) return done();
        if (userMoves >= target + 3) return done();
        if (!onLine) {
          const e = await analyse(fen, 500);
          if (!alive()) return;
          if (!e || !e.best || !forcingMove(fen, e.best)) return done();
        }
      }
      // B4: an only legal move is played for the player and never scored.
      const forced = onlyMove(fen);
      if (forced) {
        msg(`Only legal move: ${esc(sanOf(fen, forced))}.`, 'hint');
        await sleep(700);
        if (!alive()) return;
        apply(forced); userMoves++;
        if (onLine && line[played - 1] !== forced) onLine = false;
        return opponent();
      }
      let tries = 0;
      const enable = () => {
        cg.set({ fen, turnColor: ex.turn, movable: { color: ex.turn, dests: posFromFen(fen).dests(), showDests: true,
          events: { after: (o: Key, d: Key) => void onMove(o, d) } }, draggable: { enabled: true }, selectable: { enabled: true } });
        note.textContent = 'Your move';
      };
      msg(`Your move.${userMoves >= target ? ' Keep going while it is still forcing.' : ''}`);
      enable();

      async function onMove(o: Key, d: Key) {
        cg.set({ movable: { color: undefined, dests: new Map() } });
        const u = uciFrom(fen, o, d);
        scored++;
        if (onLine && u === line[played]) { apply(u); userMoves++; msg('Good.', 'ok'); return opponent(); }
        msg('Checking your move…', 'hint');
        const before = await analyse(fen, 700);
        if (!alive()) return;
        let ok = false;
        let ae: Eval | null = null;
        if (before) {
          const after = playUci(fen, u);
          if (after.mate) ok = true;
          else {
            ae = await analyse(after.fen, 700);
            if (!alive()) return;
            const mine = ae ? -ae.cp : before.cp;
            ok = winPct(before.cp) - winPct(mine) <= 8;
            // A forced mate must stay a forced mate.
            if (before.mate !== null && before.mate > 0 && !(ae && ae.mate !== null && ae.mate < 0)) ok = false;
          }
        }
        if (ok) { apply(u); userMoves++; onLine = false; msg('Good, that works too.', 'ok'); return opponent(); }
        const bestU = onLine ? line[played] : before?.best;
        if (!bestU) { apply(u); userMoves++; onLine = false; return opponent(); } // no engine and off the line
        tries++; misses++;
        if (firstMiss === -2) firstMiss = sans.length - 1;
        msg('Working out why…', 'hint');
        const why = await whyWrong(fen, u, before, ae);
        if (!alive()) return;
        cg.set({ fen, lastMove: undefined });
        cg.setAutoShapes([{ orig: o, dest: d, brush: 'red' }]);
        if (tries >= 2) {
          cg.setAutoShapes([{ orig: o, dest: d, brush: 'red' }, { orig: bestU.slice(0, 2) as Key, dest: bestU.slice(2, 4) as Key, brush: 'blue' }]);
          const right = await whyRight(fen, bestU, onLine ? line.slice(played) : []);
          if (!alive()) return;
          msg(`${why ? why + ' ' : ''}The move was <b>${esc(sanOf(fen, bestU))}</b>. ${right}`, 'bad');
          await sleep(4500);
          if (!alive()) return;
          shown = true;
          apply(bestU); userMoves++; return opponent();
        }
        msg(`${esc(sanOf(fen, u))} lets it slip. ${why ? why + ' ' : ''}Try again.`, 'bad');
        enable();
      }
    }

    function done() {
      if (!alive()) return;
      report(sum, { sans, misses, endFen: fen, shown, firstMiss, scored, wrongStart });
    }
  }

  function report(sum: CopSummary, fol: { sans: string[]; misses: number; endFen: string; shown: boolean; firstMiss: number; scored: number; wrongStart: string[] | null } | null) {
    const { okChoice, okMove, mine, best, orig, dest } = sum;
    const verdict = callVerdict(sum.choice, ex.label);
    // A continuation made only of forced moves is not scored (B4).
    const follow = fol && fol.scored === 0 && fol.misses === 0 ? null : fol;
    const blunder = !!mine && !okMove && mine[3] >= BLUNDER; // B3
    // Finishing earns 1 if clean, 0.5 after one correction, 0 once a move had to
    // be shown. If the first move was missed, the key move was shown to start the
    // sequence, so the finish is worth at most half.
    const finishRaw = follow ? (follow.misses === 0 ? 1 : follow.misses === 1 ? 0.5 : 0) : 0;
    const finishScore = follow && !okMove ? Math.min(finishRaw, 0.5) * (follow.misses === 0 ? 1 : 0) : finishRaw;
    const points = verdict.pts + (okMove ? 1 : 0) + finishScore;
    const outOf = follow ? 3 : 2;
    const rv0 = reviewCop(okChoice, okMove, follow ? follow.misses : null, !!follow?.shown, blunder);
    const delta = record(ex, points / outOf, false, { assisted: rv0.continuation === 'shown' || rv0.continuation === 'corrected' });
    R.track('cop', { id: ex.id, label: ex.label, kind: ex.kind ?? null, call: sum.choice, call_pts: verdict.pts, call_ok: okChoice, first_ok: okMove, continuation: rv0.continuation,
      error: rv0.error, first_miss_ply: follow ? follow.firstMiss : null, points, out_of: outOf, retry: retrying });
    // B8: the same arrows on every result: blue for the best move, red or green for yours.
    const copArrows: DrawShape[] = [{ orig: best[0].slice(0, 2) as Key, dest: best[0].slice(2, 4) as Key, brush: 'blue' }];
    if (mine && mine[0] !== best[0]) copArrows.push({ orig, dest, brush: okMove ? 'green' : 'red' });
    const good = ex.moves.filter(m => m[3] <= CLOSE);
    let story: string;
    if (ex.kind === 'defend') {
      const second = ex.moves[1];
      story = `<b>Critical moment, on defence.</b> Only ${esc(best[1])} holds (engine evaluation ${pawns(best[2])}). Everything else falls apart: the next best, ${esc(second[1])}, ${gives(second[2])}. Positions like this are where games are lost without noticing.`;
    } else if (ex.label === 'calculate') {
      const second = ex.moves[1];
      story = `<b>Critical moment.</b> ${esc(best[1])} is the move (${best[2] >= 9000 ? 'Stockfish: ' + pawns(best[2]) : 'engine evaluation ' + pawns(best[2]) + ' for you'}). The next best, ${esc(second[1])}, ${second[2] <= -9000 ? gives(second[2]) : 'only ' + gives(second[2])}.`;
    } else if (ex.label === 'sharp') {
      const holds = ex.moves.filter(m => m[3] <= CLOSE).length, loses = ex.moves.filter(m => m[3] > BLUNDER).length;
      story = `<b>Sharp position.</b> ${holds} move${holds === 1 ? '' : 's'} keep the balance and ${loses} lose more than ${BLUNDER} points. There is more than one good move, but no time for autopilot: calculate to find a move that holds.`;
    } else {
      story = `<b>Calm position.</b> ${good.length} moves are about as good as the best (see below). A normal move and a safety check were enough; long calculation here mostly burns clock time.`;
    }
    const yours = mine
      ? (okMove ? `Your ${esc(mine[1])} is ${mine[0] === best[0] ? (ex.kind === 'defend' ? 'the only move, well found' : 'the best move') : 'a good move'} (engine evaluation ${pawns(mine[2])}).`
                : `Your ${esc(mine[1])} ${gives(mine[2])}${ex.label === 'play' ? ': even in a calm position, the safety check matters.' : ex.label === 'sharp' ? ': in a sharp position, the losing moves outnumber the safe ones.' : '.'}`)
      : 'That move wasn\'t in the engine\'s list.';
    let finishTxt = '';
    if (fol) {
      // B7: say what the line achieved (a defence that holds is described as holding).
      const result = sequenceResult(ex.kind, ex.startFen, fol.endFen, ex.turn, best[2], ex.moves[1]?.[2] ?? best[2]);
      finishTxt = `<p class="instr"><b>The sequence:</b> ${esc(formatLine(fol.sans, ex.turn))}. ${esc(result)}
        ${!follow ? 'Every move after the first was forced, so only the first move counts here.' : follow.misses === 0 ? 'You played it through without a slip.' : `You needed ${follow.misses} correction${follow.misses === 1 ? '' : 's'} along the way.`}</p>`;
    }
    // Lines to click through on the result: the sequence as played, and the prepared
    // engine line when it went differently; for a single move, yours and the best.
    const stepLines: [string, Line][] = [];
    const addLine = (name: string, sans: string[]) => { const L = lineFromSans(ex.startFen, sans); if (L && L.san.length) stepLines.push([name, L]); };
    if (fol) {
      // B2: the player's own first move and the reply that punishes it come first.
      if (fol.wrongStart) addLine('Your move', fol.wrongStart);
      addLine(fol.wrongStart ? 'The right sequence' : 'Your sequence', fol.sans);
      if (ex.line && ex.line.san.join(' ') !== fol.sans.join(' ')) addLine('The prepared line', ex.line.san);
    } else {
      if (mine) addLine('Your move', [mine[1]]);
      if (!mine || mine[0] !== best[0]) addLine('Best move', [best[1]]);
    }
    const rv = reviewCop(okChoice, okMove, follow ? follow.misses : null, !!follow?.shown, blunder);
    lastCopReview = rv;
    const critical = ex.label === 'calculate';
    const tick = (ok: boolean, t: string) => `<li class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'} ${t}</li>`;
    const checklist = `<ul class="review">
      ${tick(okChoice, okChoice ? `${LABEL_NAME[ex.label][0].toUpperCase()}${LABEL_NAME[ex.label].slice(1)} position recognized` : `Called it ${LABEL_NAME[sum.choice]}; it was ${LABEL_NAME[ex.label]}${verdict.pts ? ' (half credit: calculating was right)' : ''}`)}
      ${tick(okMove, okMove ? 'Good first move' : 'First move missed')}
      ${follow ? tick(rv.continuation === 'clean', rv.continuation === 'clean' ? 'Continuation played cleanly' : rv.continuation === 'shown' ? 'Continuation: a move had to be shown' : 'Continuation: needed a correction') : ''}
    </ul>`;
    const wrongTxt: Record<string, [string, string]> = {
      // B3: filled in below from the engine's line; never "you thought too much".
      'blunder': [`<span id="blunder"><span class="hint">Working out what ${esc(mine?.[1] ?? '')} gives away…</span></span>`,
        `Before you play any move, look at your opponent's checks and captures in reply.${!okChoice && ex.label !== 'play' && sum.choice === 'play' ? ' Also: this position needed calculation.' : ''}`],
      'recognition': ex.label === 'sharp'
        ? [sum.choice === 'play' ? 'You treated a sharp position as a calm one. Several moves hold here, but many lose, so it needed calculation.' : 'You saw the danger, but this was sharp, not critical: several moves hold.',
           'Count the moves that hold, not just the forcing moves. One only move means critical; a handful of safe moves among many losing ones means sharp. See "How to tell" below.']
        : critical
        ? [sum.choice === 'sharp' ? 'You saw the danger, but this was critical, not sharp: only one move holds.' : 'You treated a critical position as a calm one. A normal move was not enough here; it needed concrete calculation.',
           'Counting checks and captures isn\'t enough: almost every position has some. Ask whether one of them wins something, or whether something is threatened that only one move handles. See "How to tell" below.']
        : ['This was a calm position: a sensible move and a quick safety check were enough.',
           'Having captures available doesn\'t make a position critical. If they are only trades and nothing is threatened, choose a sound move and save your clock. See "How to tell" below.'],
      'first-move': critical
        ? ['You saw that the position was critical but chose the wrong first move.',
           'List every forcing move (checks, captures, threats) before choosing one, and check your opponent\'s best reply to each.']
        : ['You were right that the position was calm, but your move was a mistake.',
           'Even in a calm position, give your move a quick safety check: what is your opponent\'s best reply, and does it win anything?'],
      'continuation': [`You found the right first move but went wrong later in the sequence${follow && follow.firstMiss >= 0 ? `, after ${esc(formatLine(follow.sans.slice(0, follow.firstMiss + 1), ex.turn))}` : ''}.`,
           'At each step of a combination, look at your opponent\'s most forcing replies before you commit to your next move.'],
    };
    const review = rv.error === 'none' ? '' : `<p class="instr"><b>What went wrong:</b> ${wrongTxt[rv.error][0]}</p>
      <p class="instr"><b>Training focus:</b> ${wrongTxt[rv.error][1]}</p>`;
    h(`<h2>Calculate or play?</h2>
      <div class="result"><div class="big">${points % 1 ? points.toFixed(1) : points} / ${outOf}</div>
      <div>${okChoice ? 'Right call' : verdict.pts ? 'Half right call' : 'Wrong call'} · ${okMove ? 'good move' : 'missed it'}${follow ? ` · ${follow.misses === 0 ? 'finished cleanly' : 'finished with help'}` : ''}</div>
      <div>${ratingLine(delta, 'Training: switch to Rated to count it')}</div></div>
      ${checklist}
      ${review}
      <p class="instr">${story}</p>
      <p class="instr">${yours}</p>
      ${mine && !okMove && !blunder ? '<p class="instr why" id="why"><span class="hint">Working out why…</span></p>' : ''}
      ${finishTxt}
      <div class="howtell"><h3>How to tell</h3>
        ${scoreChart(ex.moves, true, mine?.[0])}
        <p class="instr">${esc(scoreShape(ex.moves).text)}</p>
        <p class="instr">${esc(forcingReport(ex.moves, ex.label, ex.kind))}</p>
        ${passHtml(ex)}
        ${critical && ex.moves[1] && mine?.[0] !== ex.moves[1][0] ? '<p class="instr why" id="whynext"><span class="hint">Checking why the next best move falls short…</span></p>' : ''}
        <details class="howto"><summary>The test to use at the board</summary>${copTestHtml}</details>
      </div>
      <p class="hint">Blue arrow: the engine's best move${mine && mine[0] !== best[0] ? `; ${okMove ? 'green' : 'red'}: yours` : ''}. Shown on the starting position.</p>
      <p class="meta">Labelled by Stockfish. From <a href="${ex.gameUrl}" target="_blank" rel="noopener">this Lichess game</a>.</p>`);
    // Navigation lives under the board so it stays in view; the text beside it scrolls.
    ctl.innerHTML = `${stepLines.length ? `<div class="stepper"><button id="first" title="Start">⏮</button><button id="prev" title="Back (←)">◀</button><span id="mv"></span><button id="nxt" title="Forward (→)">▶</button><button id="last" title="End">⏭</button></div>
      <div class="replay">${stepLines.map(([n], j) => `<button data-l="${j}"${j === 0 ? ' class="on"' : ''}>${esc(n)}</button>`).join('')}${follow && follow.firstMiss > -2 ? '<button id="tomiss" class="linkish">Before your first mistake</button>' : ''}</div>` : ''}
      <div class="ctlrow"><button class="primary" id="again">Next position</button>${retryBtn}</div>`;
    note.textContent = '';
    reportButton('cop', ex.id);
    fitPanelToBoard();
    if (stepLines.length) stepThrough(ex.startFen, stepLines, copArrows, live, fol && fol.firstMiss > -2 ? fol.firstMiss : null);
    else cg.setAutoShapes(copArrows);
    const before = { cp: best[2], mate: best[2] >= 9000 ? 10000 - best[2] : null };
    if (mine && !okMove) {
      const afterFen = playUci(ex.startFen, mine[0]).fen;
      void (async () => {
        const ae = posFromFen(afterFen).isEnd() ? null : await analyse(afterFen, 800);
        if (!live()) return;
        if (blunder) {
          const out = ae && ae.best ? await playOut(afterFen, ae.best) : null;
          const el = document.getElementById('blunder'); if (!el || !live()) return;
          el.textContent = firstProblem(ex.startFen, mine, best, out ? out.sans : null).text;
          return;
        }
        const el = document.getElementById('why'); if (!el) return;
        // B5: the evaluation shown is the stored one for this move.
        const why = await whyWrong(ex.startFen, mine[0], before, ae, { afterCp: mine[2] });
        if (why) el.innerHTML = `<b>Why:</b> ${why}`; else el.remove();
      })();
    }
    if (critical && ex.moves[1] && mine?.[0] !== ex.moves[1][0]) {
      const second = ex.moves[1];
      const afterFen = playUci(ex.startFen, second[0]).fen;
      void (async () => {
        const ae = posFromFen(afterFen).isEnd() ? null : await analyse(afterFen, 800);
        const el = document.getElementById('whynext'); if (!el || !live()) return;
        // B6: a move the player didn't play is a "what if"; B5: its stored evaluation.
        const why = await whyWrong(ex.startFen, second[0], before, ae, { afterCp: second[2], hypothetical: true });
        if (why && live()) el.innerHTML = `<b>Why not the next best, ${esc(second[1])}?</b> ${why}`; else el.remove();
      })();
    }
    $('#again').onclick = () => go('cop');
    $('#retry').onclick = () => retry(() => runCop(ex));
  }
}

// Play a line from fen: the given moves first, then the engine's best, for at least
// `min` plies and on while the last move was a capture or a check (so an exchange or
// a run of checks is never cut in half), up to `max`. Stops at mate.
async function playOut(fen: string, first: string, given: string[] = [], min = 6, max = 14) {
  const sans: string[] = [];
  let cur = fen; let next: string | undefined = first; let mate = false;
  for (let k = 0; k < max && next; k++) {
    if (!posFromFen(cur).isLegal(next)) break;
    const capture = !!posFromFen(cur).get(next.slice(2, 4) as Key) || /x/.test(sanOf(cur, next));
    const r = playUci(cur, next);
    sans.push(r.san); cur = r.fen;
    if (r.mate) { mate = true; break; }
    if (k + 1 >= min && !capture && !r.check) break; // never cut an exchange or a run of checks in half
    next = given[k + 1] ?? (await analyse(cur, 300))?.best;
  }
  return { sans, endFen: cur, mate };
}
const pieceName = (fen: string, sq: string) => { const p = posFromFen(fen).get(sq as Key); return p ? p.role : ''; };

// Why a move is a mistake, as three plain answers: what was overlooked (the
// opponent's reply, described only by what it visibly does: check, capture,
// mate), the consequence (concrete material in the engine's line, kept separate
// from the engine's evaluation), and the evaluation itself, labelled. Nothing
// here guesses at ideas the engine output doesn't show. Empty without an engine.
async function whyWrong(fen: string, uci: string, before: { cp: number; mate: number | null } | null, ae: Eval | null,
  opts: { afterCp?: number; hypothetical?: boolean } = {}): Promise<string> {
  if (!ae || !ae.best) return '';
  const me = posFromFen(fen).turn;
  const after = playUci(fen, uci).fen;
  const replySan = sanOf(after, ae.best);
  const takes = pieceName(after, ae.best.slice(2, 4));
  const replyIs = /#/.test(replySan) ? ', which is checkmate' : takes ? `, which takes your ${takes}` : /\+/.test(replySan) ? ', a check' : '';
  const out = await playOut(after, ae.best);
  const mat = materialChange(fen, out.endFen, me);
  return whySentence({
    mySan: esc(sanOf(fen, uci)), replySan: esc(replySan), replyIs, line: esc(out.sans.join(' ')),
    material: mat.net < 0 ? mat.text : '', beforeCp: before ? before.cp : null, afterCp: opts.afterCp ?? -ae.cp,
    hypothetical: opts.hypothetical, oppMate: ae.mate !== null && ae.mate > 0, lineComplete: out.mate,
    beforeMate: before && before.mate !== null && before.mate > 0 ? before.mate : null,
  });
}

// What the right move achieves, shown with it once it is revealed.
async function whyRight(fen: string, uci: string, given: string[] = []): Promise<string> {
  const me = posFromFen(fen).turn;
  const out = await playOut(fen, uci, given);
  const line = esc(out.sans.join(' '));
  if (out.mate && posFromFen(out.endFen).turn !== me) return `It leads to checkmate: ${line}.`;
  const mat = materialChange(fen, out.endFen, me);
  if (mat.net > 0) return `In the line ${line}, ${mat.text}.`;
  return `The line continues ${line}.`;
}

// When the panel sits beside the board, cap it at the board column's height and
// let the text scroll, so the controls under the board never leave the screen.
function fitPanelToBoard() {
  const col = document.querySelector<HTMLElement>('.boardcol')!;
  document.body.classList.add('ctl-on');
  const side = col.getBoundingClientRect().right <= panel.getBoundingClientRect().left;
  document.body.classList.toggle('side', side);
  if (side) {
    // Beside the board: the controls are pinned to the bottom of the panel and the
    // text above them scrolls; the panel is exactly as tall as the board column.
    panel.appendChild(ctl);
    panel.classList.add('scroll');
    requestAnimationFrame(() => { panel.style.maxHeight = `${Math.max(380, col.offsetHeight)}px`; });
  } else {
    // Stacked (phones): the controls sit directly under the board.
    note.after(ctl);
    panel.classList.remove('scroll'); panel.style.maxHeight = '';
  }
}
window.addEventListener('resize', () => { if (panel.classList.contains('scroll')) fitPanelToBoard(); });

// Click (or arrow-key) through finished lines on the board. Every line starts from
// startFen. Opens at the end of the first line, where the result arrows are shown.
function stepThrough(startFen: string, lines: [string, Line][], endArrows: DrawShape[], live: () => boolean, missPly: number | null) {
  const startTurn = posFromFen(startFen).turn;
  let [name, L] = lines[0];
  let ply = L.san.length - 1;
  const show = () => {
    const mv = document.getElementById('mv'); if (!mv) return;
    const fen = ply < 0 ? startFen : L.fens[ply];
    const u = ply < 0 ? undefined : L.uci[ply];
    const pos = posFromFen(fen);
    cg.set({ fen, lastMove: u ? [u.slice(0, 2) as Key, u.slice(2, 4) as Key] : undefined, check: pos.isCheck() ? pos.turn : false });
    // B8: result arrows (best move, and yours) on the starting position of every line,
    // and at the end of a one-move first line, where the quiet result opens.
    cg.setAutoShapes(ply < 0 || (L === lines[0][1] && L.san.length === 1 && ply === 0) ? endArrows : []);
    mv.textContent = ply < 0 ? 'Start' : `${formatLine([L.san[ply]], startTurn, ply)}  (${ply + 1}/${L.san.length})`;
    note.textContent = `${name}: ${ply < 0 ? 'starting position' : `move ${ply + 1} of ${L.san.length}`}${L === lines[0][1] && missPly !== null && ply === missPly ? ' · just before your first mistake' : ''}`;
  };
  const go = (p: number) => { ply = Math.max(-1, Math.min(L.san.length - 1, p)); show(); };
  $('#first').onclick = () => go(-1);
  $('#prev').onclick = () => go(ply - 1);
  $('#nxt').onclick = () => go(ply + 1);
  $('#last').onclick = () => go(L.san.length - 1);
  const miss = document.getElementById('tomiss');
  if (miss && missPly !== null) miss.onclick = () => {
    [name, L] = lines[0];
    ctl.querySelectorAll('.replay button[data-l]').forEach((x, i) => x.classList.toggle('on', i === 0));
    go(missPly);
  };
  ctl.querySelectorAll<HTMLButtonElement>('.replay button[data-l]').forEach(b => (b.onclick = () => {
    [name, L] = lines[+b.dataset.l!];
    ctl.querySelectorAll('.replay button[data-l]').forEach(x => x.classList.toggle('on', x === b));
    go(-1);
  }));
  const key = (e: KeyboardEvent) => {
    if (!live() || !document.getElementById('mv')) return document.removeEventListener('keydown', key);
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(ply - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(ply + 1); }
  };
  document.addEventListener('keydown', key);
  show();
}

// The last attempt's review, for the January analytics (see the beta plan).
let lastCopReview: ReturnType<typeof reviewCop> | null = null;
void lastCopReview;

type CopSummary = { choice: CopLabel; okChoice: boolean; okMove: boolean; mine: CopEx['moves'][number] | undefined; best: CopEx['moves'][number]; orig: Key; dest: Key };
function uciFrom(fen: string, orig: Key, dest: Key) {
  const pos = posFromFen(fen);
  const promo = pos.get(orig)?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1') ? 'q' : '';
  return orig + dest + promo;
}
function playUci(fen: string, uci: string) {
  const pos = posFromFen(fen);
  const { san } = pos.play(uci);
  return { fen: pos.fen(), san, check: pos.isCheck(), mate: pos.isCheckmate() };
}
function sanOf(fen: string, uci: string) { return posFromFen(fen).san(uci) ?? uci; }
function forcingMove(fen: string, uci: string) {
  const pos = posFromFen(fen);
  if (!pos.isLegal(uci)) return false;
  const m = pos.play(uci);
  return m.captured || m.promotion || pos.isCheck();
}

// ---------- Chess Visualization Course (only in builds that include the book) ----------
declare const __CVC_PREVIEW__: boolean;
type CvcEx = { n: number; ch: number; ply: number; eco: string | null; startFen: string; turn: Color; firstMoveNo: number;
  prompt: string; notes: string; answer: string; line: { san: string[]; uci: string[] }; solution: { san: string[]; uci: string[] } | null; material: boolean };
type Book = { book?: number; title: string; credit: string; sections: string[]; chapters: { n: number; title: string; section: number; count: number }[]; exercises: CvcEx[] };
// The private preview build bundles Book 1; the public site has no book content and
// loads the books from the Elements of Chess server after sign-in (src/library.ts).
const BUNDLED = book as unknown as Book;
let BOOK: Book = BUNDLED;
let bookNo = 1;
const HAS_CVC = () => BOOK.exercises.length > 0;
// Progress per book: Book 1 keeps the original key so earlier progress carries over.
const prog = () => (bookNo === 2 ? (store.cvc2 ??= {}) : store.cvc);
const cvcRating = (e: CvcEx) => 700 + 90 * e.ply;
const asEx = (e: CvcEx) => ({ type: 'cvc', id: `cvc${bookNo}-${e.n}`, rating: cvcRating(e) }) as unknown as Ex;
const VAL: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const LETTER: Record<string, string> = { queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };
function material(fen: string) {
  const pos = posFromFen(fen);
  const side = { white: { pts: 0, list: {} as Record<string, number> }, black: { pts: 0, list: {} as Record<string, number> } };
  for (const [, p] of pos.pieces()) {
    if (p.role === 'king') continue;
    side[p.color].pts += VAL[p.role];
    side[p.color].list[p.role] = (side[p.color].list[p.role] ?? 0) + 1;
  }
  const describe = (l: Record<string, number>) => ['queen', 'rook', 'bishop', 'knight', 'pawn']
    .filter(r => l[r]).map(r => `${l[r] > 1 ? l[r] : ''}${LETTER[r]}`).join(' ') || 'no pieces';
  return { diff: side.white.pts - side.black.pts, white: describe(side.white.list), black: describe(side.black.list) };
}
const diffLabel = (d: number) => (d === 0 ? 'Even' : d > 0 ? `White +${d}` : `Black +${-d}`);
const chapterTitle = (c: number) => BOOK.chapters[c - 1]?.title ?? '';

// ---------- the library: sign in, pick a book ----------
const setupToken = new URLSearchParams(location.search).get('setup');
const libHead = '<h2>Chess Visualization Course</h2><p class="meta">By Ian Anderson · Gelvert Publishing</p>';
function libErr(e: unknown) {
  if (e instanceof Lib.SignedOut) return void runCourse();
  const el = document.getElementById('lib-err'); if (el) el.textContent = (e as Error).message;
}
async function runCourse(): Promise<void> {
  showFen('8/8/8/8/8/8/8/8', 'white');
  if (BUNDLED.exercises.length || (Lib.signedIn() && BOOK !== BUNDLED)) return runChapters();
  const live = learnCtx.newView();
  if (setupToken && !Lib.signedIn()) {
    h(`${libHead}<p class="instr">Choose a password for your account. At least 8 characters.</p>
      <form id="lib-form" class="libform"><input id="lib-pass" type="password" autocomplete="new-password" placeholder="New password" minlength="8" required>
      <button class="primary">Set password and sign in</button></form><p class="bad" id="lib-err"></p>`);
    $('#lib-form').onsubmit = ev => { ev.preventDefault();
      Lib.setPassword(setupToken, ($('#lib-pass') as HTMLInputElement).value).then(() => { history.replaceState(null, '', location.pathname); runCourse(); }).catch(libErr); };
    return;
  }
  if (!Lib.signedIn()) {
    h(`${libHead}<p class="instr">The course books are for invited players. Sign in with your trainer account.</p>
      <form id="lib-form" class="libform"><input id="lib-email" type="email" autocomplete="username" placeholder="Email" required>
      <input id="lib-pass" type="password" autocomplete="current-password" placeholder="Password" required>
      <button class="primary">Sign in</button></form><p class="bad" id="lib-err"></p>
      <p class="hint">No account? Ask Peter for an invitation. Forgot your password? Ask Peter for a new link.</p>`);
    $('#lib-form').onsubmit = ev => { ev.preventDefault();
      Lib.login(($('#lib-email') as HTMLInputElement).value, ($('#lib-pass') as HTMLInputElement).value).then(() => runCourse()).catch(libErr); };
    return;
  }
  h(`${libHead}<p class="meta">Loading…</p><p class="bad" id="lib-err"></p>`);
  let info: Awaited<ReturnType<typeof Lib.me>>;
  try { info = await Lib.me(); } catch (e) { return libErr(e); }
  if (!live()) return;
  const out = '<button class="linkish small" id="lib-out">Sign out</button>';
  if (!info.access || !info.books.length) {
    h(`${libHead}<p class="instr">${info.access ? 'The books are not on the server yet. Please check back soon.' : 'Your access to the books is switched off. Ask Peter if this is a mistake.'}</p>${out}`);
  } else {
    h(`${libHead}<p class="instr">Signed in as ${esc(info.name)}. Choose a book.</p>
      <div class="chapters">${info.books.map(b => `<button class="chap book" data-b="${b.book}"><span>${esc(b.title)}</span><small>${b.exercises} exercises</small></button>`).join('')}</div>
      <p class="bad" id="lib-err"></p>${out}`);
    panel.querySelectorAll<HTMLButtonElement>('[data-b]').forEach(b => (b.onclick = () => openBook(+b.dataset.b!)));
    if (store.cvcBook && info.books.some(b => b.book === store.cvcBook)) return openBook(store.cvcBook);
  }
  $('#lib-out').onclick = () => { Lib.signOut(); BOOK = BUNDLED; renderHeader(); runCourse(); };
}
async function openBook(n: number) {
  const live = learnCtx.newView();
  h(`${libHead}<p class="meta">Opening the book…</p><p class="bad" id="lib-err"></p>`);
  try {
    const b = await Lib.getBook(n) as Book;
    if (!live()) return;
    BOOK = b; bookNo = n; store.cvcBook = n; save(); renderHeader(); runChapters();
  } catch (e) { libErr(e); }
}

function runChapters() {
  showFen('8/8/8/8/8/8/8/8', 'white');
  const done = (c: number) => BOOK.exercises.filter(e => e.ch === c && prog()[e.n] !== undefined).length;
  const total = (c: number) => BOOK.exercises.filter(e => e.ch === c).length;
  const next = BOOK.exercises.find(e => prog()[e.n] === undefined) ?? BOOK.exercises[0];
  const doneAll = Object.keys(prog()).length;
  h(`<h2>${esc(BOOK.title)}</h2>
    <p class="meta">${esc(BOOK.credit)}</p>
    <p class="meta">${BOOK.exercises.length} exercises in ${BOOK.chapters.length} chapters · ${doneAll} done</p>
    <button class="primary" id="cont">${doneAll ? 'Continue' : 'Start'}: exercise ${next.n}</button>
    <div class="chapters">${BOOK.sections.map((sec, si) => `<h3>Section ${si + 1}. ${esc(sec)}</h3>
      ${BOOK.chapters.filter(c => c.section === si).map(c => `<button class="chap" data-c="${c.n}"><span>${c.n}. ${esc(c.title)}</span><small>${done(c.n)} / ${total(c.n)}</small></button>`).join('')}`).join('')}</div>
    ${BUNDLED.exercises.length ? `<p class="hint">${esc(BOOK.credit)}</p>` : '<button class="ghost" id="books">All books</button>'}`);
  $('#cont').onclick = () => runCvc(next);
  document.getElementById('books')?.addEventListener('click', () => { BOOK = BUNDLED; store.cvcBook = undefined; save(); renderHeader(); runCourse(); });
  panel.querySelectorAll<HTMLButtonElement>('.chap').forEach(b => (b.onclick = () => {
    const c = +b.dataset.c!;
    runCvc(BOOK.exercises.find(e => e.ch === c && prog()[e.n] === undefined) ?? BOOK.exercises.find(e => e.ch === c)!);
  }));
}

function runCvc(ex: CvcEx) {
  const start = posFromFen(ex.startFen);
  const line = playLine(start, ex.line.uci)!;
  const endFen = line.fens[line.fens.length - 1];
  const sol = ex.solution ? playLine(posFromFen(endFen), ex.solution.uci) : null;
  const head = `<h2>Exercise ${ex.n}</h2>
    <p class="meta">Chapter ${ex.ch}: ${esc(chapterTitle(ex.ch))} · ${ex.ply} ply${ex.eco ? ' · ' + esc(ex.eco) : ''}${modeTag()}</p>
    <p class="prompt">${esc(ex.prompt)}</p>`;
  showFen(ex.startFen, 'white');
  note.textContent = `${toMove(ex.turn)} · the board won't move`;
  h(`${head}<button class="primary" id="go">${ex.material ? "I've got it. Ask me" : "I've worked it out. Show the answer"}</button>
    <button class="ghost" id="back">All chapters</button>`);
  $('#back').onclick = () => go('course');
  const t0 = Date.now();
  $('#go').onclick = () => (ex.material ? askMaterial() : reveal());

  function askMaterial() {
    const m = material(endFen);
    // Five choices in order, with the right one at a random place (not always the middle).
    const shift = Math.floor(Math.random() * 5);
    const opts = [0, 1, 2, 3, 4].map(k => m.diff - shift + k);
    const sq = finalQuestions(line, 'At the end, ').filter(q => q.kind === 'square').slice(0, 1);
    const qs: Q[] = [{ kind: 'choice', prompt: 'What is the material balance at the end? (pawn 1, knight 3, bishop 3, rook 5, queen 9)', options: opts.map(diffLabel), answer: diffLabel(m.diff) }, ...sq];
    let correct = 0;
    const ask = (i: number) => {
      if (i >= qs.length) return finish(correct / qs.length, false, `${correct} / ${qs.length}`);
      const q = qs[i];
      const fb = '<div id="fb"></div>';
      const nextBtn = (ok: boolean) => {
        if (ok) correct++;
        $('#fb').innerHTML = ok ? '<span class="ok">Correct</span>' : `<span class="bad">Not quite: the answer is ${esc(q.answer)}</span>`;
        const b = document.createElement('button'); b.className = 'primary';
        b.textContent = i + 1 < qs.length ? 'Next question' : 'See results';
        b.onclick = () => ask(i + 1); $('#fb').appendChild(b);
      };
      if (q.kind === 'choice') {
        h(`${head}<p class="q">${esc(q.prompt)}</p><div class="choices">${q.options.map(o => `<button data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>${fb}`);
        blankBoard('white', () => {});
        panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(b => (b.onclick = () => {
          panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => { x.disabled = true; if (x.dataset.o === q.answer) x.classList.add('right'); });
          if (b.dataset.o !== q.answer) b.classList.add('wrong');
          nextBtn(b.dataset.o === q.answer);
        }));
      } else {
        h(`${head}<p class="q">${esc(q.prompt)}</p><p class="instr">Click the square on the board.</p>${fb}`);
        note.textContent = 'Answer board: click a square';
        let answered = false;
        blankBoard('white', k => {
          if (answered) return; answered = true; onSquare = null;
          const ok = k === q.answer;
          cg.setAutoShapes(ok ? [circle(k, 'green')] : [circle(k, 'red'), circle(q.answer as Key, 'green')]);
          nextBtn(ok);
        });
      }
    };
    ask(0);
  }

  function reveal() {
    h(`${head}<p class="q">Answer</p><p class="instr">${esc(ex.answer)}</p>
      <p class="instr">Did you get it?</p>
      <div class="choices"><button id="yes">I got it</button><button id="no">I missed it</button></div>`);
    $('#yes').onclick = () => finish(1, true, 'Got it');
    $('#no').onclick = () => finish(0, true, 'Missed it');
  }

  function finish(score: number, selfGraded: boolean, big: string) {
    const secs = Math.round((Date.now() - t0) / 1000);
    const delta = record(asEx(ex), score, selfGraded);
    if (!retrying) prog()[ex.n] = score; save();
    const m = material(endFen);
    const lines: [string, Line][] = [['the moves', line]];
    if (sol) lines.push(['the answer key\'s moves', { san: sol.san, uci: sol.uci, fens: sol.fens }]);
    const idx = BOOK.exercises.indexOf(ex);
    const nextEx = BOOK.exercises[idx + 1] ?? BOOK.exercises[0];
    h(`<h2>Exercise ${ex.n}</h2>
      <div class="result"><div class="big">${esc(big)}</div>
      <div>${selfGraded ? 'Self-checked: unrated' : ratingLine(delta, 'Training: switch to Rated to count it')}</div><div class="meta">${secs} s</div></div>
      ${ex.material ? `<p class="instr"><b>Material at the end:</b> White ${esc(m.white)} · Black ${esc(m.black)} (${esc(diffLabel(m.diff))}).</p>` : ''}
      <p class="instr"><b>From the answer key:</b> ${esc(ex.answer)}</p>
      ${ex.notes ? `<details><summary>Notes from the book</summary><p class="hint">${esc(ex.notes)}</p></details>` : ''}
      <div class="replay">${lines.map(([n], j) => `<button data-l="${j}">Replay ${n}</button>`).join('')}</div>
      <div class="stepper"><button id="prev">◀</button><span id="mv"></span><button id="nxt">▶</button></div>
      <button class="primary" id="again">Next: exercise ${nextEx.n}</button>${retryBtn}
      <button class="ghost" id="back">All chapters</button>`);
    let L = line; let base = ex.startFen; let ply = -1; let offset = 0;
    const show = () => {
      const mv = document.getElementById('mv'); if (!mv) return;
      note.textContent = L === line ? 'Replay: the moves' : "Replay: the answer key's moves";
      if (ply < 0) { showFen(base, 'white'); mv.textContent = 'Start'; return; }
      const u = L.uci[ply];
      showFen(L.fens[ply], 'white', [u.slice(0, 2) as Key, u.slice(2, 4) as Key]);
      mv.textContent = formatLine([L.san[ply]], ex.turn, ply + offset).replace(/^(\d+)/, n => String(+n + ex.firstMoveNo - 1));
    };
    const play = (j: number) => {
      timers.splice(0).forEach(t => clearInterval(t));
      L = lines[j][1]; base = j === 0 ? ex.startFen : endFen; offset = j === 0 ? 0 : line.san.length; ply = -1; show();
      const iv = window.setInterval(() => { if (ply >= L.san.length - 1) return clearInterval(iv); ply++; show(); }, 900);
      timers.push(iv);
    };
    panel.querySelectorAll<HTMLButtonElement>('.replay button').forEach(b => (b.onclick = () => play(+b.dataset.l!)));
    $('#prev').onclick = () => { ply = Math.max(-1, ply - 1); show(); };
    $('#nxt').onclick = () => { ply = Math.min(L.san.length - 1, ply + 1); show(); };
    $('#again').onclick = () => { retrying = false; runCvc(nextEx); };
    $('#retry').onclick = () => retry(() => runCvc(ex));
    $('#back').onclick = () => go('course');
    play(0);
  }
}

// ---------- daily challenge (Lichess daily puzzle) ----------
async function runDaily() {
  const today = new Date().toLocaleDateString('en-CA');
  h(`<h2>Daily challenge</h2><p class="meta">Loading today's Lichess puzzle…</p>`);
  let ex: FollowEx | null = null;
  try {
    const r = await fetch('https://lichess.org/api/puzzle/daily', { headers: { Accept: 'application/json' } });
    const j = await r.json();
    // The game's moves as plain SAN; the puzzle starts after move initialPly (counted from 0).
    const sans = String(j.game.pgn).replace(/\{[^}]*\}/g, ' ').split(/\s+/).filter(t => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
    const pos = posFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    for (const san of sans.slice(0, j.puzzle.initialPly + 1)) if (!pos.playSan(san)) throw new Error('bad pgn');
    const startFen = pos.fen();
    const line = playLine(pos, j.puzzle.solution);
    if (!line) throw new Error('bad solution');
    ex = { type: 'follow', id: `daily-${j.puzzle.id}`, gameUrl: `https://lichess.org/training/${j.puzzle.id}`,
      lichessRating: j.puzzle.rating, startFen, turn: pos.turn, pieces: pos.pieces().length,
      rating: Math.round(600 + 140 * line.san.length + 0.25 * (j.puzzle.rating - 1500)),
      line, ...followQuestions(`daily-${j.puzzle.id}`, startFen, line), daily: today };
  } catch {
    // Offline or blocked: everyone still gets the same bundled exercise for the date.
    const n = [...today].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
    ex = { ...DB.follow[n % DB.follow.length], daily: today };
  }
  const done = store.daily[today];
  if (done) {
    showFen(ex.startFen, ex.turn);
    h(`<h2>Daily challenge · ${today}</h2>
      <div class="result"><div class="big">${done.score} / ${done.total}</div><div class="meta">${done.secs} s · come back tomorrow</div></div>
      <p class="instr">You've done today's challenge. A new one comes with tomorrow's Lichess daily puzzle.</p>
      <button class="primary" id="again">Train some more</button>${retryBtn}`);
    $('#again').onclick = () => go('follow');
    const dex = ex;
    $('#retry').onclick = () => retry(() => runLines(dex));
    return;
  }
  runLines(ex, (score, total, secs) => { store.daily[today] = { score, total, secs }; save(); R.track('daily', { date: today, id: ex!.id, score, total, secs }); });
}

// ---------- progress ----------
function runProfile() {
  showFen('8/8/8/8/8/8/8/8', 'white');
  const rated = store.history.filter(r => r.rated);
  const by = (t: string) => {
    const xs = store.history.filter(r => r.type === t);
    return xs.length ? `${Math.round((100 * xs.reduce((a, r) => a + r.score, 0)) / xs.length)}% over ${xs.length}` : 'none yet';
  };
  h(`<h2>My progress</h2>
    <div class="result"><div class="big">${store.rating}</div><div>${store.ratedCount} rated exercise${store.ratedCount === 1 ? '' : 's'}${store.ratedCount < 20 ? ' · provisional until 20' : ''}</div></div>
    <table><tr><th>Follow the moves</th><td>${by('follow')}</td></tr>
    <tr><th>Branches</th><td>${by('branch')}</td></tr>
    <tr><th>Rebuild the position</th><td>${by('recall')}</td></tr>
    <tr><th>Calculate or play?</th><td>${by('cop')}</td></tr>${store.history.some(r => r.type === 'cvc') ? `<tr><th>Chess Visualization Course</th><td>${by('cvc')}</td></tr>` : ''}</table>
    <h3>Recent rated results</h3>
    ${rated.length ? `<table>${rated.slice(0, 10).map(r => `<tr><td>${new Date(r.t).toLocaleDateString()}</td><td>${r.type}</td><td>${Math.round(r.score * 100)}%</td><td>${r.delta >= 0 ? '+' : ''}${r.delta}</td></tr>`).join('')}</table>` : '<p class="meta">Switch to Rated mode to start a rating.</p>'}
    <p class="meta">Progress is saved in this browser only (prototype).</p>
    <button class="ghost" id="reset">Reset my progress</button>
    <div id="beta"></div>`);
  renderBeta();
  $('#reset').onclick = () => {
    const b = $('#reset');
    if (b.dataset.sure) { localStorage.removeItem(KEY); location.reload(); }
    else { b.dataset.sure = '1'; b.textContent = 'Click again to erase everything'; }
  };
}

// ---------- beta study (January 2027) ----------
const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
function renderBeta() {
  const el = document.getElementById('beta'); if (!el) return;
  const p = R.participant();
  const code = new URLSearchParams(location.search).get('beta') ?? '';
  if (!p) {
    el.innerHTML = `<div class="beta"><h3>Beta study</h3>
      <p class="instr">If you've been given a beta code, you can help test whether this trainer improves chess thinking.</p>
      <details><summary>What is collected, and your choices</summary>
        <ul class="small">
          <li><b>Collected:</b> which exercises you start and finish, your answers' scores and times, your rating, daily challenge results, Calculate or Play decisions, the two assessments, and any problem you report.</li>
          <li><b>Never collected:</b> your name, email, or IP address. You're identified only by a random code made in this browser.</li>
          <li><b>Where it goes:</b> to the Elements of Chess server, used only for this study. Results are shared only as group totals.</li>
          <li><b>How long it's kept:</b> deleted 6 months after your last visit.</li>
          <li><b>Your choices:</b> taking part is voluntary. You can leave at any time from this page, and everything about you is deleted at once. The trainer works the same either way.</li>
          <li><b>Under 18:</b> please join only through your school or club, with a parent's or the school's OK.</li>
        </ul></details>
      <label class="small"><input type="checkbox" id="b-agree"> I've read this and agree to take part.</label>
      <div class="row"><input id="b-code" placeholder="Beta code" value="${esc(code)}" autocomplete="off" spellcheck="false"><button class="primary" id="b-join">Join the study</button></div>
      <p class="small bad" id="b-err"></p></div>`;
    $('#b-join').onclick = async () => {
      const err = $('#b-err');
      if (!($('#b-agree') as HTMLInputElement).checked) { err.textContent = 'Please tick the box to agree first.'; return; }
      err.textContent = 'Joining…';
      const msg = await R.join(($('#b-code') as HTMLInputElement).value);
      if (msg) { err.textContent = msg; return; }
      renderBeta();
    };
    return;
  }
  const baseForm = R.formFor(p, 'baseline'), postForm = R.formFor(p, 'post');
  const opens = R.postOpensAt(p);
  const resume = assessResume();
  el.innerHTML = `<div class="beta"><h3>Beta study <span class="meta">· code ${esc(p.cohort)}</span></h3>
    <table>
      <tr><th>1. Baseline assessment</th><td>${p.baseline ? `Done ${fmtDate(p.baseline.done)}` : resume?.phase === 'baseline' ? 'In progress' : '<b>Start here, before training</b>'}</td></tr>
      <tr><th>2. Train as you like</th><td>${p.baseline ? 'Any mode, any time' : 'After the baseline'}</td></tr>
      <tr><th>3. Final assessment</th><td>${p.post ? `Done ${fmtDate(p.post.done)}` : !p.baseline ? 'After the baseline' : Date.now() >= opens ? (resume?.phase === 'post' ? 'In progress' : '<b>Ready now</b>') : `Opens ${fmtDate(opens)}`}</td></tr>
    </table>
    ${!p.baseline ? `<button class="primary" id="b-start">${resume?.phase === 'baseline' ? 'Continue' : 'Start'} the baseline (about 15 minutes)</button>` : ''}
    ${p.baseline && !p.post && Date.now() >= opens ? `<button class="primary" id="b-start">${resume?.phase === 'post' ? 'Continue' : 'Start'} the final assessment (about 15 minutes)</button>` : ''}
    <p class="small meta">The assessments use exercises that never appear in training, with no hints or feedback until the end. Thank you for helping!</p>
    <button class="linkish small" id="b-leave">Leave the study and delete my data</button>
    <p class="small bad" id="b-err"></p></div>`;
  const st = document.getElementById('b-start');
  if (st) st.onclick = () => runAssessment(p.baseline ? 'post' : 'baseline', p.baseline ? postForm : baseForm);
  $('#b-leave').onclick = async () => {
    const b = $('#b-leave');
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Click again to leave and delete everything the study has about you'; return; }
    $('#b-err').textContent = 'Deleting…';
    if (await R.optOut()) { try { localStorage.removeItem(AKEY); } catch { /* ignore */ } renderBeta(); }
    else $('#b-err').textContent = 'Couldn\'t reach the study server, so nothing was deleted yet. Please try again when you\'re online.';
  };
}

// Assessment: one form, unassisted, no feedback until the end; progress survives a reload.
type AssessState = { phase: R.Phase; form: FormId; i: number; correct: number; asked: number; secs: number };
const AKEY = 'vt-assessment-progress';
const assessResume = (): AssessState | null => { try { return JSON.parse(localStorage.getItem(AKEY) || 'null'); } catch { return null; } };
function runAssessment(phase: R.Phase, form: FormId) {
  const f = ASSESS.forms[form];
  let st = assessResume();
  if (!st || st.phase !== phase || st.form !== form) st = { phase, form, i: 0, correct: 0, asked: 0, secs: 0 };
  const saveSt = () => { try { localStorage.setItem(AKEY, JSON.stringify(st)); } catch { /* ignore */ } };
  retrying = false;
  current = 'assessment';
  document.querySelectorAll<HTMLButtonElement>('#nav button').forEach(b => b.classList.remove('on'));
  const label = phase === 'baseline' ? 'Baseline assessment' : 'Final assessment';
  if (st.i === 0) {
    showFen('8/8/8/8/8/8/8/8', 'white');
    h(`<h2>${label}</h2>
      <p class="instr">${f.items.length} exercises: read the moves, see them in your head, then answer. There are no hints, no peeking and no feedback until the end, so just do your best. It takes about 15 minutes. If you have to stop, you can continue later from the Progress page.</p>
      <button class="primary" id="a-go">Begin</button>`);
    $('#a-go').onclick = () => item();
  } else item();
  function item() {
    const st2 = st!;
    if (st2.i >= f.items.length) return done();
    const ex = ASSESS_ITEMS.get(f.items[st2.i]);
    if (!ex) { st2.i++; saveSt(); return item(); }
    runLines(ex, (correct, total, secs) => {
      st2.i++; st2.correct += correct; st2.asked += total; st2.secs += secs; saveSt();
      R.track('assessment', { phase, form, form_version: f.version, scoring: ASSESS.scoring, item: ex.id, type: ex.type, index: st2.i, correct, total, secs });
      item();
    }, { label: `${label} · ${st2.i + 1} of ${f.items.length}` });
  }
  function done() {
    const st2 = st!;
    R.track('assessment', { phase, form, form_version: f.version, scoring: ASSESS.scoring, score: st2.asked ? st2.correct / st2.asked : 0,
      correct: st2.correct, asked: st2.asked, secs: st2.secs, items: f.items.length });
    R.markPhaseDone(phase, form);
    try { localStorage.removeItem(AKEY); } catch { /* ignore */ }
    void R.flush();
    showFen('8/8/8/8/8/8/8/8', 'white');
    h(`<h2>${label}: done</h2>
      <div class="result"><div class="big">${st2.correct} / ${st2.asked}</div><div class="meta">${Math.round(st2.secs / 60)} minutes</div></div>
      <p class="instr">${phase === 'baseline' ? `Thank you! Now train however you like. The final assessment opens on ${fmtDate(Date.now() + R.POST_AFTER_DAYS * 864e5)}, with different exercises.` : 'Thank you for finishing the study! Keep training as long as you like.'}</p>
      <button class="primary" id="again">Start training</button>`);
    $('#again').onclick = () => go('follow');
  }
}

// "Report a problem" on result screens (beta participants only).
function reportButton(mode: string, id: string) {
  if (!R.isParticipant()) return;
  const wrap = document.createElement('div');
  wrap.className = 'report';
  wrap.innerHTML = '<button class="linkish small">Report a problem with this exercise</button>';
  panel.appendChild(wrap);
  (wrap.firstElementChild as HTMLButtonElement).onclick = () => {
    wrap.innerHTML = `<textarea maxlength="500" rows="3" placeholder="What looks wrong? (wrong answer, illegal move, unclear question…)"></textarea>
      <div class="row"><button class="ghost small">Send</button><span class="small meta"></span></div>`;
    const ta = wrap.querySelector('textarea')!; ta.focus();
    wrap.querySelector('button')!.onclick = () => {
      const text = ta.value.trim(); if (!text) return;
      R.track('report', { mode, id, text: text.slice(0, 500) });
      void R.flush();
      wrap.innerHTML = '<span class="small ok">Thanks, sent.</span>';
    };
  };
}

// Silence unused-import warnings for types used only in JSON casts.
void posFromFen;
if (__CVC_PREVIEW__) $('#preview').hidden = false;
renderHeader();
// Beta participants who haven't done the baseline, and anyone arriving with ?beta=CODE,
// start on the Progress page where the study card is.
const betaLanding = new URLSearchParams(location.search).has('beta') || (R.isParticipant() && !R.participant()!.baseline);
if (setupToken) store.source = 'cvc';
go(store.source === 'cvc' ? 'course' : new URLSearchParams(location.search).get('lesson') === 'fork' ? 'cop' : betaLanding ? 'profile' : 'follow');
R.startSession(current);
