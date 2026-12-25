// January 2027 beta study: opt-in research data (docs: README "Beta study").
//
// Nothing is collected unless the player joins with a beta code and agrees to the
// consent text. Then a small set of events is queued in localStorage and sent in
// the background. Every call here is fire-and-forget and wrapped in try/catch:
// a network, server or storage failure can never interrupt training.
// No names, emails or IP addresses are collected; the id is a random UUID.

export const CONSENT_VERSION = 'c1';
export const APP_VERSION = '2027.01-beta';
const API = (import.meta.env.VITE_VT_API as string | undefined) ?? 'https://dayknightleague.com/api/vt';
const PKEY = 'vt-research-v1';
const QKEY = 'vt-research-queue';
const MAX_QUEUE = 500;

export type Phase = 'baseline' | 'post';
export type Participant = {
  id: string; cohort: string; order: 'AB' | 'BA'; joined: number;
  baseline?: { form: 'A' | 'B'; done: number };
  post?: { form: 'A' | 'B'; done: number };
};

const read = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

let me: Participant | null = read<Participant | null>(PKEY, null);
export const participant = () => me;
export const isParticipant = () => !!me;

// Which form each phase uses, from the counterbalanced order the server assigned.
export const formFor = (p: Participant, phase: Phase): 'A' | 'B' => (phase === 'baseline' ? p.order[0] : p.order[1]) as 'A' | 'B';
// The post assessment opens 21 days after the baseline (week 4 of the study).
export const POST_AFTER_DAYS = 21;
export const postOpensAt = (p: Participant) => (p.baseline ? p.baseline.done + POST_AFTER_DAYS * 864e5 : Infinity);

export const validCode = (c: string) => /^[a-z0-9-]{3,24}$/.test(c);

async function post(path: string, body: unknown, timeoutMs = 6000): Promise<Response | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(`${API}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal, keepalive: true });
    clearTimeout(t);
    return r;
  } catch { return null; }
}

// Join: needs the server (to assign a counterbalanced form order). Returns an error
// message for the player, or null on success.
export async function join(code: string): Promise<string | null> {
  const cohort = code.trim().toLowerCase();
  if (!validCode(cohort)) return 'That code doesn\'t look right. Check it and try again.';
  const id = me?.id ?? crypto.randomUUID();
  const r = await post('participant', { install_id: id, cohort, consent_version: CONSENT_VERSION });
  if (!r) return 'Couldn\'t reach the study server. Check your connection and try again.';
  if (!r.ok) return 'That code wasn\'t accepted. Check it and try again.';
  const { form_order } = await r.json() as { form_order: 'AB' | 'BA' };
  me = { id, cohort, order: form_order, joined: Date.now() };
  write(PKEY, me);
  track('session', { joined: true });
  return null;
}

// Opt out: ask the server to delete everything, then forget locally. Training data in
// this browser (ratings, history) is untouched.
export async function optOut(): Promise<boolean> {
  if (!me) return true;
  const r = await post('forget', { install_id: me.id });
  if (!r || !r.ok) return false;
  me = null;
  try { localStorage.removeItem(PKEY); localStorage.removeItem(QKEY); } catch { /* ignore */ }
  return true;
}

export function markPhaseDone(phase: Phase, form: 'A' | 'B') {
  if (!me) return;
  me[phase] = { form, done: Date.now() };
  write(PKEY, me);
}

// Queue an event (only for participants) and send soon.
export function track(kind: 'session' | 'start' | 'finish' | 'cop' | 'daily' | 'assessment' | 'report', data: Record<string, unknown> = {}) {
  try {
    if (!me) return;
    const q = read<unknown[]>(QKEY, []);
    q.push({ kind, at: Date.now(), v: APP_VERSION, eid: crypto.randomUUID(), data: { ...data, pre_baseline: !me.baseline || undefined } });
    write(QKEY, q.slice(-MAX_QUEUE));
    scheduleFlush();
  } catch { /* never interfere */ }
}

let timer: number | null = null;
let flushing = false;
function scheduleFlush(ms = 4000) {
  if (timer !== null) return;
  timer = window.setTimeout(() => { timer = null; void flush(); }, ms);
}
export async function flush() {
  if (flushing || !me) return;
  flushing = true;
  try {
    const q = read<unknown[]>(QKEY, []);
    if (!q.length) return;
    const batch = q.slice(0, 100);
    const r = await post('events', { install_id: me.id, events: batch });
    if (r && r.ok) {
      const rest = read<unknown[]>(QKEY, []).slice(batch.length);
      write(QKEY, rest);
      if (rest.length) scheduleFlush(500);
    } else if (r && r.status === 404) {
      // The server no longer knows this browser (opted out elsewhere or data expired): stop.
      me = null; try { localStorage.removeItem(PKEY); localStorage.removeItem(QKEY); } catch { /* ignore */ }
    } else {
      scheduleFlush(60000); // offline or server trouble: try again later, queue kept
    }
  } catch { scheduleFlush(60000); } finally { flushing = false; }
}

// One 'session' event per day, and a flush when the page is hidden.
export function startSession(mode: string) {
  try {
    if (!me) return;
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('vt-research-day') !== today) {
      localStorage.setItem('vt-research-day', today);
      track('session', { mode });
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
    void flush();
  } catch { /* never interfere */ }
}
