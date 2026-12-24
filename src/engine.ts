// Stockfish 10 (GPL-3.0, from the stockfish.js npm package) in a web worker.
// Used by Calculate or Play to answer moves that leave the prepared line and
// to judge the player's own moves. Everything degrades gracefully if the
// worker cannot start (for example when the page is opened from a file).
export type Eval = { cp: number; best: string; mate: number | null };

let worker: Worker | null = null;
let failed = false;
let listener: ((line: string) => void) | null = null;
let ready: Promise<boolean> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function start(): Promise<boolean> {
  if (ready) return ready;
  ready = new Promise<boolean>((resolve) => {
    try {
      worker = new Worker(new URL('engine/stockfish.js', document.baseURI).href);
    } catch { failed = true; return resolve(false); }
    const timer = setTimeout(() => { failed = true; resolve(false); }, 8000);
    worker.onerror = () => { failed = true; clearTimeout(timer); resolve(false); };
    worker.onmessage = (e) => listener?.(String(e.data));
    listener = (l) => { if (l === 'uciok') { clearTimeout(timer); resolve(true); } };
    worker.postMessage('uci');
  });
  return ready;
}

export function engineAvailable() { return !failed; }
export function warmEngine() { void start(); }

// Score from the side to move's point of view; a mate is ±(10000 − moves).
export function analyse(fen: string, ms = 700): Promise<Eval | null> {
  const job = queue.then(async () => {
    if (!(await start()) || !worker) return null;
    return new Promise<Eval | null>((resolve) => {
      let cp = 0; let mate: number | null = null;
      const guard = setTimeout(() => resolve(null), ms + 4000);
      listener = (line) => {
        const m = line.match(/ score (cp|mate) (-?\d+)/);
        if (m && line.startsWith('info')) {
          if (m[1] === 'mate') { mate = +m[2]; cp = mate > 0 ? 10000 - mate : -10000 - mate; } else { mate = null; cp = +m[2]; }
        } else if (line.startsWith('bestmove')) {
          clearTimeout(guard);
          const best = line.split(' ')[1];
          resolve(best && best !== '(none)' ? { cp, best, mate } : { cp, best: '', mate });
        }
      };
      worker!.postMessage(`position fen ${fen}`);
      worker!.postMessage(`go movetime ${ms}`);
    });
  });
  queue = job.catch(() => null);
  return job;
}

// Lichess's win-chance curve, 0 to 100 for the side to move.
export const winPct = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
