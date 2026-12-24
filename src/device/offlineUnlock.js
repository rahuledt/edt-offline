// Opening the staff settings when the tablet has no internet: the tablet shows a number,
// the dashboard answers with a code for it (api/admin.js → offlineCode). The code is worked
// out from this tablet's own key, so it fits only this tablet and this number, once.
import { loadIdentity } from '../lib/deviceApi.js';

const KEY = 'edt-unlock';
const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const put = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } };
const fresh = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 1000000).padStart(6, '0'); };
const enc = new TextEncoder();
const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

export function challenge() {
  let s = get();
  if (!s?.number) { s = { number: fresh(), wrong: 0, until: 0 }; put(s); }
  return s;
}
export async function codeFor(secret, number) {
  const key = hex(await crypto.subtle.digest('SHA-256', enc.encode(secret)));
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new DataView(await crypto.subtle.sign('HMAC', k, enc.encode(`unlock:${number}`)));
  return String(sig.getUint32(0) % 1000000).padStart(6, '0');
}
// → { ok } | { ok: false, message, s } — five wrong codes: a new number and a minute's wait.
export async function tryCode(code) {
  const s = challenge(); const id = loadIdentity();
  if (s.until > Date.now()) return { ok: false, s, message: `Too many tries. Wait ${Math.ceil((s.until - Date.now()) / 1000)} seconds.` };
  if (id && code === await codeFor(id.secret, s.number)) { put({ number: fresh(), wrong: 0, until: 0 }); return { ok: true }; }
  const wrong = s.wrong + 1; const n = wrong >= 5 ? { number: fresh(), wrong: 0, until: Date.now() + 60000 } : { ...s, wrong };
  put(n);
  return { ok: false, s: n, message: wrong >= 5 ? 'Too many wrong codes. There is a new number; wait a minute.' : 'That code doesn’t match this number' };
}
