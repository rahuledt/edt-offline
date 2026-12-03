// Over-the-air updates for the TV: check /version.json every few minutes;
// when a new build is live, reload at the next quiet moment.
import { useEffect, useRef, useState } from 'react';

/* global __BUILD_ID__, __BUILT_AT__ */
export const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev';
export const BUILT_AT = typeof __BUILT_AT__ !== 'undefined' ? __BUILT_AT__ : '';

export function useOtaUpdates({ canReload, everyMs = 3 * 60 * 1000 }) {
  const [available, setAvailable] = useState(null); // new build id, once seen
  const canReloadRef = useRef(canReload);
  canReloadRef.current = canReload;

  useEffect(() => {
    if (BUILD_ID === 'dev') return;
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        const v = await r.json();
        if (!stop && v.build && v.build !== BUILD_ID) setAvailable(v.build);
      } catch { /* offline — try again later */ }
    };
    const first = setTimeout(check, 20000);
    const t = setInterval(check, everyMs);
    return () => { stop = true; clearTimeout(first); clearInterval(t); };
  }, [everyMs]);

  // Reload as soon as it's not in the middle of something.
  useEffect(() => {
    if (!available) return;
    const t = setInterval(() => { if (canReloadRef.current?.()) window.location.reload(); }, 2000);
    return () => clearInterval(t);
  }, [available]);

  return { updateAvailable: available, reloadNow: () => window.location.reload() };
}
