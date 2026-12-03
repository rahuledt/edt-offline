// This device's identity + calls to /api/device.
// The id/secret live in the device's storage; the app (WebView) keeps them
// across restarts. "Reset device" in the dashboard makes it pair again.
const KEY = 'edt-offline-identity';

export function loadIdentity() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v?.id && v?.secret ? v : null; } catch { return null; }
}
export function saveIdentity(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} }
export function clearIdentity() {
  try { localStorage.removeItem(KEY); localStorage.removeItem('edt-offline-bundle'); } catch {}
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
