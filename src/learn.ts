// Calculate or Play: the teaching path (teaching spec Phases 2 and 3, built 2026-12-25 at
// Peter's request, ahead of the feature freeze's end).
//   1 Show      three short demonstrations, one calm, one sharp, one critical; no scoring
//   2 Together  the app answers the four checklist questions; the student makes the call
//   3 Try       the student answers the checklist, then makes the call; twin pairs
//   4 Mix       the call alone, then "What did you notice?"
//   5 Test      the full exercise (main.ts), rated
// Moving up: 4 of the last 5 calls right without hints. Moving back: two misses in a row
// returns to Together with an easier position, without any "failed" message. Any step can
// be chosen directly, so strong players can go straight to the test.
// Every position-specific sentence comes from the rules library or the stored engine
// analysis (src/signs.ts). The general teaching sentences are drafts for Peter to approve
// (marked DRAFT below).
import { Chess } from 'chess.js';
import type { DrawShape, Key, Color } from './board';
import { signsOf, pieceAt, winsText, listOf, SIGN_TEXT, type Sign, type SignDetail, type LineInfo } from './signs';
import { callVerdict, LABEL_NAME, CLOSE, BLUNDER, type CopLabel, type ScoredMove } from './explain';

export type LearnEx = { id: string; startFen: string; turn: Color; label: CopLabel; rating: number; moves: ScoredMove[];
  pass?: number | null; threat?: string | null; label3?: string; stable?: boolean;
  passLine?: LineInfo | null; tempting?: LineInfo | null; forcingCount?: number };
export type Twin = { id: string; a: LearnEx; b: LearnEx; critical: 'a' | 'b'; changed: string };
export type LearnState = { step: number; last: boolean[]; misses: number; together: number };
export type Ctx = {
  h: (html: string) => void;
  panel: HTMLElement; ctl: HTMLElement; note: HTMLElement;
  show: (fen: string, orientation: Color, lastMove?: [Key, Key]) => void;
  shapes: (s: DrawShape[]) => void;
  esc: (s: string) => string;
  pool: LearnEx[];
  twins: Twin[];
  pick: (pool: LearnEx[]) => LearnEx;
  state: () => LearnState;
  save: () => void;
  runTest: () => void;
  track: (kind: string, data: Record<string, unknown>) => void;
  chart: (moves: ScoredMove[], named: boolean, mine?: string) => string;
  newView: () => () => boolean; // starts a new view; returns live()
  /** Lets the student play one move for color on fen; after gets the move in UCI. */
  moveInput: (fen: string, color: Color, after: (uci: string) => void) => void;
  runLesson: () => void; // the fork lesson (src/lesson-fork.ts), outside the five steps
};

