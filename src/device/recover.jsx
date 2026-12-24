// A store screen must never stay blank. If something breaks, the screen shows the EDT
// mark for a moment, reloads by itself and tells the dashboard what happened.
import React from 'react';
import { BUILD_ID } from '../lib/ota.js';
import { deviceApi, loadIdentity } from '../lib/deviceApi.js';
import { sw } from './release.js';
import { C, Wordmark, Data } from '../ui/kit.jsx';

const LOG = 'edt-crashes'; const OUT = 'edt-reports';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } };

export async function sendReports() {
  const list = read(OUT); const id = loadIdentity();
  if (!list.length || !id) return;
  try { await deviceApi('crash', id, { reports: list }); write(OUT, read(OUT).slice(list.length)); } catch { /* offline: kept for later */ }
}
const said = new Set();
export function report(kind, err) {
  const message = String(err?.message || err || 'Unknown').slice(0, 500);
  if (kind === 'error' && (said.has(message) || said.size >= 5)) return; // small errors: once each
  said.add(message);
  write(OUT, [...read(OUT), { kind, message, stack: String(err?.stack || '').slice(0, 2000), build: BUILD_ID, view: window.__edtView || '', at: Date.now() }].slice(-10));
  sendReports();
}

// How long to wait before reloading, and what to try first, given the crashes of the last 10 minutes.
export function planFor(times, now) {
  const n = times.filter((t) => now - t < 10 * 60000).length;
  if (n <= 2) return { wait: 4000, fresh: false };
  if (n <= 5) return { wait: 8000, fresh: true };     // keeps happening: fetch the newest version and settings
  return { wait: 5 * 60000, fresh: true };            // give up hammering, try every 5 minutes
}
let going = false;
export function restart(err) {
  if (going) return; going = true;
  report('crash', err);
  const now = Date.now(); const times = [...read(LOG).filter((t) => now - t < 36e5), now]; write(LOG, times.slice(-20));
  const { wait, fresh } = planFor(times, now);
  setTimeout(async () => {
    if (fresh && navigator.onLine) { try { await sw('reset', {}, 5000); } catch { /* fine */ } try { localStorage.removeItem('edt-offline-bundle'); } catch { /* fine */ } }
    window.location.reload();
  }, wait);
}

if (typeof window !== 'undefined' && /^\/device\/?$/.test(window.location.pathname)) {
  window.addEventListener('error', (e) => { if (e.error) report('error', e.error); });
  window.addEventListener('unhandledrejection', (e) => {
    const m = String(e.reason?.message || e.reason || '');
    // A part of the app that can't load (it belongs to another version): start over.
    if (/dynamically imported module|Importing a module script failed|ChunkLoad/i.test(m)) { restart(e.reason); return; }
    if (!/abort|fetch|network|load failed|play\(\)|NotAllowed|server error/i.test(m)) report('error', e.reason);
  });
}

export class Recover extends React.Component {
  constructor(p) { super(p); this.state = { broken: false }; }

  static getDerivedStateFromError() { return { broken: true }; }

  componentDidCatch(err) { restart(err); }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div style={{ position: 'fixed', inset: 0, background: C.ch, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
        <Wordmark height={36} color={C.wh} />
        <Data color={C.dune} size={12}>One moment…</Data>
      </div>
    );
  }
}
