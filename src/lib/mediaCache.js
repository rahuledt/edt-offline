// Keeps every video/image a TV needs saved on the TV (Cache Storage), so
// playback survives a dropped store internet connection and never re-downloads.
import { useEffect, useState } from 'react';

const CACHE = 'edt-media-v1';
const hasCache = typeof caches !== 'undefined' && window.isSecureContext;
const inflight = new Map();

async function store() { return caches.open(CACHE); }

export async function isCached(url) {
  if (!hasCache || !url) return false;
  return Boolean(await (await store()).match(url));
}

export function download(url) {
  if (!hasCache || !url) return Promise.resolve(false);
  if (inflight.has(url)) return inflight.get(url);
  const p = (async () => {
    const c = await store();
    if (await c.match(url)) return true;
    const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await c.put(url, r);
    return true;
  })().catch((e) => { console.warn('[media cache]', url, e.message); return false; })
    .finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

// Download everything in `urls` one by one; drop cached files no longer used.
export async function syncCache(urls, onProgress) {
  if (!hasCache) return;
  const wanted = new Set(urls.filter(Boolean));
  const c = await store();
  for (const req of await c.keys()) if (!wanted.has(req.url)) await c.delete(req);
  let done = 0;
  for (const u of wanted) { await download(u); onProgress?.(++done, wanted.size); }
}

// <video src={useCachedSrc(url)}> — local copy if we have it, else the network URL.
export function useCachedSrc(url) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let objectUrl = null; let dead = false;
    setSrc(null);
    (async () => {
      if (!url) return;
      if (hasCache) {
        try {
          const hit = await (await store()).match(url);
          if (hit) {
            objectUrl = URL.createObjectURL(await hit.blob());
            if (!dead) setSrc(objectUrl);
            return;
          }
        } catch {}
      }
      if (!dead) setSrc(url);
      download(url); // save it for next time
    })();
    return () => { dead = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);
  return src;
}
