// The Chess Visualization Course library: book content is NOT in this public site.
// It is served by the Elements of Chess server (dayknight routes/vtLibrary.js) to
// signed-in trainer accounts only, and kept in memory for the visit, never stored.
const BASE = ((import.meta.env.VITE_VT_API as string | undefined) ?? 'https://dayknightleague.com/api/vt') + '/library';
const KEY = 'vt-library-token';

export type BookInfo = { book: number; title: string; exercises: number };
export class SignedOut extends Error {}

export const signedIn = () => !!localStorage.getItem(KEY);
export function signOut() { localStorage.removeItem(KEY); cache.clear(); }

async function call(method: string, path: string, body?: unknown) {
  const token = localStorage.getItem(KEY);
  let r: Response;
  try {
    r = await fetch(BASE + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error("Couldn't reach the Elements of Chess server. Check your connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/login' && path !== '/setup') { signOut(); throw new SignedOut(d.error || 'Please sign in again.'); }
  if (!r.ok) throw new Error(d.error || `Something went wrong (${r.status}).`);
  return d;
}

async function keep(p: Promise<{ token: string; name: string }>) {
  const d = await p;
  localStorage.setItem(KEY, d.token);
  return d.name;
}
export const login = (email: string, password: string) => keep(call('POST', '/login', { email, password }));
export const setPassword = (token: string, password: string) => keep(call('POST', '/setup', { token, password }));
export const me = (): Promise<{ name: string; access: boolean; books: BookInfo[] }> => call('GET', '/me');

const cache = new Map<number, unknown>();
export async function getBook(n: number) {
  if (!cache.has(n)) cache.set(n, await call('GET', `/book/${n}`));
  return cache.get(n);
}
