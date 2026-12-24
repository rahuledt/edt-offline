// Daily on/off times for a tablet (Dashboard → Stores & screens → tablet → Screen on & off).
// Between "off" and "on" the screen goes dark once nobody has touched it for a few
// minutes. The Android app then switches the screen off and sets an alarm to wake it,
// because this page stops running while the screen is off. A touch (or the power
// button) wakes it early; it goes dark again after the same quiet time.
import { useCallback, useEffect, useRef, useState } from 'react';
import { inWindow } from '../lib/displayDefaults.js';

const QUIET_MS = 5 * 60000;

// The next time the clock shows "HH:MM", in ms.
export function nextAt(hhmm, now = new Date()) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const d = new Date(now); d.setHours(h, m, 0, 0);
  if (d <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export function useSleep({ cfg, isBusy }) {
  const [until, setUntil] = useState(0); // 0 = awake, else the time it wakes
  const last = useRef(Date.now());
  const untilRef = useRef(0);
  const busyRef = useRef(isBusy); busyRef.current = isBusy;
  const on = Boolean(cfg?.on && cfg.off && cfg.wake);

  const wake = useCallback(() => {
    last.current = Date.now();
    if (!untilRef.current) return;
    untilRef.current = 0; setUntil(0);
    try { window.EDTApp?.awake?.(); } catch { /* older app */ }
  }, []);
  const sleep = useCallback((at) => {
    // The app says no if someone is using a page it shows over this one.
    try { if (window.EDTApp?.sleepUntil && window.EDTApp.sleepUntil(String(at)) === false) return; } catch { /* older app */ }
    untilRef.current = at; setUntil(at);
  }, []);

  useEffect(() => {
    const touch = () => { if (untilRef.current) wake(); else last.current = Date.now(); };
    const vis = () => { if (document.visibilityState === 'visible') wake(); };
    window.addEventListener('pointerdown', touch, true);
    document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('pointerdown', touch, true); document.removeEventListener('visibilitychange', vis); };
  }, [wake]);

  useEffect(() => {
    // Times changed or switched off while dark: start over from awake.
    if (untilRef.current) wake();
    const tick = () => {
      const now = Date.now();
      if (untilRef.current) { if (now >= untilRef.current) wake(); return; }
      if (on && inWindow(cfg.off, cfg.wake) && !busyRef.current?.() && now - last.current > QUIET_MS) sleep(nextAt(cfg.wake));
    };
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, [on, cfg?.off, cfg?.wake, wake, sleep]);

  return { until, sleep };
}
