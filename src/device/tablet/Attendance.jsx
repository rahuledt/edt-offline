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
  const [err, setErr] = useState('');
  const [who, setWho] = useState(null);
  const [pin, setPin] = useState('');
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState('login'); // login | checking | choose | photo | saving | report | home
  const [me, setMe] = useState(null);       // the promoter's dashboard data
  const [moved, setMoved] = useState(false); // this sign-in moved them to this store
  const [done, setDone] = useState(null);   // the check-in/out just made

  // Where this tablet is, looked up as soon as the sign-in opens and saved with it.
  const place = useRef(null); const placed = useRef(null);
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((g) => {
      place.current = { lat: g.coords.latitude, lng: g.coords.longitude, accuracy: g.coords.accuracy };
      placed.current?.();
    }, () => {}, { enableHighAccuracy: true, timeout: 20000, maximumAge: 120000 });
  }, []);
  const idleMs = step === 'report' || step === 'home' ? 240000 : 90000;
  useEffect(() => { // leave by itself if nobody touches it
    let t = setTimeout(onClose, idleMs);
    const reset = () => { clearTimeout(t); t = setTimeout(onClose, idleMs); };
    window.addEventListener('pointerdown', reset, true); window.addEventListener('keydown', reset, true);
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', reset, true); window.removeEventListener('keydown', reset, true); };
  }, [onClose, idleMs]);

  useEffect(() => { if (step === 'done') { const t = setTimeout(onClose, 4000); return () => clearTimeout(t); } return undefined; }, [step, onClose]);

  const call = useCallback((action, extra = {}) => api(action, { promoterId: who.id, pin, ...extra }), [api, who, pin]);

  // Number and PIN typed: sign in and load their dashboard before anything else.
  const signIn = useCallback(async () => {
    setStep('checking'); setErr('');
    try {
      const had = place.current;
      const r = await api('promoterLogin', { phone, pin, ...(had || {}) });
      setWho({ id: r.promoterId, name: r.me.promoter.name }); setMe(r.me); setMoved(Boolean(r.moved)); setStep('choose');
      if (!had) { // location still being found: add it to this sign-in when it arrives
        const send = () => { placed.current = null; api('promoterPlace', { promoterId: r.promoterId, pin, loginId: r.loginId, ...place.current }).catch(() => {}); };
        if (place.current) send(); else placed.current = send;
      }
    } catch (e) { setErr(e.message); setPin(''); setStep('login'); }
  }, [api, phone, pin]);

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
    else { setStep('login'); setPhone(''); setPin(''); setWho(null); setMe(null); setDone(null); }
  };
  const first = who?.name.split(' ')[0];
  const isIn = me ? me.today.in : who?.in;

  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, zIndex: 55, background: C.ch, color: C.wh }}>
      <div style={{ position: 'absolute', left: 32, right: 32, top: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 2 }}>
        {step === 'login' || step === 'checking' || step === 'home' || step === 'done'
          ? <Eyebrow color={C.dune}>{step === 'home' ? `Team · ${who.name}${me?.promoter.store ? ` · ${me.promoter.store}` : ''}` : 'Team · check in / out'}</Eyebrow>
          : <button type="button" onClick={back} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'transparent', border: 0, color: C.wh, cursor: 'pointer', height: 44 }}><ArrowLeft size={20} /><Data color={C.wh} size={12}>{step === 'report' ? 'Skip for now' : 'Back'}</Data></button>}
        <Btn kind="ondark" h={44} icon={<X size={16} />} onClick={onClose}>{step === 'home' ? 'Done' : 'Close'}</Btn>
      </div>

      {(step === 'login' || step === 'checking') && <SignIn phone={phone} setPhone={setPhone} pin={pin} setPin={setPin} err={err} setErr={setErr} busy={step === 'checking'} onNext={signIn} />}

      {step === 'choose' && me && (
        <div className="edt-in" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28 }}>
          <Display size={52} color={C.wh}>{`Hi ${first}.`}</Display>
          <Data color={C.dune} size={12}>{isIn ? `Checked in at ${time(me.today.firstIn)}` : me.today.lastOut ? `Checked out at ${time(me.today.lastOut)}` : 'Not checked in today'}</Data>
          {me.promoter.store && <Text size={16} color={moved ? C.lime : C.dune}>{moved ? `You’re now at ${me.promoter.store}. Your manager can see the move.` : me.promoter.store}</Text>}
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

// Mobile number, then PIN, on one keypad. Ten digits jump to the PIN; four digits sign in.
function SignIn({ phone, setPhone, pin, setPin, err, setErr, busy, onNext }) {
  const V = usePortrait(); // upright: keys under the fields
  const [at, setAt] = useState('phone');
  useEffect(() => { if (pin.length === 4 && phone.length === 10 && !busy) onNext(); }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = (k) => {
    if (busy) return;
    setErr('');
    if (at === 'phone') {
      const v = k === 'del' ? phone.slice(0, -1) : (phone + k).slice(0, 10);
      setPhone(v); if (v.length === 10) setAt('pin');
    } else if (k === 'del' && !pin) setAt('phone');
    else setPin(k === 'del' ? pin.slice(0, -1) : (pin + k).slice(0, 4));
  };
  const box = (on) => ({ ...SANS, height: 68, padding: '0 18px', display: 'flex', alignItems: 'center', gap: 12, background: '#1E1E1C', border: `2px solid ${on ? C.lime : '#2E2E2B'}`, color: C.wh, cursor: 'pointer', textAlign: 'left', width: '100%', boxSizing: 'border-box' });
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: V ? 'column' : 'row', gap: V ? 32 : 72, paddingTop: 40, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: 368 }}>
        <Display size={48} color={C.wh}>Sign in.</Display>
        <Text size={15} color={C.dune} lh={1.4}>Your mobile number and 4-digit PIN. The store, this tablet and its location are saved with your sign-in.</Text>
        <Data color={C.dune} size={11}>Mobile number</Data>
        <button type="button" aria-label="Mobile number" onClick={() => setAt('phone')} style={box(at === 'phone')}>
          <span style={{ fontSize: 20, color: C.dune }}>+91</span>
          <span style={{ fontSize: 28, fontWeight: 300, letterSpacing: '0.02em', color: phone ? C.wh : '#5A5A54' }}>{phone ? `${phone.slice(0, 5)} ${phone.slice(5)}` : '00000 00000'}</span>
        </button>
        <Data color={C.dune} size={11}>PIN</Data>
        <button type="button" aria-label="PIN" onClick={() => setAt('pin')} style={box(at === 'pin')}>
          {[0, 1, 2, 3].map((i) => <span key={i} style={{ width: 18, height: 18, borderRadius: '50%', background: i < pin.length ? C.wh : 'transparent', border: `1.5px solid ${C.dune}` }} />)}
        </button>
        <Text size={15} color={err ? C.or : C.dune} lh={1.35} style={{ minHeight: 40 }}>{busy ? 'Signing in…' : err || (at === 'phone' ? 'Type your mobile number' : 'Now your PIN')}</Text>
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
