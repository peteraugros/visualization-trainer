// The board: cm-chessboard (MIT, Stefan Haack) behind the small API the trainer uses.
// Pieces are the cm-chessboard "standard" set (Cburnett, CC BY-SA 3.0); see THIRD-PARTY-NOTICES.md.
import { Chessboard, COLOR, INPUT_EVENT_TYPE, POINTER_EVENTS } from 'cm-chessboard/src/Chessboard.js';
import { Markers } from 'cm-chessboard/src/extensions/markers/Markers.js';
import { Arrows } from 'cm-chessboard/src/extensions/arrows/Arrows.js';
import 'cm-chessboard/assets/chessboard.css';
import 'cm-chessboard/assets/extensions/markers/markers.css';
import 'cm-chessboard/assets/extensions/arrows/arrows.css';
import pieceSprite from 'cm-chessboard/assets/pieces/standard.svg?raw';
import markerSprite from 'cm-chessboard/assets/extensions/markers/markers.svg?raw';
import arrowSprite from 'cm-chessboard/assets/extensions/arrows/arrows.svg?raw';

export type Color = 'white' | 'black';
export type Role = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
export type Key = string;
export type Piece = { role: Role; color: Color };
export type Brush = 'green' | 'red' | 'blue' | 'yellow';
export type DrawShape = { orig: Key; dest?: Key; brush: Brush };
type Dests = Map<Key, Key[]>;
export type BoardConfig = {
  fen?: string;
  orientation?: Color;
  lastMove?: [Key, Key];
  check?: Color | false;
  turnColor?: Color;
  movable?: { color?: Color; dests?: Dests; showDests?: boolean; free?: boolean; events?: { after?: (orig: Key, dest: Key) => void } };
  draggable?: { enabled: boolean };
  selectable?: { enabled: boolean };
};

const LETTER: Record<Role, string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const ROLE: Record<string, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const code = (p: Piece) => (p.color === 'white' ? 'w' : 'b') + LETTER[p.role];

// The sprites are bundled and put in the page before the board is built: cm-chessboard
// then uses them instead of fetching, so the board also works from a single offline file.
function inlineSprite(id: string, svg: string) {
  if (document.getElementById(id)) return;
  const d = document.createElement('div');
  d.id = id; d.setAttribute('aria-hidden', 'true');
  d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  d.innerHTML = svg;
  document.body.appendChild(d);
}

