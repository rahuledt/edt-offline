// Tablet · staff panel (T15). Opened by holding the logo for 3 s → password.
// Switch the tablet's attract loop and the TV's loop, feature a product,
// control the TV, update the app.
import React, { useEffect, useMemo, useState } from 'react';
import { Delete, Eye, EyeOff, Wifi, WifiOff, Lock, Pause, Play, SkipBack, SkipForward, Shuffle, Film, Check, Download } from 'lucide-react';
import { C, MONO, SANS, Eyebrow, Data, Display, Text, Btn, Chip, Toggle } from '../../ui/kit.jsx';
import { withTabletDefaults, featureActive } from '../../lib/displayDefaults.js';
import { clearIdentity } from '../../lib/deviceApi.js';
import { usePortrait } from './chrome.jsx';
import { challenge, tryCode } from '../offlineUnlock.js';
import { useAppUpdate } from '../appUpdate.js';

export default function StaffPanel({ bundle, api, onClose, refresh, say }) {
  const [pin, setPin] = useState(null);
  const [offline, setOffline] = useState(false);
  if (offline) return <OfflinePanel onClose={onClose} />;
  if (!pin) return <PasswordPad api={api} onOk={setPin} onOffline={() => setOffline(true)} onCancel={onClose} />;
  return <Panel bundle={bundle} api={api} pin={pin} onClose={onClose} refresh={refresh} say={say} />;
}

