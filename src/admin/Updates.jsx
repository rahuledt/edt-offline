// Website updates for the store screens: they reach the test screen first; one press
// sends them to every store, one press goes back. (Stores & screens → Updates)
import React, { useCallback, useEffect, useState } from 'react';
import { Undo2, Send } from 'lucide-react';
import { C, Data, Text, Btn, Dot } from '../ui/kit.jsx';
import { Notice, Select, isOnline } from './dui.jsx';
import { adminApi } from './api.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

export default function Updates({ data, reload }) {
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => adminApi('releaseState').then((r) => { setS(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  const run = async (action, body, ask) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(true); setErr('');
    try { setS(await adminApi(action, body)); await reload(['devices']); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  if (!s) return err ? <Notice tone="error">{err}</Notice> : null;
  const { live, release, staged } = s;
  const tests = data.devices.filter((d) => d.test_first); const rest = data.devices.filter((d) => !d.test_first);
  const waiting = staged && release.build !== live.build;
  const onIt = tests.filter((d) => d.status?.build === live.build); const restBuild = release?.build || live.build;
  const done = rest.filter((d) => d.status?.build === restBuild).length;
  const canBack = staged && release.prev; const kept = rest.filter((d) => (d.status?.builds || []).includes(release?.prev?.build)).length;
  const others = data.devices.filter((d) => !d.test_first);
  return (
    <section style={{ background: C.star, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <Text size={18} weight={500} lh={1.25}>{!staged ? 'Updates go to every screen at once' : waiting ? 'An update is ready to check' : 'Every store has the latest version'}</Text>
          <Text size={14} color={C.clay} lh={1.45} style={{ marginTop: 4 }}>
            {!staged ? 'Pick a test screen and new versions will reach it first. The others wait until you send it to them.'
              : waiting ? `${live.note || 'New version'}. ${onIt.length ? `Running on ${onIt.map((d) => d.name).join(', ')}. Try it there, then send it to all.` : `${tests.map((d) => d.name).join(', ')} will get it in a minute or two${tests.some((d) => isOnline(d.last_seen)) ? '' : ', once it’s online'}.`}`
                : `${release.wentBack ? 'Went back' : 'Sent'} ${when(release.at)} · ${done} of ${rest.length} screens have it.${done < rest.length ? ' The rest update when they’re online and nobody is using them.' : ''}`}
          </Text>
        </div>
        {waiting && <Btn kind="dark" h={44} icon={<Send size={15} />} disabled={busy} onClick={() => run('release', { build: live.build }, onIt.length ? 'Send this version to every store?' : 'The test screen hasn’t tried this version yet. Send it to every store anyway?')}>Send to all stores</Btn>}
        {canBack && <Btn kind="light" h={44} icon={<Undo2 size={15} />} disabled={busy} onClick={() => run('goBack', {}, `Go back to the version before (${release.prev.note || release.prev.build})?\n\n${kept} of ${rest.length} screens still have it saved. The others stay as they are.`)}>Go back</Btn>}
        <Btn kind="light" h={44} onClick={() => setOpen((v) => !v)}>{open ? 'Hide' : tests.length ? 'Test screens' : 'Pick a test screen'}</Btn>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: `1px solid ${C.line}`, paddingTop: 14 }}>
          {tests.map((d) => (
            <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Dot color={d.status?.build === live.build ? C.ok : C.or} size={8} /><Text size={15}>{d.name}</Text>
              <Data size={11} style={{ flex: 1 }}>{d.status?.build === live.build ? 'On the newest version' : 'Waiting for the newest version'}</Data>
              <Btn kind="light" h={36} disabled={busy} onClick={() => run('setTester', { deviceId: d.id, on: false }, tests.length === 1 ? 'Stop testing first? Every screen will then follow the newest version.' : null)}>Stop testing here</Btn>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Select aria-label="Add a test screen" value="" disabled={busy} onChange={(e) => e.target.value && run('setTester', { deviceId: e.target.value, on: true })} style={{ width: 280 }}>
              <option value="">Add a test screen…</option>
              {others.map((d) => <option key={d.id} value={d.id}>{`${d.name}${isOnline(d.last_seen) ? '' : ' (offline)'}`}</option>)}
            </Select>
            <Text size={13} color={C.clay}>Best is a tablet at the office, not one customers use.</Text>
          </div>
        </div>
      )}
      {err && <Notice tone="error">{err}</Notice>}
    </section>
  );
}