const strip = (t: string) => { const x = t.replace(/^(Yes|No): /, ''); return x[0].toUpperCase() + x.slice(1); };
// A sign in a sentence about the student: "you have a strong forcing move".
const said = (s: Sign) => SIGN_TEXT[s].replace(/^I have/, 'You have').toLowerCase();
const flipTurn = (fen: string) => { const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return f.join(' '); };
const STEPS = ['Show', 'Together', 'Try', 'Mix', 'Test'];
const LABELS: CopLabel[] = ['play', 'sharp', 'calculate'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const name = (l: CopLabel) => cap(LABEL_NAME[l]);

// DRAFT (Peter to approve): the checklist, used everywhere.
export const CHECKLIST: { sign: Sign; q: string }[] = [
  { sign: 'king-danger', q: 'Kings: is either king in danger?' },
  { sign: 'loose-piece', q: 'Loose pieces: is anything unprotected and attacked?' },
  { sign: 'their-threat', q: 'Their threat: what would they do if I passed?' },
  { sign: 'my-forcing-move', q: 'My forcing moves: does a check or capture win something?' },
];
// DRAFT: what each label means, in student words.
export const MEANING: Record<CopLabel, string> = {
  play: 'Calm: nothing is threatened. Play a good, safe move.',
  sharp: 'Sharp: danger is here, but several moves deal with it. Calculate.',
  calculate: 'Critical: one move matters. Calculate until you find it.',
};

export function pathBar(ctx: Ctx, current: number) {
  const st = ctx.state();
  // Optional and tucked away: practice (step 5) is the leading view, so the fold starts closed there.
  return `<details class="learnfold"${current < 5 ? ' open' : ''}><summary>Learn step by step (optional)</summary><div class="lessonrow"><button class="lessonbtn" id="lesson-fork">Lesson: the fork</button><span class="small">Start here if you are new.</span></div><div class="path" role="navigation" aria-label="Learning steps">${STEPS.map((s, i) =>
    `<button data-step="${i + 1}" class="${i + 1 === current ? 'on' : ''}${i + 1 < st.step ? ' done' : ''}">${i + 1}. ${s}</button>`).join('')}</div></details>`;
}
export function bindPath(ctx: Ctx) {
  const lb = document.getElementById('lesson-fork'); if (lb) lb.onclick = () => ctx.runLesson();
  ctx.panel.querySelectorAll<HTMLButtonElement>('.path button').forEach(b => (b.onclick = () => {
    const st = ctx.state(); st.step = +b.dataset.step!; st.last = []; st.misses = 0; ctx.save(); runStep(ctx);
  }));
}
export function runStep(ctx: Ctx) {
  const st = ctx.state();
  if (st.step === 1) return show(ctx);
  if (st.step === 2) return together(ctx);
  if (st.step === 3) return tryIt(ctx);
  if (st.step === 4) return mix(ctx);
  return ctx.runTest();
}

// ---------- shared pieces ----------
function moveArrow(uci: string | null, brush: DrawShape['brush']): DrawShape[] {
  return uci ? [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }] : [];
}
/** The evidence for each sign, as one sentence and the squares to mark. */
function evidence(e: LearnEx, d: SignDetail, sign: Sign): { yes: boolean; text: string; shapes: DrawShape[] } {
  const yes = d.signs.includes(sign);
  if (sign === 'king-danger') {
    if (!yes) return { yes, text: 'No: there is no checkmate in the air for either side.', shapes: [] };
    const best = e.moves[0];
    if (d.myMate) return { yes, text: `Yes: you have a forced checkmate, starting ${best[1]}.`, shapes: moveArrow(best[0], 'blue') };
    return { yes, text: `Yes: if you passed, they would play ${d.threat} and give checkmate.`, shapes: moveArrow(d.threatUci, 'red') };
  }
  if (sign === 'loose-piece') {
    if (!yes) return { yes, text: 'No: nothing is unprotected and attacked.', shapes: [] };
    const sq = d.mine ?? d.theirs!;
    const both = d.mine && d.theirs ? ` So is ${pieceAt(e.startFen, d.theirs)}.` : '';
    return { yes, text: `Yes: ${pieceAt(e.startFen, sq)} can be won.${both}`, shapes: [d.mine, d.theirs].filter(Boolean).map(s => ({ orig: s!, brush: 'yellow' as const })) };
  }
  if (sign === 'their-threat') {
    if (!yes) {
      const pl = e.passLine;
      return { yes, text: pl?.sans[0] ? `No: if you passed, their best is ${pl.sans[0]}, and it wins nothing.` : 'No: if you passed, they would win nothing.', shapes: [] };
    }
    return { yes, text: `Yes: if you passed, they would play ${d.threat} and ${winsText(d.threatWins, d.threatGives, d.threatMate)}.`, shapes: moveArrow(d.threatUci, 'red') };
  }
  if (!yes) {
    // Report bug 6: name the most tempting check or capture and show why it fails.
    const t = e.tempting;
    if (!e.forcingCount && !t) return { yes, text: 'No: you have no checks or captures.', shapes: [] };
    if (!t || t.sans.length < 2) return { yes, text: 'No: none of your checks or captures wins anything.', shapes: [] };
    const after = t.sans.slice(1, 3).join(' ');
    const lost = t.net < 0 ? `you lose ${listOf(t.mine.filter((x, i) => i < t.mine.length).map(p => `a ${p}`))}${t.theirs.length ? ` and only get ${listOf(t.theirs.map(p => `a ${p}`))}` : ''}` : `it does less than ${e.moves[0][1]}`;
    return { yes, text: `No: ${t.sans[0]} looks tempting, but after ${after}, ${lost}.`, shapes: moveArrow(t.uci[0], 'red') };
  }
  return { yes, text: `Yes: ${d.forcing} is much stronger than any quiet move.`, shapes: moveArrow(e.moves[0][0], 'blue') };
}
/** Three hint levels for the call: where to look, which piece, the idea. */
function hints(e: LearnEx, d: SignDetail): { text: string; shapes: DrawShape[] }[] {
  const main: Sign | undefined = (['their-threat', 'king-danger', 'loose-piece', 'my-forcing-move'] as Sign[]).find(s => d.signs.includes(s));
  if (!main) {
    const big = e.moves.filter(m => m[3] > BLUNDER).length;
    const close = e.moves.filter(m => m[3] <= CLOSE).length;
    return [
      { text: 'Go through all four questions. Is anything attacked, for either side?', shapes: [] },
      { text: 'No piece is loose and there is no threat to answer.', shapes: [] },
      e.label === 'sharp'
        ? { text: `Still, ${big} of your ${e.moves.length} moves lose more than ${BLUNDER} points, and only ${close} keep the balance.`, shapes: [] }
        : { text: `${close} of your ${e.moves.length} moves are about equally good.`, shapes: [] },
    ];
  }
  const ev = evidence(e, d, main);
  const where = main === 'loose-piece' ? (d.mine ?? d.theirs!) : main === 'my-forcing-move' ? e.moves[0][0].slice(0, 2) : (d.threatUci ?? e.moves[0][0]).slice(0, 2);
  const file = where[0], side = 'abcd'.includes(file) ? 'queenside' : 'kingside';
  return [
    { text: `Look at the ${side}, around ${where}.`, shapes: [{ orig: where, brush: 'yellow' }] },
    { text: `Look at ${pieceAt(e.startFen, where)}.`, shapes: [{ orig: where, brush: 'yellow' }] },
    { text: strip(ev.text), shapes: ev.shapes },
  ];
}
/** Why the position has its label, from the move scores and the signs. */
function reason(e: LearnEx, d: SignDetail): string {
  const close = e.moves.filter(m => m[3] <= CLOSE).length, big = e.moves.filter(m => m[3] > BLUNDER).length;
  const gap = e.moves[1] ? Math.round(e.moves[1][3]) : 0;
  const signs = d.signs.filter(s => s !== 'nothing-urgent').map(s => said(s));
  const base = e.label === 'calculate' ? `Only ${e.moves[0][1]} works: the next best move gives up ${gap} points.`
    : e.label === 'sharp' ? `${close} moves keep the balance, but ${big} lose more than ${BLUNDER} points.`
    : `${close} of your ${e.moves.length} moves are about equally good, and nothing is threatened.`;
  if (!signs.length && e.label === 'sharp') return `${base} None of the four signs shows here: the danger is in the moves themselves, because most of them lose. When many moves lose, calculate.`;
  return signs.length ? `${base} Signs: ${signs.join('; ')}.` : base;
}
function record(ctx: Ctx, ok: boolean, hinted: boolean) {
  const st = ctx.state();
  st.last = [...st.last, ok && !hinted].slice(-5);
  st.misses = ok ? 0 : st.misses + 1;
  ctx.save();
}
/** Moving up and back, after a scored call in Try or Mix. Returns a message, or ''. */
function progress(ctx: Ctx): string {
  const st = ctx.state();
  if (st.misses >= 2) { st.step = 2; st.misses = 0; st.last = []; st.together = 0; ctx.save(); return 'back'; }
  if (st.last.length >= 5 && st.last.filter(Boolean).length >= 4) { st.step++; st.last = []; ctx.save(); return 'up'; }
  return '';
}
// Automated browser tests (dev server only) read the current position from here.
const devHook = (e: LearnEx) => { if (import.meta.env.DEV) (window as unknown as { __vtLearn?: LearnEx }).__vtLearn = e; };
const callButtons = (disabled = false) => `<div class="choices big3">${LABELS.map(l => `<button data-c="${l}" data-tip="${MEANING[l]}"${disabled ? ' disabled' : ''}>${name(l)}</button>`).join('')}</div>`;

