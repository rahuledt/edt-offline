// Switch notifications on for this phone or computer (Overview, Daily summary).
import React, { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { C, Text, Btn, Toggle } from '../ui/kit.jsx';
import { Notice } from './dui.jsx';
import { adminApi } from './api.js';

const bytes = (b64) => { const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iPhone|iPad/.test(navigator.userAgent);

export default function Alerts() {
  const [st, setSt] = useState(null); // { publicKey, sub, endpoint }
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!can()) return;
    (async () => {
      const reg = await navigator.serviceWorker.register('/sw.js');
      const sub = await reg.pushManager.getSubscription();
      const r = await adminApi('pushState', { endpoint: sub?.endpoint }); setSt({ ...r, sub: sub ? r.sub : null, endpoint: sub?.endpoint });
    })().catch((e) => setErr(e.message));
  }, []);
  if (!can()) return <Box><Text size={14} color={C.clay} lh={1.45}>{isIos() ? 'To get alerts on your iPhone: open this page in Safari, tap Share → Add to Home Screen, then open it from there.' : 'This browser can’t show notifications. Use Chrome, Edge or Safari.'}</Text></Box>;
  const run = async (fn) => { setBusy(true); setErr(''); setNote(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  const on = () => run(async () => {
    if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in the browser’s site settings, then try again.');
    const reg = await navigator.serviceWorker.ready;
    const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(st.publicKey) });
    await adminApi('pushSave', { sub: sub.toJSON() }); await adminApi('pushTest', { endpoint: sub.endpoint });
    setSt((s) => ({ ...s, sub: { offline: true, summary: true }, endpoint: sub.endpoint })); setNote('Done. You should see a test notification now.');
  });
  const off = () => run(async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await adminApi('pushOff', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
    setSt((s) => ({ ...s, sub: null }));
  });
  const set = (patch) => run(async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); const next = { ...st.sub, ...patch };
    await adminApi('pushSave', { sub: sub.toJSON(), ...next }); setSt((s) => ({ ...s, sub: next }));
  });
  return (
    <Box>
      {st?.sub ? (
        <>
          {[['offline', 'A screen goes offline', 'During that store’s opening hours'], ['summary', 'Morning summary', 'Every day at 9:30 AM, about the day before']].map(([k, l, sub]) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1 }}><Text size={15} lh={1.25}>{l}</Text><Text size={13} color={C.clay} lh={1.35}>{sub}</Text></div>
              <Toggle on={st.sub[k]} onChange={(v) => set({ [k]: v })} label={l} />
            </div>
          ))}
          <Btn kind="light" h={38} icon={<BellOff size={14} />} disabled={busy} onClick={off}>Turn off here</Btn>
        </>
      ) : (
        <>
          <Text size={14} lh={1.45}>Get told when a screen goes offline, and a summary of the stores each morning. Switch it on once on every phone or computer you use.</Text>
          <Btn kind="dark" h={42} icon={<Bell size={15} />} disabled={busy || !st} onClick={on}>{busy ? 'One moment…' : 'Turn on for this device'}</Btn>
        </>
      )}
      {note && <Text size={13} color={C.clay}>{note}</Text>}
      {err && <Notice tone="error">{err}</Notice>}
    </Box>
  );
}
const Box = ({ children }) => <div style={{ padding: 16, border: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'stretch' }}>{children}</div>;
