// The fork lesson (teaching report, 2026-12-25, Part 3). A separate lesson, outside the
// five steps of Calculate or Play. The student passes, finds the opponent's fork by hand,
// watches what it wins, finds two moves that stop it, sees the same board with one rook
// moved, decides play or calculate for both, and only then meets the word "sharp".
// No scores, timers, numbers or move bars. At most two short sentences per screen.
// White stays at the bottom the whole time (Peter, 2026-12-25).
// Engine lines: src/lessons/fork.json, made by scripts/analyse-cop-lines.py.
import { Chess } from 'chess.js';
import { createBoard, pieceSvg, type Board, type Key, type Color, type DrawShape, type Role } from './board';
import { posFromFen } from './chesslogic';
import data from './lessons/fork.json';

type Line = { san: string; sans: string[]; uci: string[]; mine: string[]; theirs: string[]; net: number; works?: boolean };
const D = data as unknown as { A: string; B: string; white: Record<string, Line>; passA: Record<string, Line>; passB: Record<string, Line> };

export type LessonCtx = {
  cg: Board;
  h: (html: string) => void;
  note: HTMLElement;
  esc: (s: string) => string;
  newView: () => () => boolean;
  back: () => void;
  readAloud: { get: () => boolean; set: (on: boolean) => void };
};

// The tries the report answers with its own reason (the replies come from the engine
// data and agree with the report).
const WHY: Record<string, string> = {
  Nd4: 'It covers e2, but the knight jumps to d3 and attacks your rook and bishop.',
  Rfe1: 'It covers e2, but the knight jumps to d3 and attacks both rooks and the bishop.',
  Rfd1: 'It attacks the bishop, but the fork still works.',
  Ne5: 'It loses the knight.',
  'Rc8+': 'It loses the rook.',
};

const passed = (fen: string) => { const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return f.join(' '); };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const ROLE: Record<string, Role> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen' };
const an = (p: string) => `a ${p}`;
const list = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/** What changed hands, for the side that moved first ("you"): one sentence. */
export function piecesText(lost: string[], got: string[], who: 'You' | 'Black' = 'You'): string {
  if (!lost.length && !got.length) return 'Nothing is lost.';
  if (!lost.length) return `${who} won ${list(got.map(an))}.`;
  if (!got.length) return `${who === 'You' ? 'You' : 'Black'} lost ${list(lost.map(an))}.`;
  return `${who === 'You' ? 'You' : 'Black'} lost ${list(lost.map(an))} and only got ${list(got.map(an))}.`;
}