// ---------- Phase 2: the help panel ----------
// After a wrong call: one sentence and one highlight, then Try again, Hint, Show me why,
// Show the answer, One like this. The answer is never shown before a retry is offered.
/** Report bug 4: one prompt about this position instead of "check the questions again". */
function nudge(e: LearnEx, d: SignDetail): string {
  if (d.threatUci) return `Pass, and look at what ${pieceAt(e.startFen, d.threatUci.slice(0, 2))} can do.`;
  if (d.myMate) return `Look at the enemy king. Do you have a check that ends the game?`;
  if (d.theirs) return `Look at ${pieceAt(e.startFen, d.theirs)}. Can you take it safely?`;
  if (d.forcing) return `Look at ${pieceAt(e.startFen, e.moves[0][0].slice(0, 2))}. Does it have a strong check or capture?`;
  if (e.label === 'sharp') return 'Count your moves that do not lose something.';
  return 'Pass. Can they win anything? Can you?';
}
/** Report bug 3: why the position has its label, compared with the call the student made. */
export function whyLabel(e: LearnEx, d: SignDetail, chose: CopLabel): string {
  const work = e.moves.filter(m => m[3] <= CLOSE).map(m => m[1]);
  const not = chose !== e.label ? `, not ${LABEL_NAME[chose]}` : '';
  if (e.label === 'calculate') return `Only ${e.moves[0][1]} works; every other move gives something away. That makes it critical${not}.`;
  if (e.label === 'sharp') {
    const danger = d.threat ? `If you pass, ${d.threat} would ${winsText(d.threatWins, d.threatGives, d.threatMate)}. ` : '';
    return `${danger}Several moves hold (${listOf(work.slice(0, 4))}), but many others lose. That makes it sharp${not}.`;
  }
  return `Nothing is threatened and nothing can be won, so many moves are fine. That makes it calm${not}.`;
}
function helpPanel(ctx: Ctx, e: LearnEx, d: SignDetail, opts: { retry: () => void; next: (sameLabel?: CopLabel) => void; onHint: () => void; chose: CopLabel }) {
  const hs = hints(e, d);
  let level = 0;
  const box = document.getElementById('help')!;
  ctx.panel.querySelectorAll<HTMLElement>('#tg-hint, #tr-hint, #mx-hint, #tg-out, #tr-out, #mx-out').forEach(x => (x.hidden = true));
  box.innerHTML = `<p class="bad">Not quite. ${ctx.esc(nudge(e, d))}</p>
    <div class="helpbtns"><button id="hp-retry" class="primary">Try again</button><button id="hp-hint">Hint</button>
    <button id="hp-why">Show me why</button><button id="hp-ans">Show the answer</button><button id="hp-like">One like this</button></div>
    <p id="hp-out" class="instr"></p>`;
  ctx.shapes(hs[0].shapes);
  const out = document.getElementById('hp-out')!;
  document.getElementById('hp-retry')!.onclick = () => opts.retry();
  document.getElementById('hp-hint')!.onclick = () => {
    opts.onHint();
    const hnt = hs[Math.min(level, 2)]; level++;
    out.textContent = `Hint ${Math.min(level, 3)} of 3: ${hnt.text}`;
    ctx.shapes(hnt.shapes);
    if (level >= 3) (document.getElementById('hp-hint') as HTMLButtonElement).disabled = true;
  };
  document.getElementById('hp-why')!.onclick = () => {
    opts.onHint();
    out.textContent = whyLabel(e, d, opts.chose);
    ctx.shapes(d.threatUci ? moveArrow(d.threatUci, 'red') : e.label === 'calculate' ? moveArrow(e.moves[0][0], 'blue') : []);
  };
  document.getElementById('hp-ans')!.onclick = () => {
    opts.onHint();
    out.innerHTML = `<b>${name(e.label)}.</b> ${ctx.esc(reason(e, d))}${ctx.chart(e.moves, true)}`;
    ctx.shapes(d.signs.includes('their-threat') ? moveArrow(d.threatUci, 'red') : moveArrow(e.moves[0][0], 'blue'));
    (document.getElementById('hp-retry') as HTMLButtonElement).textContent = 'Next position';
    document.getElementById('hp-retry')!.onclick = () => opts.next();
  };
  document.getElementById('hp-like')!.onclick = () => opts.next(e.label);
}

