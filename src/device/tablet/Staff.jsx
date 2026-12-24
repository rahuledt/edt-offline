// Tablet · staff panel (T15). Opened by holding the logo for 3 s → PIN.
// Switch the tablet's attract loop and the TV's loop, feature a product,
// control the TV, update the app.
import React, { useEffect, useMemo, useState } from 'react';
import { Delete, Lock, Pause, Play, SkipBack, SkipForward, Shuffle, Film, Check, Download } from 'lucide-react';
import { C, MONO, SANS, Eyebrow, Data, Display, Text, Btn, Chip, Toggle } from '../../ui/kit.jsx';
import { withTabletDefaults, featureActive } from '../../lib/displayDefaults.js';
import { clearIdentity } from '../../lib/deviceApi.js';
import { usePortrait } from './chrome.jsx';
import { useAppUpdate } from '../appUpdate.js';

export default function StaffPanel({ bundle, api, onClose, refresh, say }) {
  const [pin, setPin] = useState(null);
  if (!pin) return <PinPad api={api} onOk={setPin} onCancel={onClose} />;
  return <Panel bundle={bundle} api={api} pin={pin} onClose={onClose} refresh={refresh} say={say} />;
}

export function PinPad({ api, onOk, onCancel }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (v.length < 4) return;
    setBusy(true);
    api('staff', { pin: v, op: 'verify' }).then(() => onOk(v)).catch((e) => { setErr(e.status === 403 ? 'Wrong PIN' : e.message); setV(''); }).finally(() => setBusy(false));
  }, [v, api, onOk]);
  const V = usePortrait(); // upright: keys under the name
  const key = (k) => { setErr(''); setV((x) => (k === 'del' ? x.slice(0, -1) : (x + k).slice(0, 4))); };
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, zIndex: 50, background: C.ch, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: V ? 'column' : 'row', gap: V ? 48 : 96 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: V ? 368 : 340 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Lock size={18} color={C.lime} /><Eyebrow color={C.lime}>Staff only</Eyebrow></div>
        <Display size={48} color={C.wh}>Enter PIN.</Display>
        <div style={{ display: 'flex', gap: 14, margin: '10px 0' }}>{[0, 1, 2, 3].map((i) => <span key={i} style={{ width: 18, height: 18, borderRadius: '50%', background: i < v.length ? C.wh : 'transparent', border: `1.5px solid ${C.dune}` }} />)}</div>
        <Data color={err ? C.or : C.muteD} size={12}>{busy ? 'Checking…' : err || 'Ask your store manager for the PIN'}</Data>
        <Btn kind="ondark" h={44} style={{ width: 140 }} onClick={onCancel}>Cancel</Btn>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: V ? 'repeat(3, 116px)' : 'repeat(3, 96px)', gap: 10 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) => (k === '' ? <span key="x" /> : (
          <button key={k} type="button" onClick={() => key(k)} className="edt-press" aria-label={k === 'del' ? 'Delete' : k}
            style={{ ...SANS, height: 96, background: '#1E1E1C', border: 0, color: C.wh, fontSize: 36, fontWeight: 300, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {k === 'del' ? <Delete size={26} color={C.wh} /> : k}
          </button>
        )))}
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