/** Pieces of a FEN's board part, keyed by square. */
export function readFen(fen: string): Map<Key, Piece> {
  const out = new Map<Key, Piece>();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      out.set('abcdefgh'[f] + (8 - i), { role: ROLE[ch.toLowerCase()], color: ch === ch.toUpperCase() ? 'white' : 'black' });
      f++;
    }
  });
  return out;
}
function writeFen(pieces: Map<Key, Piece>) {
  const rows: string[] = [];
  for (let r = 8; r >= 1; r--) {
    let row = '', empty = 0;
    for (const f of 'abcdefgh') {
      const p = pieces.get(f + r);
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      const l = LETTER[p.role];
      row += p.color === 'white' ? l.toUpperCase() : l;
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/');
}

// Marker and arrow looks; colours are in style.css.
const MK = {
  last: { class: 'mk-last', slice: 'markerSquare' },
  check: { class: 'mk-check', slice: 'markerCircleFilled' },
  dest: { class: 'mk-dest', slice: 'markerDot' },
  from: { class: 'mk-from', slice: 'markerSquare' },
  green: { class: 'mk-green', slice: 'markerCircle' },
  red: { class: 'mk-red', slice: 'markerCircle' },
  blue: { class: 'mk-blue', slice: 'markerCircle' },
  yellow: { class: 'mk-yellow', slice: 'markerCircle' },
};
const AR: Record<Brush, { class: string }> = {
  green: { class: 'ar-green' }, red: { class: 'ar-red' }, blue: { class: 'ar-blue' }, yellow: { class: 'ar-yellow' },
};

export function createBoard(el: HTMLElement, opts: { onSelect?: (k: Key) => void } = {}) {
  inlineSprite('cm-chessboard-sprite', pieceSprite);
  inlineSprite('cm-chessboard-markers', markerSprite);
  inlineSprite('cm-chessboard-arrows', arrowSprite);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cb: any = new Chessboard(el, {
    position: '8/8/8/8/8/8/8/8',
    assetsCache: true,
    style: { cssClass: 'vt', showCoordinates: true, animationDuration: 250 },
    extensions: [{ class: Markers, props: { autoMarkers: null } }, { class: Arrows }],
  });
  const state = { pieces: new Map<Key, Piece>(), orientation: 'white' as Color, lastMove: undefined as [Key, Key] | undefined,
    check: false as Color | false, shapes: [] as DrawShape[] };
  let orientTask: Promise<unknown> = Promise.resolve();
  let move: { color: Color; dests: Dests; showDests: boolean; after?: (o: Key, d: Key) => void } | null = null;

  cb.enableSquareSelect(POINTER_EVENTS.pointerdown, (e: { square: string | null }) => { if (e.square) opts.onSelect?.(e.square); });

  function redrawMarks() {
    for (const t of Object.values(MK)) cb.removeMarkers(t);
    cb.removeArrows();
    if (state.lastMove) for (const k of state.lastMove) cb.addMarker(MK.last, k);
    if (state.check) for (const [k, p] of state.pieces) if (p.role === 'king' && p.color === state.check) cb.addMarker(MK.check, k);
    for (const s of state.shapes) {
      if (s.dest) cb.addArrow(AR[s.brush], s.orig, s.dest);
      else cb.addMarker(MK[s.brush], s.orig);
    }
  }
  const clearDests = () => { cb.removeMarkers(MK.dest); cb.removeMarkers(MK.from); };

  function onInput(e: { type: string; square?: string; squareFrom?: string; squareTo?: string }) {
    if (!move) return false;
    switch (e.type) {
      case INPUT_EVENT_TYPE.moveInputStarted: {
        const ds = move.dests.get(e.square!) ?? [];
        clearDests();
        if (ds.length && move.showDests) { cb.addMarker(MK.from, e.square); for (const d of ds) cb.addMarker(MK.dest, d); }
        return ds.length > 0;
      }
      case INPUT_EVENT_TYPE.validateMoveInput: {
        clearDests();
        const ok = !!move.dests.get(e.squareFrom!)?.includes(e.squareTo!);
        if (ok) {
          const p = state.pieces.get(e.squareFrom!);
          state.pieces.delete(e.squareFrom!);
          if (p) state.pieces.set(e.squareTo!, p);
          const after = move.after;
          setTimeout(() => after?.(e.squareFrom!, e.squareTo!), 0);
        }
        return ok;
      }
      case INPUT_EVENT_TYPE.moveInputCanceled:
        clearDests();
        return true;
    }
    return true;
  }

  return {
    state,
    set(c: BoardConfig) {
      if (c.orientation && c.orientation !== state.orientation) {
        state.orientation = c.orientation;
        el.dataset.orientation = c.orientation; // read by the browser tests
        // cm-chessboard drops an orientation change while another is queued, so run them one
        // at a time and always turn to the latest requested side.
        orientTask = orientTask.then(() => {
          const want = state.orientation === 'white' ? COLOR.white : COLOR.black;
          return cb.getOrientation() === want ? undefined : cb.setOrientation(want);
        }).catch(() => undefined);
      }
      if (c.fen !== undefined) {
        state.pieces = readFen(c.fen);
        // Animate only when a move was played; a new exercise appears at once (cm-chessboard
        // queues every position change, so animating those would make the board lag behind).
        void cb.setPosition(c.fen.split(' ')[0], !!c.lastMove);
      }
      if ('lastMove' in c) state.lastMove = c.lastMove;
      if ('check' in c) state.check = c.check ?? false;
      if (c.movable) {
        if (c.movable.color && c.movable.dests && c.movable.dests.size) {
          move = { color: c.movable.color, dests: c.movable.dests, showDests: c.movable.showDests ?? true, after: c.movable.events?.after ?? move?.after };
          if (cb.isMoveInputEnabled()) cb.disableMoveInput();
          cb.enableMoveInput(onInput, c.movable.color === 'white' ? COLOR.white : COLOR.black);
        } else {
          move = null;
          clearDests();
          if (cb.isMoveInputEnabled()) cb.disableMoveInput();
        }
      }
      redrawMarks();
    },
    setAutoShapes(shapes: DrawShape[]) { state.shapes = shapes; redrawMarks(); },
    setPieces(changes: Map<Key, Piece | undefined>) {
      for (const [k, p] of changes) {
        if (p) state.pieces.set(k, p); else state.pieces.delete(k);
      }
      void cb.setPosition(writeFen(state.pieces), false);
      redrawMarks();
    },
  };
}
export type Board = ReturnType<typeof createBoard>;

/** A piece picture for buttons, from the same sprite the board uses. */
export const pieceSvg = (p: Piece) => `<svg viewBox="0 0 40 40" class="pc-svg"><use href="#${code(p)}"></use></svg>`;