// ---------- Step 1: Show ----------
// DRAFT text throughout. Three positions, one of each label, each in a few frames.
function demoPositions(ctx: Ctx): LearnEx[] {
  const by = (l: CopLabel, want: (d: SignDetail) => boolean) => ctx.pool.filter(e => e.label === l && want(signsOf(e))).sort((a, b) => a.rating - b.rating)[0]
    ?? ctx.pool.find(e => e.label === l)!;
  return [
    by('play', d => d.signs[0] === 'nothing-urgent'),
    by('sharp', d => d.signs.includes('their-threat')),
    by('calculate', d => d.signs.includes('my-forcing-move') || d.signs.includes('their-threat')),
  ].filter(Boolean);
}
function show(ctx: Ctx) {
  const live = ctx.newView();
  const demos = demoPositions(ctx);
  let i = 0, f = 0;
  const frames = (e: LearnEx) => {
    const d = signsOf(e);
    const threat = evidence(e, d, 'their-threat'), loose = evidence(e, d, 'loose-piece'), forcing = evidence(e, d, 'my-forcing-move');
    return [
      { t: 'Before you choose a move, ask one question: how much danger is here?', s: [] as DrawShape[], chart: false },
      { t: `The pass test. Imagine it is their move instead. ${strip(threat.text)}`, s: threat.shapes, chart: false },
      { t: `Loose pieces. ${strip(loose.text)}`, s: loose.shapes, chart: false },
      { t: `Your forcing moves. ${strip(forcing.text)}`, s: forcing.shapes, chart: false },
      { t: `${MEANING[e.label]} ${reason(e, d).split(' Signs:')[0]}`, s: [], chart: true },
    ];
  };
  const draw = () => {
    if (!live()) return;
    const e = demos[i], fr = frames(e)[f];
    ctx.show(e.startFen, e.turn);
    ctx.shapes(fr.s);
    ctx.note.textContent = `${e.turn === 'white' ? 'White' : 'Black'} to move · example ${i + 1} of ${demos.length}`;
    ctx.h(`${pathBar(ctx, 1)}<h2>${i === 0 && f === 0 ? 'Calm, sharp or critical?' : `Example ${i + 1}: ${f === 4 ? name(e.label) : 'what is going on?'}`}</h2>
      <p class="instr">${ctx.esc(fr.t)}</p>${fr.chart ? ctx.chart(e.moves, true) : ''}
      <p class="meta">Step ${f + 1} of 5 · no score here</p>
      <div class="ctlrow"><button id="sh-back"${i === 0 && f === 0 ? ' disabled' : ''}>Back</button><button class="primary" id="sh-next">${i === demos.length - 1 && f === 4 ? 'Work one out together' : 'Next'}</button></div>`);
    bindPath(ctx);
    document.getElementById('sh-back')!.onclick = () => { if (f > 0) f--; else if (i > 0) { i--; f = 4; } draw(); };
    document.getElementById('sh-next')!.onclick = () => {
      if (f < 4) f++; else if (i < demos.length - 1) { i++; f = 0; } else { const st = ctx.state(); st.step = 2; ctx.save(); return runStep(ctx); }
      draw();
    };
  };
  draw();
}