// Staff password, typed on our own keyboard: it works inside the kiosk lock, with a TV
// remote too, and never depends on the tablet's keyboard app. Letters are always capitals.
const KEYS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM', '@#_-.&!'];
export function PasswordPad({ api, onOk, onCancel, onOffline }) {
  const [noNet, setNoNet] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const [code, setCode] = useState(false);
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const V = usePortrait(); // upright: keys under the box
  const add = (k) => { setErr(''); setV((x) => (x + k).slice(0, 32)); };
  const del = () => { setErr(''); setV((x) => x.slice(0, -1)); };
  const send = () => {
    if (!v || busy) return;
    setBusy(true);
    api('staff', { pin: v, op: 'verify' }).then(() => onOk(v)).catch((e) => { setErr(e.status === 403 ? 'Wrong password' : e.status ? e.message : 'No internet, so the password can’t be checked'); if (!e.status) setNoNet(true); setV(''); setBusy(false); });
  };
  // A plugged-in keyboard works as well.
  useEffect(() => {
    const on = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Backspace') { e.preventDefault(); del(); } else if (/^[!-~]$/.test(e.key)) add(e.key.toUpperCase());
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  if (code) return <CodePad onOk={onOffline} onCancel={() => setCode(false)} />;
  const k = { ...SANS, flex: '1 1 0', minWidth: 0, height: V ? 68 : 60, padding: 0, background: '#1E1E1C', border: 0, color: C.wh, fontSize: 24, fontWeight: 300, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' };
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, zIndex: 50, background: C.ch, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: V ? 'calc(100% - 48px)' : 'min(760px, calc(100% - 64px))', display: 'flex', flexDirection: 'column', gap: V ? 24 : 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Lock size={18} color={C.lime} /><Eyebrow color={C.lime}>Staff only</Eyebrow></div>
          <Btn kind="ondark" h={44} onClick={onCancel}>Cancel</Btn>
        </div>
        <Display size={V ? 48 : 40} color={C.wh}>Enter password.</Display>
        <div style={{ display: 'flex', alignItems: 'center', height: 68, background: '#1E1E1C', border: `2px solid ${err ? C.or : C.lime}`, paddingLeft: 18 }}>
          <span aria-label="Password" style={{ ...SANS, flex: 1, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', fontSize: 28, letterSpacing: '0.08em', color: C.wh }}>{show ? v : '•'.repeat(v.length)}</span>
          <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((x) => !x)} style={{ width: 64, height: 64, background: 'transparent', border: 0, color: C.dune, display: 'grid', placeItems: 'center', cursor: 'pointer' }}>{show ? <EyeOff size={22} /> : <Eye size={22} />}</button>
        </div>
        <Text size={15} color={err ? C.or : C.dune} lh={1.3} style={{ minHeight: 20 }}>{busy ? 'Checking…' : err || 'Ask your store manager for the password'}</Text>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {KEYS.map((row, i) => (
            <div key={row} style={{ display: 'flex', gap: 8, padding: i === 2 ? '0 4%' : 0 }}>
              {[...row].map((c) => <button key={c} type="button" className="edt-press" onClick={() => add(c)} style={k}>{c}</button>)}
              {i === 3 && <button type="button" className="edt-press" aria-label="Delete" onClick={del} style={{ ...k, flex: '1.6 1 0' }}><Delete size={24} /></button>}
              {i === 4 && <button type="button" className="edt-press" onClick={send} disabled={!v || busy} style={{ ...k, ...MONO, flex: '3 1 0', background: C.lime, color: C.ch, fontSize: 15, fontWeight: 600, textTransform: 'uppercase', opacity: !v || busy ? 0.45 : 1 }}>Unlock</button>}
            </div>
          ))}
        </div>
        {noNet && onOffline && <Btn kind="ondark" h={56} style={{ width: '100%' }} icon={<WifiOff size={18} />} onClick={() => setCode(true)}>No internet? Unlock with a code</Btn>}
      </div>
    </div>
  );
}

// No internet: read the number out to whoever has the dashboard, type the code they give back.
function CodePad({ onOk, onCancel }) {
  const V = usePortrait();
  const [s, setS] = useState(challenge);
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (v.length < 6) return;
    tryCode(v).then((r) => { if (r.ok) { onOk(); return; } setErr(r.message); setS(r.s); setV(''); }).catch((e) => { setErr(e.message); setV(''); });
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = (k) => { setErr(''); setV((x) => (k === 'del' ? x.slice(0, -1) : (x + k).slice(0, 6))); };
  const big = { ...SANS, fontSize: 52, fontWeight: 300, letterSpacing: '0.06em', lineHeight: 1.1, color: C.lime };
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, zIndex: 50, background: C.ch, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: V ? 'column' : 'row', gap: V ? 32 : 72 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: 368 }}>
        <Eyebrow color={C.lime}>Unlock without internet</Eyebrow>
        <Text size={17} color={C.wh} lh={1.4}>1. Call your manager and read out this number:</Text>
        <div style={big}>{`${s.number.slice(0, 3)} ${s.number.slice(3)}`}</div>
        <Text size={17} color={C.wh} lh={1.4}>2. Type the 6-digit code they give you:</Text>
        <div style={{ display: 'flex', gap: 8 }}>{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} style={{ ...SANS, flex: 1, height: 60, display: 'grid', placeItems: 'center', background: '#1E1E1C', border: `2px solid ${i === v.length ? C.lime : '#2E2E2B'}`, color: C.wh, fontSize: 28 }}>{v[i] || ''}</span>)}</div>
        <Text size={14} color={err ? C.or : C.dune} lh={1.4} style={{ minHeight: 40 }}>{err || 'In the dashboard: Stores & screens → this tablet → Unlock without internet'}</Text>
        <Btn kind="ondark" h={44} style={{ width: 160 }} onClick={onCancel}>Back</Btn>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: V ? 'repeat(3, 116px)' : 'repeat(3, 96px)', gap: 10 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) => (k === '' ? <span key="x" /> : (
          <button key={k} type="button" onClick={() => key(k)} className="edt-press" aria-label={k === 'del' ? 'Delete' : k}
            style={{ ...SANS, height: V ? 88 : 88, background: '#1E1E1C', border: 0, color: C.wh, fontSize: 34, fontWeight: 300, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
            {k === 'del' ? <Delete size={26} color={C.wh} /> : k}
          </button>
        )))}
      </div>
    </div>
  );
}

