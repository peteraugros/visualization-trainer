// Beta study: assessment exercises are removed from every training pool, so an
// assessment item is always unseen. Kept separate from main.ts so it can be tested
// (scripts/test-assessment.ts) exactly as the app uses it.
export type AssessForms = { study: string; scoring: string; forms: Record<'A' | 'B', { version: string; items: string[] }> };

export function heldOutIds(a: AssessForms): Set<string> {
  return new Set([...a.forms.A.items, ...a.forms.B.items]);
}

export function trainingPools<T extends { id: string }, D extends Record<string, T[]>>(db: D, a: AssessForms): D {
  const held = heldOutIds(a);
  const out = { ...db };
  for (const k of Object.keys(db) as (keyof D)[]) {
    const v = db[k];
    if (Array.isArray(v)) out[k] = v.filter(e => !held.has(e.id)) as D[keyof D];
  }
  return out;
}

// B12: Training mode serves exercises near or below the player's level: within 400
// below to 150 above the rating (starting values). If too few fall in that window,
// the 12 closest are used instead, so the easiest exercises come first for beginners.
export function trainingCandidates<T extends { id: string; rating: number }>(pool: T[], rating: number, recent: Set<string>): T[] {
  let cands = pool.filter(e => !recent.has(e.id));
  if (!cands.length) cands = pool;
  const win = cands.filter(e => e.rating >= rating - 400 && e.rating <= rating + 150);
  if (win.length >= 8) return win;
  return [...cands].sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 12);
}