// ---------- Step 2: Together ----------
function easier(ctx: Ctx, l?: CopLabel) {
  const pool = ctx.pool.filter(e => !l || e.label === l);
  const sorted = [...pool].sort((a, b) => a.rating - b.rating);
  return ctx.pick(sorted.slice(0, Math.max(12, Math.floor(sorted.length / 3))));
}
function nextLabel(ctx: Ctx): CopLabel {
  const have = LABELS.filter(l => ctx.pool.some(e => e.label === l));
  return have[Math.floor(Math.random() * have.length)];
}
function together(ctx: Ctx, forced?: LearnEx) {
  const live = ctx.newView();
  const e = forced ?? easier(ctx, nextLabel(ctx));
  const d = signsOf(e);
  devHook(e);
  let q = 0, hinted = false;
  ctx.show(e.startFen, e.turn);
  ctx.note.textContent = `${e.turn === 'white' ? 'White' : 'Black'} to move · together`;
  const draw = () => {
    if (!live()) return;
    const done = CHECKLIST.slice(0, q).map(c => { const ev = evidence(e, d, c.sign); return `<li><b>${ctx.esc(c.q)}</b><br>${ctx.esc(ev.text)}</li>`; }).join('');
    const ev = q > 0 ? evidence(e, d, CHECKLIST[q - 1].sign) : null;
    ctx.shapes(ev ? ev.shapes : []);
    ctx.h(`${pathBar(ctx, 2)}<h2>Let's work it out together</h2>
      <p class="instr">We go through the four questions. Then you make the call.</p>
      <ol class="check">${done}</ol>
      ${q < 4 ? `<button class="primary" id="tg-next">${q === 0 ? 'Start: question 1' : `Question ${q + 1}`}</button>`
        : `<p class="q">Your call: calm, sharp or critical?</p>${callButtons()}<button class="ghost" id="tg-hint">Hint</button><p id="tg-out" class="instr"></p><div id="help"></div>`}
      <p class="meta">No score here.</p>`);
    bindPath(ctx);
    if (q < 4) { document.getElementById('tg-next')!.onclick = () => { q++; draw(); }; return; }
    const hs = hints(e, d); let lv = 0;
    document.getElementById('tg-hint')!.onclick = () => { hinted = true; const x = hs[Math.min(lv++, 2)]; document.getElementById('tg-out')!.textContent = x.text; ctx.shapes(x.shapes); };
    ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(b => (b.onclick = () => {
      const v = callVerdict(b.dataset.c as CopLabel, e.label);
      ctx.track('learn', { step: 2, id: e.id, label: e.label, call: b.dataset.c, call_pts: v.pts, hinted });
      if (v.pts < 1) {
        ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => (x.disabled = true));
        return helpPanel(ctx, e, d, { chose: b.dataset.c as CopLabel, retry: () => { ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => (x.disabled = false)); document.getElementById('help')!.innerHTML = ''; ctx.shapes([]); ctx.panel.querySelectorAll<HTMLElement>('#tg-hint, #tr-hint, #mx-hint, #tg-out, #tr-out, #mx-out').forEach(x => (x.hidden = false)); },
          next: l => together(ctx, l ? easier(ctx, l) : undefined), onHint: () => { hinted = true; } });
      }
      const st = ctx.state(); st.together++; ctx.save();
      document.getElementById('help')!.innerHTML = `<p class="ok">Right: ${ctx.esc(name(e.label))}.</p><p class="instr">${ctx.esc(reason(e, d))}</p>${ctx.chart(e.moves, true)}
        <div class="ctlrow"><button id="tg-again">Another together</button><button class="primary" id="tg-try">${st.together >= 2 ? 'Try on my own' : 'One more together'}</button></div>`;
      ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => (x.disabled = true));
      document.getElementById('tg-again')!.onclick = () => together(ctx);
      document.getElementById('tg-try')!.onclick = () => { if (st.together >= 2) { st.step = 3; st.last = []; st.misses = 0; ctx.save(); runStep(ctx); } else together(ctx); };
    }));
  };
  draw();
}

