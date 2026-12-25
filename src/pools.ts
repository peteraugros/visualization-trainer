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
