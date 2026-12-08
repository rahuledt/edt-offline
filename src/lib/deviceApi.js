// This device's identity + calls to /api/device.
// The id/secret live in the device's storage; the app (WebView) keeps them
// across restarts. "Reset device" in the dashboard makes it pair again.
const KEY = 'edt-offline-identity';

// The EDT app also keeps a copy natively, so a screen stays paired when the
// app moves to a new web address (browser storage belongs to one address).
const nativeId = () => { try { const s = window.EDTApp?.identity?.(); const v = s ? JSON.parse(s) : null; return v?.id && v?.secret ? v : null; } catch { return null; } };
const keepNative = (s) => { try { window.EDTApp?.saveIdentity?.(s); } catch { /* older app */ } };

export function loadIdentity() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v?.id && v?.secret) { if (!nativeId()) keepNative(JSON.stringify(v)); return v; }
  } catch { /* fall through */ }
  const n = nativeId();
  if (n) { try { localStorage.setItem(KEY, JSON.stringify(n)); } catch {} }
  return n;
}
export function saveIdentity(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} keepNative(JSON.stringify(v)); }
export function clearIdentity() {
  try { localStorage.removeItem(KEY); localStorage.removeItem('edt-offline-bundle'); } catch {}
  keepNative('');
}

export function newSecret() {
  const b = new Uint8Array(32); crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export async function deviceApi(action, identity, extra = {}, endpoint = '/api/device') {
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...(identity || {}), ...extra }),
  });
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw new ApiError(r.status, data.error || `Server error ${r.status}`);
  return data;
}

// Last good settings, so a device boots into its content even offline.
export function cacheBundle(b) { try { localStorage.setItem('edt-offline-bundle', JSON.stringify(b)); } catch {} }
export function cachedBundle() { try { return JSON.parse(localStorage.getItem('edt-offline-bundle') || 'null'); } catch { return null; } }

export const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result).split(',')[1]);
  fr.onerror = reject;
  fr.readAsDataURL(blob);
});