// ---------- Step 3: Try ----------
let tryCount = 0;
function tryIt(ctx: Ctx, forced?: LearnEx) {
  tryCount++;
  if (!forced && ctx.twins.length && tryCount % 4 === 0) return twin(ctx);
  const live = ctx.newView();
  const e = forced ?? ctx.pick(ctx.pool.filter(x => x.label === nextLabel(ctx)));
  const d = signsOf(e);
  devHook(e);
  let q = 0, hinted = false, wrongChecks = 0;
  const answers: string[] = [];
  ctx.show(e.startFen, e.turn);
  ctx.note.textContent = `${e.turn === 'white' ? 'White' : 'Black'} to move · your turn`;
  const draw = () => {
    if (!live()) return;
    ctx.h(`${pathBar(ctx, 3)}<h2>Your turn</h2>
      <p class="instr">Answer the four questions, then make the call.</p>
      <ol class="check">${answers.join('')}</ol>
      ${q < 4 && CHECKLIST[q].sign === 'their-threat'
        ? `<p class="q">${ctx.esc(CHECKLIST[q].q)}</p><p class="instr">It is their move now. Play the move they would like most, or say there is nothing.</p><div class="choices"><button data-a="nothing">Nothing: no threat</button></div>`
        : q < 4 ? `<p class="q">${ctx.esc(CHECKLIST[q].q)}</p><div class="choices"><button data-a="yes">Yes</button><button data-a="no">No</button></div>`
        : `<p class="q">Your call: calm, sharp or critical?</p>${callButtons()}<button class="ghost" id="tr-hint">Hint</button><p id="tr-out" class="instr"></p>`}
      <div id="help"></div>`);
    bindPath(ctx);
    if (q < 4 && CHECKLIST[q].sign === 'their-threat') {
      // Report bug 5: "what would they do?" is answered by playing their move.
      const ev = evidence(e, d, 'their-threat');
      const them: Color = e.turn === 'white' ? 'black' : 'white';
      const fen = flipTurn(e.startFen);
      ctx.note.textContent = `Pretend you passed: ${them === 'white' ? 'White' : 'Black'} to move`;
      const answer = (ok: boolean, lead: string) => {
        if (!ok) wrongChecks++;
        answers.push(`<li class="${ok ? 'ok' : 'bad'}"><b>${ctx.esc(CHECKLIST[q].q)}</b> ${ok ? '✓' : '✗'}<br>${ctx.esc(lead + strip(ev.text))}</li>`);
        q++;
        ctx.show(e.startFen, e.turn);
        ctx.note.textContent = `${e.turn === 'white' ? 'White' : 'Black'} to move · your turn`;
        draw(); ctx.shapes(ev.shapes);
      };
      if (new Chess(e.startFen, { skipValidation: true }).isCheck()) { answer(true, 'You are in check, so passing is not possible. '); return; }
      ctx.moveInput(fen, them, uci => {
        if (!live()) return;
        if (d.threatUci) answer(uci.slice(0, 4) === d.threatUci, uci.slice(0, 4) === d.threatUci ? 'Yes. ' : 'They have something stronger. ');
        else answer(false, 'That wins nothing. ');
      });
      ctx.panel.querySelector<HTMLButtonElement>('[data-a="nothing"]')!.onclick = () =>
        answer(!d.threatUci, d.threatUci ? 'There is a threat. ' : 'Right. ');
      return;
    }
    if (q < 4) {
      ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(b => (b.onclick = () => {
        const ev = evidence(e, d, CHECKLIST[q].sign);
        const ok = (b.dataset.a === 'yes') === ev.yes;
        if (!ok) wrongChecks++;
        answers.push(`<li class="${ok ? 'ok' : 'bad'}"><b>${ctx.esc(CHECKLIST[q].q)}</b> ${ok ? '✓' : '✗'}<br>${ctx.esc(ev.text)}</li>`);
        ctx.shapes(ev.shapes);
        q++; draw(); ctx.shapes(ev.shapes);
      }));
      return;
    }
    const hs = hints(e, d); let lv = 0;
    document.getElementById('tr-hint')!.onclick = () => { hinted = true; const x = hs[Math.min(lv++, 2)]; document.getElementById('tr-out')!.textContent = `Hint ${Math.min(lv, 3)} of 3: ${x.text}`; ctx.shapes(x.shapes); };
    let first = true;
    ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(b => (b.onclick = () => {
      const v = callVerdict(b.dataset.c as CopLabel, e.label);
      if (first) { record(ctx, v.pts === 1, hinted); ctx.track('learn', { step: 3, id: e.id, label: e.label, call: b.dataset.c, call_pts: v.pts, hinted, wrong_checks: wrongChecks }); }
      ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => (x.disabled = true));
      if (v.pts < 1 && first) {
        first = false;
        return helpPanel(ctx, e, d, { chose: b.dataset.c as CopLabel, retry: () => { ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => (x.disabled = false)); document.getElementById('help')!.innerHTML = ''; ctx.shapes([]); ctx.panel.querySelectorAll<HTMLElement>('#tg-hint, #tr-hint, #mx-hint, #tg-out, #tr-out, #mx-out').forEach(x => (x.hidden = false)); },
          next: l => afterCall(ctx, () => tryIt(ctx, l ? ctx.pick(ctx.pool.filter(x => x.label === l && x.id !== e.id)) : undefined)), onHint: () => { hinted = true; } });
      }
      first = false;
      document.getElementById('help')!.innerHTML = `<p class="${v.pts === 1 ? 'ok' : v.pts ? '' : 'bad'}">${ctx.esc(v.pts === 1 ? `Right: ${name(e.label)}.` : v.text)}</p><p class="instr">${ctx.esc(reason(e, d))}</p>${ctx.chart(e.moves, true)}
        <div class="ctlrow"><button class="primary" id="tr-next">Next position</button></div>`;
      document.getElementById('tr-next')!.onclick = () => afterCall(ctx, () => tryIt(ctx));
    }));
  };
  draw();
}
/** After a scored call: move up, move back, or carry on. */
function afterCall(ctx: Ctx, carryOn: () => void) {
  const p = progress(ctx);
  if (!p) return carryOn();
  const st = ctx.state();
  ctx.newView();
  ctx.shapes([]);
  ctx.h(`${pathBar(ctx, st.step)}<h2>${p === 'up' ? 'Nice work' : "Let's look at one together"}</h2>
    <p class="instr">${p === 'up' ? `You called 4 of your last 5 without hints. Next step: ${STEPS[st.step - 1]}.` : 'We will go through the next one step by step.'}</p>
    <button class="primary" id="pg-go">Continue</button>`);
  bindPath(ctx);
  document.getElementById('pg-go')!.onclick = () => (p === 'back' ? together(ctx, easier(ctx)) : runStep(ctx));
}

