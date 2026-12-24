// Which version of the website this screen runs. The server says (test screens get the
// newest first, see api/_lib/release.js); the service worker keeps the files (public/sw.js).
import { useEffect, useRef } from 'react';
import { BUILD_ID } from '../lib/ota.js';

const local = BUILD_ID === 'dev';
export async function sw(type, data = {}, ms = 120000) {
  if (!('serviceWorker' in navigator)) throw new Error('no service worker');
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => { setTimeout(() => no(new Error('service worker not ready')), 15000); })]);
  return new Promise((ok, no) => {
    const ch = new MessageChannel(); const t = setTimeout(() => no(new Error('no answer')), ms);
    ch.port1.onmessage = (e) => { clearTimeout(t); if (e.data.ok) ok(e.data); else no(new Error(e.data.error)); };
    reg.active.postMessage({ type, ...data }, [ch.port2]);
  });
}
const newest = async () => { const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' }); return r.json(); };

let saved = []; // versions kept on this screen, for the dashboard
export const releaseInfo = () => (saved.length ? { builds: saved } : {});

// One pass: returns true when the page should reload into another version.
async function settle(target) {
  const want = target || BUILD_ID;
  let s = await sw('state'); saved = s.builds;
  if (want === BUILD_ID) {
    if (s.pin?.build !== BUILD_ID) {
      if (s.builds.includes(BUILD_ID)) await sw('activate', { build: BUILD_ID });
      else { const v = await newest(); if (v.build === BUILD_ID && v.assets) await sw('install', { build: v.build, assets: v.assets }); }
      s = await sw('state'); saved = s.builds;
    }
    return false;
  }
  if (s.builds.includes(want)) { await sw('activate', { build: want }); return true; }
  const v = await newest();
  if (v.build !== want || !v.assets) return false; // not available any more: stay on this one
  await sw('install', { build: v.build, assets: v.assets });
  saved = (await sw('state')).builds;
  return true;
}

export function useRelease({ target, canReload }) {
  const can = useRef(canReload); can.current = canReload;
  const want = useRef(target); want.current = target;
  useEffect(() => {
    if (local) return undefined;
    let stop = false; let busy = false; let fails = 0; let ready = false;
    const reload = () => { if (!stop && can.current?.()) window.location.reload(); };
    const pass = async () => {
      if (stop || busy) return;
      if (ready) { reload(); return; }
      busy = true;
      try { ready = await settle(want.current); fails = 0; if (ready) reload(); } catch (e) {
        fails += 1;
        // A screen that can't keep copies (old web view) updates the simple way.
        if (fails >= 4 && want.current && want.current !== BUILD_ID) {
          try { const v = await newest(); if (v.build === want.current) { await sw('reset').catch(() => {}); ready = true; } } catch { /* offline */ }
        }
        console.warn('update', e.message);
      }
      busy = false;
    };
    window.__edtSettle = pass;
    const first = setTimeout(pass, 12000); const t = setInterval(pass, 60000);
    const quick = setInterval(() => { if (ready) reload(); }, 3000);
    return () => { stop = true; delete window.__edtSettle; clearTimeout(first); clearInterval(t); clearInterval(quick); };
  }, []);
  // The answer changed (released, or went back): act on it now rather than in a minute.
  useEffect(() => { if (local || !target || target === BUILD_ID) return undefined; const t = setTimeout(() => window.__edtSettle?.(), 500); return () => clearTimeout(t); }, [target]);
}
