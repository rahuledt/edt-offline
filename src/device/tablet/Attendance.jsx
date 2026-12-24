// Promoter check-in / check-out on the store tablet (hidden: long-press the
// EDT logo for 2 s). Name → PIN → check in/out (selfie + location) or just
// open their own dashboard. Checking out asks for the day's report first.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Check, Delete, LayoutDashboard, LogIn, LogOut, X } from 'lucide-react';
import { C, SANS, Eyebrow, Data, Display, Text, Btn } from '../../ui/kit.jsx';
import { blobToBase64 } from '../../lib/deviceApi.js';
import { canvasToWebp } from '../../lib/webp.js';
import { usePortrait } from './chrome.jsx';
import PromoterHome, { DayReport } from './PromoterHome.jsx';

const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export default function Attendance({ api, onClose }) {
  const V = usePortrait();
  const [people, setPeople] = useState(null);
  const [err, setErr] = useState('');
  const [who, setWho] = useState(null);
  const [pin, setPin] = useState('');
  const [step, setStep] = useState('pick'); // pick | pin | checking | choose | photo | saving | report | home
  const [me, setMe] = useState(null);       // the promoter's dashboard data
  const [done, setDone] = useState(null);   // the check-in/out just made

  const load = useCallback(() => { api('team').then((r) => setPeople(r.people)).catch((e) => setErr(e.message)); }, [api]);
  useEffect(load, [load]);
  const idleMs = step === 'report' || step === 'home' ? 240000 : 90000;
  useEffect(() => { // leave by itself if nobody touches it
    let t = setTimeout(onClose, idleMs);
    const reset = () => { clearTimeout(t); t = setTimeout(onClose, idleMs); };
    window.addEventListener('pointerdown', reset, true); window.addEventListener('keydown', reset, true);
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', reset, true); window.removeEventListener('keydown', reset, true); };
  }, [onClose, idleMs]);

  useEffect(() => { if (step === 'done') { const t = setTimeout(onClose, 4000); return () => clearTimeout(t); } return undefined; }, [step, onClose]);

  const call = useCallback((action, extra = {}) => api(action, { promoterId: who.id, pin, ...extra }), [api, who, pin]);

  // PIN typed: check it and load their dashboard before anything else.
  const checkPin = useCallback(async () => {
    setStep('checking'); setErr('');
    try { setMe(await api('me', { promoterId: who.id, pin })); setStep('choose'); } catch (e) { setErr(e.message); setPin(''); setStep('pin'); }
  }, [api, who, pin]);

  const submit = async (blob, where) => {
    setStep('saving'); setErr('');
    try {
      const r = await call('attend', { imageBase64: await blobToBase64(blob), mime: blob.type, ...(where || {}) });
      setDone(r);
      if (r.kind === 'out') { setMe(await call('me').catch(() => me)); setStep('report'); } else setStep('done');
    } catch (e) { setErr(e.message); setStep('photo'); }
  };

  const back = () => {
    setErr('');
    if (step === 'photo') setStep('choose');
    else if (step === 'report') setStep('home');
    else { setStep('pick'); setPin(''); setMe(null); setDone(null); }
  };
  const first = who?.name.split(' ')[0];
  const isIn = me ? me.today.in : who?.in;

  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, zIndex: 55, background: C.ch, color: C.wh }}>
      <div style={{ position: 'absolute', left: 32, right: 32, top: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 2 }}>
        {step === 'pick' || step === 'home' || step === 'done'
          ? <Eyebrow color={C.dune}>{step === 'home' ? `Team · ${who.name}${me?.promoter.store ? ` · ${me.promoter.store}` : ''}` : 'Team · check in / out'}</Eyebrow>
          : <button type="button" onClick={back} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'transparent', border: 0, color: C.wh, cursor: 'pointer', height: 44 }}><ArrowLeft size={20} /><Data color={C.wh} size={12}>{step === 'report' ? 'Skip for now' : 'Back'}</Data></button>}
        <Btn kind="ondark" h={44} icon={<X size={16} />} onClick={onClose}>{step === 'home' ? 'Done' : 'Close'}</Btn>
      </div>

      {step === 'pick' && (
        <div style={{ position: 'absolute', left: 32, right: 32, top: 96, bottom: 32, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Display size={52} color={C.wh}>Who’s this?</Display>
          {err && <Text color={C.or}>{err}</Text>}
          {people && !people.length && <Text color={C.dune}>No promoters set up for this store yet. Add them in the dashboard → Team.</Text>}
          <div className="edt-scroll" style={{ display: 'grid', gridTemplateColumns: `repeat(${V ? 2 : 4}, minmax(0,1fr))`, gap: 12, alignContent: 'start' }}>
            {(people || []).map((p) => (
              <button key={p.id} type="button" className="edt-press" onClick={() => { setWho(p); setPin(''); setErr(''); setStep('pin'); }}
                style={{ height: 120, padding: 18, textAlign: 'left', background: '#1E1E1C', border: `1px solid ${p.in ? C.lime : '#2E2E2B'}`, color: C.wh, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <Text size={22} color={C.wh} lh={1.15}>{p.name}</Text>
                <Data color={p.in ? C.lime : C.muteD} size={11}>{p.in ? `In since ${time(p.at)}` : p.at ? `Out at ${time(p.at)}` : 'Not in yet'}</Data>
              </button>
            ))}
          </div>
        </div>
      )}

      {(step === 'pin' || step === 'checking') && who && <PinStep who={who} pin={pin} setPin={setPin} err={err} busy={step === 'checking'} onNext={checkPin} />}

      {step === 'choose' && me && (
        <div className="edt-in" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28 }}>
          <Display size={52} color={C.wh}>{`Hi ${first}.`}</Display>
          <Data color={C.dune} size={12}>{isIn ? `Checked in at ${time(me.today.firstIn)}` : me.today.lastOut ? `Checked out at ${time(me.today.lastOut)}` : 'Not checked in today'}</Data>
          <div style={{ display: 'flex', gap: 16, width: V ? 'calc(100% - 64px)' : 'auto' }}>
            <button type="button" className="edt-press" onClick={() => setStep('photo')} style={{ ...tile, ...(V ? { flex: '1 1 0', width: 'auto', minWidth: 0 } : null), background: isIn ? C.wh : C.lime, color: C.ch }}>
              {isIn ? <LogOut size={30} /> : <LogIn size={30} />}
              <div><Text size={26} lh={1.1}>{isIn ? 'Check out' : 'Check in'}</Text><Data color={C.clay} size={11}>{isIn ? 'Photo, then today’s sales' : 'Quick photo'}</Data></div>
            </button>
            <button type="button" className="edt-press" onClick={() => { setDone(null); setStep('home'); }} style={{ ...tile, ...(V ? { flex: '1 1 0', width: 'auto', minWidth: 0 } : null), background: '#1E1E1C', color: C.wh, border: '1px solid #2E2E2B' }}>
              <LayoutDashboard size={30} />
              <div><Text size={26} color={C.wh} lh={1.1}>My dashboard</Text><Data color={C.muteD} size={11}>Sales · attendance · time off</Data></div>
            </button>
          </div>
        </div>
      )}

      {(step === 'photo' || step === 'saving') && who && <Selfie who={{ ...who, in: isIn }} saving={step === 'saving'} err={err} onShot={submit} />}

      {step === 'report' && me && (
        <DayReport me={me} title={`Before you go, ${first}.`} onSave={async (body) => { setMe(await call('report', body)); setStep('home'); }} />
      )}

      {step === 'done' && done && (
        <div className="edt-in" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <span style={{ width: 88, height: 88, borderRadius: '50%', background: C.lime, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Check size={44} color={C.ch} /></span>
          <Display size={56} color={C.wh}>{`Good ${new Date().getHours() < 12 ? 'morning' : 'day'}, ${first}.`}</Display>
          <Data color={done.late ? C.or : C.dune} size={14}>{`Checked in at ${time(done.at)}${done.late ? ' · after shift start' : ''}`}</Data>
        </div>
      )}

      {step === 'home' && me && (
        <PromoterHome me={me} done={done} call={call} setMe={setMe} onReport={() => setStep('report')} />
      )}
    </div>
  );
}
const tile = { width: 320, height: 200, padding: 24, border: 0, cursor: 'pointer', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' };

function PinStep({ who, pin, setPin, err, busy, onNext }) {
  useEffect(() => { if (pin.length === 4 && !busy) onNext(); }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = usePortrait(); // upright: keys under the name
  const key = (k) => setPin((x) => (k === 'del' ? x.slice(0, -1) : (x + k).slice(0, 4)));
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: V ? 'column' : 'row', gap: V ? 48 : 96 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: V ? 368 : 360 }}>
        <Eyebrow color={C.dune}>Team</Eyebrow>
        <Display size={48} color={C.wh}>{`Hi ${who.name.split(' ')[0]}.`}<br />Your PIN.</Display>
        <div style={{ display: 'flex', gap: 14, margin: '10px 0' }}>{[0, 1, 2, 3].map((i) => <span key={i} style={{ width: 18, height: 18, borderRadius: '50%', background: i < pin.length ? C.wh : 'transparent', border: `1.5px solid ${C.dune}` }} />)}</div>
        <Data color={err ? C.or : C.muteD} size={12}>{busy ? 'Checking…' : err || 'The 4-digit PIN your manager gave you'}</Data>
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

function Selfie({ who, saving, err, onShot }) {
  const ref = useRef(null);
  const stream = useRef(null);
  const V = usePortrait(); // upright: photo on top, button under it
  const SZ = V ? Math.max(260, Math.min(window.innerWidth - 96, window.innerHeight - 480)) : 520;
  const [camErr, setCamErr] = useState('');
  const [count, setCount] = useState(null);
  // Where the tablet is, saved with the photo (best effort; the check-in still works without it).
  const where = useRef(null);
  const [geo, setGeo] = useState('finding');
  useEffect(() => {
    if (!navigator.geolocation) { setGeo('off'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { where.current = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }; setGeo('ok'); },
      () => setGeo('off'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 120000 },
    );
  }, []);
  useEffect(() => {
    let dead = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((s) => { if (dead) { s.getTracks().forEach((t) => t.stop()); return; } stream.current = s; if (ref.current) { ref.current.srcObject = s; ref.current.play().catch(() => {}); } })
      .catch((e) => setCamErr(e?.message || 'Camera not available'));
    return () => { dead = true; stream.current?.getTracks().forEach((t) => t.stop()); };
  }, []);
  const shoot = () => {
    const v = ref.current;
    if (!v?.videoWidth) return;
    const side = Math.min(v.videoWidth, v.videoHeight); const out = Math.min(720, side);
    const c = document.createElement('canvas'); c.width = out; c.height = out;
    const ctx = c.getContext('2d'); ctx.translate(out, 0); ctx.scale(-1, 1);
    ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, out, out);
    setCount(0);
    canvasToWebp(c, 0.8).then((b) => onShot(b, where.current));
  };
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: V ? 'column' : 'row', paddingTop: V ? 56 : 0, boxSizing: 'border-box', gap: V ? 32 : 64 }}>
      <div style={{ width: SZ, height: SZ, flex: 'none', position: 'relative', overflow: 'hidden', borderRadius: '50%', background: '#000' }}>
        <video ref={ref} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: V ? 'calc(100% - 96px)' : 380 }}>
        <Eyebrow color={C.dune}>{who.in ? 'Checking out' : 'Checking in'}</Eyebrow>
        <Display size={46} color={C.wh}>A quick photo.</Display>
        <Text size={15} color={C.dune} lh={1.45}>Look at the camera. The photo, time and this tablet’s location are saved for your attendance record.</Text>
        <Data color={geo === 'ok' ? C.lime : C.muteD} size={11}>{geo === 'ok' ? 'Location found' : geo === 'finding' ? 'Finding location…' : 'Location not available on this tablet'}</Data>
        {(camErr || err) && <Text size={14} color={C.or}>{camErr || err}</Text>}
        <Btn kind={who.in ? 'white' : 'lime'} h={64} icon={<Camera size={20} />} disabled={saving || count !== null || Boolean(camErr)} onClick={shoot}>
          {saving ? 'Saving…' : who.in ? 'Check out' : 'Check in'}
        </Btn>
      </div>
    </div>
  );
}