// ---------- Twins (inside Try) ----------
function twin(ctx: Ctx) {
  const live = ctx.newView();
  const t = ctx.twins[Math.floor(Math.random() * ctx.twins.length)];
  let side: 'a' | 'b' = 'a';
  const draw = (picked?: 'a' | 'b') => {
    if (!live()) return;
    const e = t[side];
    ctx.show(e.startFen, t.a.turn);
    ctx.shapes([]);
    ctx.note.textContent = `Position ${side.toUpperCase()} · ${e.turn === 'white' ? 'White' : 'Black'} to move`;
    const res = picked ? (() => {
      const ok = picked === t.critical; const crit = t[t.critical]; const d = signsOf(crit);
      return `<p class="${ok ? 'ok' : 'bad'}">${ok ? 'Right.' : 'Not this time.'} Position ${t.critical.toUpperCase()} is the ${LABEL_NAME[crit.label]} one.</p>
        <p class="instr"><b>What changed:</b> ${ctx.esc(t.changed)}</p><p class="instr">${ctx.esc(reason(crit, d))}</p>
        <div class="ctlrow"><button class="primary" id="tw-next">Next position</button></div>`;
    })() : `<p class="q">Which one needs calculation?</p><div class="choices"><button data-p="a">Position A</button><button data-p="b">Position B</button></div>`;
    ctx.h(`${pathBar(ctx, 3)}<h2>Twins</h2>
      <p class="instr">These two positions differ by one move. One is calm. The other is not. Look at both.</p>
      <div class="replay"><button id="tw-a" class="${side === 'a' ? 'on' : ''}">Position A</button><button id="tw-b" class="${side === 'b' ? 'on' : ''}">Position B</button></div>${res}`);
    bindPath(ctx);
    document.getElementById('tw-a')!.onclick = () => { side = 'a'; draw(picked); };
    document.getElementById('tw-b')!.onclick = () => { side = 'b'; draw(picked); };
    if (!picked) ctx.panel.querySelectorAll<HTMLButtonElement>('[data-p]').forEach(b => (b.onclick = () => {
      const p = b.dataset.p as 'a' | 'b';
      record(ctx, p === t.critical, false);
      ctx.track('learn', { step: 3, twin: t.id, picked: p, ok: p === t.critical });
      side = t.critical; draw(p);
    }));
    else document.getElementById('tw-next')!.onclick = () => afterCall(ctx, () => tryIt(ctx));
  };
  draw();
}