export function runForkLesson(ctx: LessonCtx) {
  const { cg, note, esc } = ctx;
  let live = ctx.newView();
  const fixes: string[] = [];
  let misses = 0;

  // ---------- shared pieces ----------
  function say(text: string) {
    if (!ctx.readAloud.get() || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/\bNe2\+/g, 'knight e2 check').replace(/\bKh1\b/g, 'king h1'));
    u.rate = 0.95; speechSynthesis.speak(u);
  }
  function screen(title: string, lines: string[], buttons = '', extra = '') {
    ctx.h(`<div class="lesson"><div class="lessonbar"><button class="ghost" id="ls-back">Back to Calculate or play</button>
      <label class="aloud"><input type="checkbox" id="ls-aloud"${ctx.readAloud.get() ? ' checked' : ''}> Read aloud</label></div>
      <h2>${esc(title)}</h2>${lines.map(l => `<p class="big">${esc(l)}</p>`).join('')}${extra}
      <div class="ctlrow">${buttons}</div></div>`);
    document.getElementById('ls-back')!.onclick = () => { speechSynthesis?.cancel(); ctx.back(); };
    const al = document.getElementById('ls-aloud') as HTMLInputElement;
    al.onchange = () => { ctx.readAloud.set(al.checked); if (al.checked) say(lines.join(' ')); else speechSynthesis?.cancel(); };
    say(lines.join(' '));
  }
  const on = (id: string, f: () => void) => { const b = document.getElementById(id); if (b) b.onclick = f; };
  function board(fen: string, shapes: DrawShape[] = [], lastMove?: [Key, Key]) {
    cg.set({ fen, orientation: 'white', lastMove, check: false, movable: { color: undefined, dests: new Map() }, draggable: { enabled: false }, selectable: { enabled: false } });
    cg.setAutoShapes(shapes);
  }
  function lostNote(white: string[], black: string[]) {
    const icons = (xs: string[], c: Color) => xs.map(p => pieceSvg({ role: ROLE[p], color: c })).join('');
    note.innerHTML = white.length || black.length
      ? `<span class="taken">${white.length ? `White lost ${icons(white, 'white')}` : ''}${white.length && black.length ? ' · ' : ''}${black.length ? `Black lost ${icons(black, 'black')}` : ''}</span>` : '';
  }
  function moveInput(fen: string, color: Color, after: (uci: string) => void) {
    cg.set({ fen, turnColor: color, movable: { free: false, color, dests: posFromFen(fen).dests(), showDests: true,
      events: { after: (o: Key, d: Key) => {
        cg.set({ movable: { color: undefined, dests: new Map() }, draggable: { enabled: false }, selectable: { enabled: false } });
        const c = new Chess(fen, { skipValidation: true });
        const m = c.move({ from: o, to: d, promotion: 'q' });
        after(m.from + m.to + (m.promotion ?? ''));
      } } }, draggable: { enabled: true }, selectable: { enabled: true } });
  }
  /** Plays uci moves one by one from fen, slowly. Returns the final position. */
  async function play(fen: string, ucis: string[], gap = 900): Promise<string> {
    const c = new Chess(fen, { skipValidation: true });
    for (const u of ucis) {
      await wait(gap);
      if (!live()) return c.fen();
      c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] as 'q' | undefined });
      board(c.fen(), [], [u.slice(0, 2), u.slice(2, 4)]);
    }
    return c.fen();
  }
  const fork: DrawShape[] = [{ orig: 'e2', dest: 'g1', brush: 'red' }, { orig: 'e2', dest: 'c1', brush: 'red' }];

  // ---------- 1. Pass ----------
  function s1() {
    live = ctx.newView(); note.textContent = 'White to move'; board(D.A);
    screen('Lesson: the fork', ['Pretend you do nothing as White.', 'Tap Pass.'], '<button class="primary" id="ls-pass">Pass</button>');
    on('ls-pass', s2);
  }
  // ---------- 2. Find it ----------
  function s2() {
    live = ctx.newView();
    const fen = passed(D.A);
    note.textContent = 'Now Black to move';
    const hintShapes: DrawShape[] = [...(misses >= 3 ? [{ orig: 'f4', brush: 'yellow' as const }] : []), ...(misses >= 5 ? [{ orig: 'e2', brush: 'yellow' as const }] : [])];
    board(fen, hintShapes);
    screen('Find it', ['Now you are Black.', "Find Black's nastiest move."]);
    moveInput(fen, 'black', async uci => {
      if (uci === 'f4e2') {
        board(new Chess(fen, { skipValidation: true }).move('Ne2+').after, fork, ['f4', 'e2']);
        screen('Find it', ['Ne2+ attacks the king and the rook at once.', 'Watch what happens.'], '<button class="primary" id="ls-watch">Watch</button>');
        on('ls-watch', s3);
        return;
      }
      misses++;
      const l = D.passA[uci];
      screen('Find it', ['Watch.']);
      await play(fen, l.uci.slice(0, 2), 600);
      if (!live()) return;
      lostNote(l.theirs, l.mine);
      const t = l.net > 0 ? `That wins ${list(l.theirs.map(an))}. Can you find a move that wins more?` : "That's possible. Can you find one that wins something?";
      screen('Find it', [t], '<button class="primary" id="ls-again">Try again</button>');
      on('ls-again', () => { note.innerHTML = ''; s2(); });
    });
  }
  // ---------- 3. Feel it ----------
  async function s3() {
    live = ctx.newView();
    const l = D.passA.f4e2;
    screen('Feel it', ['Watch.']);
    board(passed(D.A));
    await play(passed(D.A), l.uci, 1100);
    if (!live()) return;
    lostNote(l.theirs, l.mine);
    screen('Feel it', ['A fork. You lost a rook and only got a knight.'], '<button class="primary" id="ls-rewind">Rewind</button>');
    on('ls-rewind', s4);
  }
  // ---------- 4. Rewind ----------
  function s4() {
    live = ctx.newView(); note.textContent = 'White to move'; board(D.A, fork);
    screen('Rewind', ["That's why you can't play just any move here.", 'Stop and calculate.'], '<button class="primary" id="ls-stop">Find a fix</button>');
    on('ls-stop', () => s5());
  }
  // ---------- 5. Stop it ----------
  function fixList() { return fixes.length ? `<p class="fixes">Your fixes: <b>${fixes.map(esc).join(', ')}</b></p>` : ''; }
  function s5(msg?: string[]) {
    live = ctx.newView(); note.innerHTML = 'White to move';
    const hint: DrawShape[] = misses >= 3 && fixes.length < 2 ? [{ orig: 'e2', brush: 'yellow' }, { orig: 'c1', brush: 'yellow' }] : [];
    board(D.A, hint);
    const lines = msg ?? (fixes.length ? ['Good. Now find a different move that also stops it.'] : ['Find a move that stops the fork.', 'Then find another.']);
    if (!msg && misses >= 3 && fixes.length < 2) lines.splice(0, lines.length, 'The knight wants e2.', 'Move the rook, or guard e2.');
    screen('Stop it', lines, fixes.length >= 2 ? '<button class="primary" id="ls-next">Next</button>' : '', fixList());
    on('ls-next', s6);
    moveInput(D.A, 'white', async uci => {
      const l = D.white[uci];
      const san = l.sans[0];
      if (l.works) {
        board(new Chess(D.A).move(san).after, [], [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key]);
        if (fixes.includes(san)) { screen('Stop it', [`You found ${san} already.`, 'Find a different one.'], '', fixList()); await wait(1500); if (live()) s5(); return; }
        fixes.push(san);
        const t = fixes.length >= 2 ? [`${san} works too.`, 'You found two fixes.'] : [`${san} works. The fork wins nothing now.`];
        screen('Stop it', t, fixes.length >= 2 ? '<button class="primary" id="ls-next">Next</button>' : '', fixList());
        on('ls-next', s6);
        if (fixes.length < 2) { await wait(1600); if (live()) s5(); }
        return;
      }
      misses++;
      screen('Stop it', ['Watch.'], '', fixList());
      board(D.A);
      await play(D.A, l.uci, 900);
      if (!live()) return;
      lostNote(l.mine, l.theirs);
      const why = WHY[san] ?? (l.sans.includes('Ne2+') ? 'The fork still works.' : '');
      const what = piecesText(l.mine, l.theirs);
      const lines = WHY[san] && /loses the/.test(WHY[san]) ? [why] : [what, why].filter(Boolean);
      screen('Stop it', lines, '<button class="primary" id="ls-rewind">Rewind</button>', fixList());
      on('ls-rewind', () => s5());
    });
  }
  // ---------- 6. Contrast ----------
  function s6() {
    live = ctx.newView(); note.textContent = 'White to move · the rook is on a1 now';
    board(D.B, [{ orig: 'a1', brush: 'yellow' }]);
    screen('Same board, one piece moved', ['The rook is on a1 now, not c1.', 'Tap Pass.'], '<button class="primary" id="ls-pass">Pass</button>');
    on('ls-pass', () => s6b(0));
  }
  function s6b(tries: number) {
    live = ctx.newView();
    const fen = passed(D.B);
    note.textContent = 'Now Black to move';
    board(fen, tries ? [{ orig: 'f4', brush: 'yellow' }, { orig: 'e2', brush: 'yellow' }] : []);
    screen('Same board, one piece moved', ['Is the fork still there?', 'Try it as Black.']);
    moveInput(fen, 'black', async uci => {
      const l = D.passB[uci];
      screen('Same board, one piece moved', ['Watch.']);
      await play(fen, l.uci.slice(0, 2), 900);
      if (!live()) return;
      if (uci === 'f4e2') {
        screen('Same board, one piece moved', ['Ne2+ is only a check now.', 'After Kh1, nothing is lost.'], '<button class="primary" id="ls-next">Next</button>');
        on('ls-next', s7);
      } else {
        screen('Same board, one piece moved', [`${l.sans[0]} doesn't win anything.`, 'Try the knight check on e2.'], '<button class="primary" id="ls-again">Try again</button>');
        on('ls-again', () => s6b(tries + 1));
      }
    });
  }
  // ---------- 7. Decide ----------
  function s7() {
    live = ctx.newView(); note.innerHTML = '';
    const col = document.querySelector('.boardcol') as HTMLElement;
    const main = document.getElementById('board')!;
    main.hidden = true;
    const pair = document.createElement('div');
    pair.className = 'pair';
    pair.innerHTML = ['A', 'B'].map(k => `<div class="mini"><div class="minilbl">Board ${k}</div><div class="miniboard brown" id="mini${k}"></div>
      <div class="choices"><button data-b="${k}" data-c="play">Play</button><button data-b="${k}" data-c="calculate">Calculate</button></div><p class="minimsg" id="msg${k}"></p></div>`).join('');
    col.prepend(pair);
    const boards: Record<string, Board> = {};
    for (const k of ['A', 'B'] as const) {
      boards[k] = createBoard(document.getElementById(`mini${k}`)!);
      boards[k].set({ fen: k === 'A' ? D.A : D.B, orientation: 'white' });
      if (k === 'B') boards[k].setAutoShapes([{ orig: 'a1', brush: 'yellow' }]);
    }
    const done: Record<string, boolean> = {};
    screen('Decide', ['White to move on both boards.', 'Which one could you just play?']);
    pair.querySelectorAll<HTMLButtonElement>('button[data-b]').forEach(b => (b.onclick = () => {
      const k = b.dataset.b!, c = b.dataset.c!;
      const right = (k === 'A' ? 'calculate' : 'play') === c;
      const msg = document.getElementById(`msg${k}`)!;
      if (k === 'A') boards.A.setAutoShapes(right || c === 'play' ? [{ orig: 'f4', dest: 'e2', brush: 'red' }, ...fork] : []);
      msg.className = `minimsg ${right ? 'ok' : 'bad'}`;
      msg.textContent = k === 'A'
        ? (right ? 'Yes. If you pass, Ne2+ wins your rook.' : 'Not this one. If you pass, Ne2+ wins your rook.')
        : (right ? 'Yes. If you pass, nothing is lost.' : 'Look again. If you pass, Ne2+ wins nothing here.');
      say(msg.textContent);
      done[k] = right;
      if (done.A && done.B) {
        screen('Decide', ['Board A needs calculation.', 'Board B, you could just play.'], '<button class="primary" id="ls-next">Next</button>');
        on('ls-next', () => { pair.remove(); main.hidden = false; s8(); });
      }
    }));
  }
  // ---------- 8. Name it ----------
  function s8() {
    live = ctx.newView(); note.textContent = 'Board A'; board(D.A);
    screen('Name it', [`You found more than one fix (${fixes.join(', ')}), so board A is sharp.`, 'If only one move worked, it would be critical.'],
      '<button id="ls-redo">Do the lesson again</button><button class="primary" id="ls-done">Back to Calculate or play</button>', fixList());
    on('ls-redo', () => { fixes.length = 0; misses = 0; s1(); });
    on('ls-done', () => ctx.back());
  }
  s1();
}

/** Puts the board back if the lesson is left in the middle of step 7. */
export function cleanupLesson() {
  document.querySelector('.boardcol .pair')?.remove();
  const b = document.getElementById('board'); if (b) b.hidden = false;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