// What staff can do without the server: fix the Wi-Fi, or leave the kiosk lock.
export function OfflinePanel({ onClose }) {
  const n = typeof window !== 'undefined' ? window.EDTApp : null;
  const [note, setNote] = useState('');
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, zIndex: 50, background: C.ch, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 'min(480px, calc(100% - 64px))', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Lock size={18} color={C.lime} /><Data color={C.lime} size={12}>Staff · unlocked without internet</Data></div>
        <Display size={44} color={C.wh}>Fix the Wi-Fi.</Display>
        <Text size={16} color={C.dune} lh={1.45}>{n?.openWifi ? 'Open the Wi-Fi settings, connect, then come back to EDT Offline. The kiosk lock switches on again by itself.' : 'Open the app settings, turn off Kiosk lock and press Save. Then connect to Wi-Fi in the tablet’s own Settings and open EDT Offline again.'}</Text>
        {n?.openWifi && <Btn kind="lime" h={64} icon={<Wifi size={20} />} onClick={() => n.openWifi()}>Wi-Fi settings</Btn>}
        <Btn kind="ondark" h={56} onClick={() => { if (n?.openSettings) n.openSettings(); else setNote('These only open inside the EDT app'); }}>Kiosk &amp; app settings</Btn>
        <Btn kind="ondark" h={56} onClick={() => window.location.reload()}>Reload</Btn>
        <Btn kind="white" h={56} onClick={onClose}>Lock &amp; close</Btn>
        {note && <Text size={14} color={C.or}>{note}</Text>}
      </div>
    </div>
  );
}

