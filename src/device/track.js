// Anonymous usage taps for Insights (no names, photos or numbers).
// Queued on the tablet and sent in small batches; kept if the network drops.
import { deviceApi, loadIdentity } from '../lib/deviceApi.js';

const KEY = 'edt.trackQueue';
let queue = [];
try { queue = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { queue = []; }
let timer = null;
let sending = false;

const save = () => { try { localStorage.setItem(KEY, JSON.stringify(queue.slice(-500))); } catch { /* ignore */ } };

export function track(kind, { productId = null, mediaId = null, value = null } = {}) {
  queue.push({ kind, productId, mediaId, value, at: new Date().toISOString() });
  save();
  if (!timer) timer = setTimeout(flush, 20000);
}

export async function flush() {
  clearTimeout(timer); timer = null;
  if (sending || !queue.length) return;
  const id = loadIdentity();
  if (!id?.id) return;
  sending = true;
  const batch = queue.slice(0, 200);
  try {
    await deviceApi('track', id, { events: batch });
    queue = queue.slice(batch.length); save();
  } catch { /* try again later */ } finally {
    sending = false;
    if (queue.length) timer = setTimeout(flush, 60000);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}