// ---------- Step 4: Mix ----------
const NOTICE: Sign[] = ['king-danger', 'loose-piece', 'their-threat', 'my-forcing-move', 'nothing-urgent'];
function mix(ctx: Ctx, forced?: LearnEx) {
  const live = ctx.newView();
  const e = forced ?? ctx.pick(ctx.pool.filter(x => x.label === nextLabel(ctx)));
  const d = signsOf(e);
  devHook(e);
  let hinted = false;
  ctx.show(e.startFen, e.turn);
  ctx.shapes([]);
  ctx.note.textContent = `${e.turn === 'white' ? 'White' : 'Black'} to move`;
  ctx.h(`${pathBar(ctx, 4)}<h2>Calm, sharp or critical?</h2>
    <p class="instr">No checklist on screen now. Take your time.</p>
    ${callButtons()}<button class="ghost" id="mx-hint">Hint</button><p id="mx-out" class="instr"></p><div id="help"></div>`);
  bindPath(ctx);
  const hs = hints(e, d); let lv = 0;
  document.getElementById('mx-hint')!.onclick = () => { hinted = true; const x = hs[Math.min(lv++, 2)]; document.getElementById('mx-out')!.textContent = `Hint ${Math.min(lv, 3)} of 3: ${x.text}`; ctx.shapes(x.shapes); };
  let first = true;
  ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(b => (b.onclick = () => {
    if (!live()) return;
    const call = b.dataset.c as CopLabel;
    const v = callVerdict(call, e.label);
    ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => (x.disabled = true));
    if (v.pts < 1 && first) {
      first = false;
      record(ctx, false, hinted);
      ctx.track('learn', { step: 4, id: e.id, label: e.label, call, call_pts: v.pts, hinted });
      return helpPanel(ctx, e, d, { chose: call, retry: () => { ctx.panel.querySelectorAll<HTMLButtonElement>('.choices button').forEach(x => (x.disabled = false)); document.getElementById('help')!.innerHTML = ''; ctx.shapes([]); ctx.panel.querySelectorAll<HTMLElement>('#tg-hint, #tr-hint, #mx-hint, #tg-out, #tr-out, #mx-out').forEach(x => (x.hidden = false)); },
        next: l => afterCall(ctx, () => mix(ctx, l ? ctx.pick(ctx.pool.filter(x => x.label === l && x.id !== e.id)) : undefined)), onHint: () => { hinted = true; } });
    }
    const scored = first; first = false;
    // "What did you notice?": feedback on the reason, not only the call.
    document.getElementById('help')!.innerHTML = `<p class="q">What did you notice? Pick all that apply.</p>
      <div class="notice">${NOTICE.map(s => `<label><input type="checkbox" value="${s}"> ${SIGN_TEXT[s]}</label>`).join('')}</div>
      <button class="primary" id="mx-done">Check</button>`;
    document.getElementById('mx-done')!.onclick = () => {
      const picked = [...ctx.panel.querySelectorAll<HTMLInputElement>('.notice input:checked')].map(x => x.value as Sign);
      const real = d.signs;
      const saw = picked.filter(s => real.includes(s)), missed = real.filter(s => !picked.includes(s)), extra = picked.filter(s => !real.includes(s));
      const reasonOk = missed.length === 0 && extra.length === 0;
      if (scored) { record(ctx, v.pts === 1, hinted); ctx.track('learn', { step: 4, id: e.id, label: e.label, call, call_pts: v.pts, hinted, noticed: picked, reason_ok: reasonOk }); }
      // The threat sentence repeats the king sentence when the threat is a check.
      const evs = real.filter(s => s !== 'nothing-urgent' && !(s === 'their-threat' && real.includes('king-danger') && d.threat && /[+#]/.test(d.threat))).map(s => evidence(e, d, s));
      ctx.shapes(evs.flatMap(x => x.shapes));
      document.getElementById('help')!.innerHTML = `<p class="${v.pts === 1 ? 'ok' : v.pts ? '' : 'bad'}">${ctx.esc(v.pts === 1 ? `Right call: ${name(e.label)}.` : v.text)}</p>
        <p class="instr">${reasonOk ? 'And you saw exactly why.' : `${saw.length ? `You saw: ${saw.map(s => said(s)).join(', ')}. ` : ''}${missed.length ? `You missed: ${missed.map(s => said(s)).join(', ')}. ` : ''}${extra.length ? `Not in this position: ${extra.map(s => said(s)).join(', ')}.` : ''}`}</p>
        <ul class="small">${evs.map(x => `<li>${ctx.esc(strip(x.text))}</li>`).join('') || `<li>${ctx.esc(reason(e, d))}</li>`}</ul>
        ${ctx.chart(e.moves, true)}
        <div class="ctlrow"><button class="primary" id="mx-next">Next position</button></div>`;
      document.getElementById('mx-next')!.onclick = () => afterCall(ctx, () => mix(ctx));
    };
  }));
}