function Panel({ bundle, api, pin, onClose, refresh, say }) {
  const config = withTabletDefaults(bundle.config);
  const d = bundle.device;
  const tv = bundle.linkedTv;
  const loops = bundle.loops || [];
  const products = (bundle.allProducts || bundle.products || []).filter((p) => p.videoIds.length);
  const [busy, setBusy] = useState('');
  const update = useAppUpdate();
  const featured = featureActive(config.feature) ? config.feature.productId : null;

  const run = async (label, body) => {
    setBusy(label);
    try { await api('staff', { pin, ...body }); say('Done'); await refresh(); } catch (e) { say(e.message); } finally { setBusy(''); }
  };
  const loopRows = useMemo(() => [{ id: null, name: 'All videos', detail: 'Everything in the library, mixed by product', mode: 'assorted' }, ...loops.map((l) => ({ id: l.id, name: l.name, detail: `${l.mode === 'assorted' ? 'Assorted' : 'Curated'} · ${l.videoIds.length} videos`, mode: l.mode }))], [loops]);

  const LoopList = ({ current, target }) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {loopRows.map((l) => {
        const on = (current || null) === l.id && !featured;
        return (
          <button key={l.id || 'all'} type="button" disabled={Boolean(busy)} onClick={() => run('loop', { op: 'setLoop', loopId: l.id, target })} className="edt-press"
            style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', textAlign: 'left', cursor: 'pointer', background: on ? C.wh : 'transparent', border: `1px solid ${on ? C.wh : '#3A3A36'}`, color: on ? C.ch : C.wh }}>
            {l.mode === 'assorted' ? <Shuffle size={18} /> : <Film size={18} />}
            <div style={{ flex: 1 }}><Text size={16} weight={500} lh={1.2} color={on ? C.ch : C.wh}>{l.name}</Text><Data size={11} color={on ? C.clay : C.dune}>{l.detail}</Data></div>
            {on && <Check size={18} />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="edt-fade edt-scroll" style={{ position: 'absolute', inset: 0, zIndex: 50, background: C.ch, padding: '28px 32px', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Lock size={18} color={C.lime} /><Data color={C.lime} size={12}>Staff · unlocked</Data></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Btn kind="ondark" h={48} onClick={() => { const n = window.EDTApp; if (n && n.openSettings) n.openSettings(); else say('Kiosk settings only open inside the EDT app'); }}>Kiosk &amp; app settings</Btn>
          <Btn kind="white" h={48} onClick={onClose}>Lock &amp; close</Btn>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: (typeof window !== 'undefined' && window.innerHeight > window.innerWidth) ? '1fr' : '1fr 1.2fr 1fr', gap: 40 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Eyebrow color={C.dune}>This tablet</Eyebrow>
          <Display size={38} color={C.wh}>{d?.store?.name ? `${d.store.name} ·` : ''}<br />{d?.name}</Display>
          <Data color={C.dune} size={11}>{[tv ? `Linked to ${tv.name}` : 'No TV linked', `App ${update.current || 'web'}`].join(' · ')}</Data>
          <div style={{ borderBottom: `1px solid ${C.lineD}`, marginTop: 8 }}>
            {[['Products', config.modules.products], ['Watch', config.modules.watch], ['Hair test', config.modules.hair], ['Heat test', config.modules.heat], ['Anime portrait', config.modules.booth]].map(([n, on]) => (
              <div key={n} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderTop: `1px solid ${C.lineD}` }}><Text size={15} color={C.wh} lh={1.2}>{n}</Text><Toggle dark on={on} label={n} /></div>
            ))}
          </div>
          <Data color={C.muteD} size={11}>Modules are set in the dashboard</Data>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
            {update.available && (update.canInstall
              ? <Btn kind="lime" h={48} icon={<Download size={16} />} onClick={update.install}>{`Update app to ${update.latest.versionName}`}</Btn>
              : <Data color={C.lime} size={11}>{`App ${update.latest.versionName} available — reinstall from /app.apk`}</Data>)}
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn kind="ondark" h={44} style={{ flex: 1 }} onClick={() => window.location.reload()}>Reload</Btn>
            </div>
            <Btn kind="ondark" h={44} onClick={() => { if (window.confirm('Forget this tablet? It will show a new pairing code.')) { clearIdentity(); window.location.reload(); } }}>Reset &amp; pair again</Btn>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Eyebrow color={C.dune} style={{ marginBottom: 4 }}>Tablet attract loop</Eyebrow>
          <LoopList current={config.attractLoopId} target="tablet" />
          <Eyebrow color={C.dune} style={{ margin: '18px 0 4px' }}>Feature a product now</Eyebrow>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {products.map((p) => <Chip key={p.id} dark on={featured === p.id} onClick={() => run('feature', { op: 'feature', productId: p.id, hours: 4, target: 'both' })}>{p.title.replace(/\s+[-–|].*$/, '').slice(0, 20)}</Chip>)}
            {featured && <Chip dark onClick={() => run('feature', { op: 'feature', productId: null, target: 'both' })}>Stop</Chip>}
          </div>
          <Text size={13} color={C.dune} lh={1.45}>{products.length ? 'Plays only that product’s videos on this tablet and the TV for 4 hours, then switches back.' : 'Tag videos with products in the dashboard to feature them.'}</Text>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Eyebrow color={C.dune} style={{ marginBottom: 4 }}>{tv ? tv.name : 'TV'}</Eyebrow>
          {tv ? (
            <>
              <div style={{ display: 'flex', gap: 8 }}>
                {[['prev', SkipBack], ['pause', Pause], ['play', Play], ['next', SkipForward]].map(([op, Icon]) => (
                  <Btn key={op} kind="ondark" h={48} style={{ flex: 1 }} icon={<Icon size={18} />} title={op} onClick={() => run('tv', { op: 'tv', control: op })} />
                ))}
              </div>
              <Eyebrow color={C.dune} style={{ margin: '14px 0 4px' }}>TV loop</Eyebrow>
              <LoopList current={tv.loopId} target="tv" />
            </>
          ) : <Text size={14} color={C.dune}>Link a TV to this tablet in the dashboard.</Text>}
        </div>
      </div>
      {busy && <div style={{ position: 'fixed', right: 32, bottom: 28, ...MONO, fontSize: 12, color: C.dune, textTransform: 'uppercase' }}>Saving…</div>}
    </div>
  );
}
