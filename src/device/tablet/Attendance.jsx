// Promoter check-in / check-out on the store tablet (hidden: hold the
// top-right corner for 3 s). Name → 4-digit PIN → selfie → done.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Check, Delete, X } from 'lucide-react';
import { C, SANS, Eyebrow, Data, Display, Text, Btn } from '../../ui/kit.jsx';
import { blobToBase64 } from '../../lib/deviceApi.js';
import { canvasToWebp } from '../../lib/webp.js';

const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export default function Attendance({ api, onClose }) {
  const [people, setPeople] = useState(null);
  const [err, setErr] = useState('');
  const [who, setWho] = useState(null);
  const [pin, setPin] = useState('');
  const [step, setStep] = useState('pick'); // pick | pin | photo | saving | done
  const [done, setDone] = useState(null);

  const load = useCallback(() => { api('team').then((r) => setPeople(r.people)).catch((e) => setErr(e.message)); }, [api]);
  useEffect(load, [load]);
  useEffect(() => { // leave by itself if nobody touches it
    let t = setTimeout(onClose, 90000);
    const reset = () => { clearTimeout(t); t = setTimeout(onClose, 90000); };
    window.addEventListener('pointerdown', reset, true);
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', reset, true); };
  }, [onClose]);
  useEffect(() => { if (step === 'done') { const t = setTimeout(onClose, 6000); return () => clearTimeout(t); } return undefined; }, [step, onClose]);

  const submit = async (blob) => {
    setStep('saving'); setErr('');
    try {
      const r = await api('attend', { promoterId: who.id, pin, imageBase64: await blobToBase64(blob), mime: blob.type });
      setDone(r); setStep('done');
    } catch (e) {
      setErr(e.message); setPin('');
      setStep(/PIN/i.test(e.message) ? 'pin' : 'photo');
    }
  };

  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, zIndex: 55, background: C.ch, color: C.wh }}>
      <div style={{ position: 'absolute', left: 32, right: 32, top: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {step === 'pick' || step === 'done'
          ? <Eyebrow color={C.dune}>Team · check in / out</Eyebrow>
          : <button type="button" onClick={() => { setStep(step === 'photo' ? 'pin' : 'pick'); setPin(''); setErr(''); }} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'transparent', border: 0, color: C.wh, cursor: 'pointer', height: 44 }}><ArrowLeft size={20} /><Data color={C.wh} size={12}>Back</Data></button>}
        <Btn kind="ondark" h={44} icon={<X size={16} />} onClick={onClose}>Close</Btn>
      </div>

      {step === 'pick' && (
        <div style={{ position: 'absolute', left: 32, right: 32, top: 96, bottom: 32, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Display size={52} color={C.wh}>Who’s this?</Display>
          {err && <Text color={C.or}>{err}</Text>}
          {people && !people.length && <Text color={C.dune}>No promoters set up for this store yet. Add them in the dashboard → Team.</Text>}
          <div className="edt-scroll" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12, alignContent: 'start' }}>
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

      {step === 'pin' && who && <PinStep who={who} pin={pin} setPin={setPin} err={err} onNext={() => { setErr(''); setStep('photo'); }} />}
      {(step === 'photo' || step === 'saving') && who && <Selfie who={who} saving={step === 'saving'} err={err} onShot={submit} />}

      {step === 'done' && done && (
        <div className="edt-in" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <span style={{ width: 88, height: 88, borderRadius: '50%', background: done.kind === 'in' ? C.lime : C.wh, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Check size={44} color={C.ch} /></span>
          <Display size={56} color={C.wh}>{done.kind === 'in' ? `Good ${new Date().getHours() < 12 ? 'morning' : 'day'}, ${done.name.split(' ')[0]}.` : `See you, ${done.name.split(' ')[0]}.`}</Display>
          <Data color={done.late ? C.or : C.dune} size={14}>{`${done.kind === 'in' ? 'Checked in' : 'Checked out'} at ${time(done.at)}${done.late ? ' · after shift start' : ''}`}</Data>
        </div>
      )}
    </div>
  );
}

function PinStep({ who, pin, setPin, err, onNext }) {
  useEffect(() => { if (pin.length === 4) onNext(); }, [pin, onNext]);
  const key = (k) => setPin((x) => (k === 'del' ? x.slice(0, -1) : (x + k).slice(0, 4)));
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 96 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: 360 }}>
        <Eyebrow color={C.dune}>{who.in ? 'Checking out' : 'Checking in'}</Eyebrow>
        <Display size={48} color={C.wh}>{`Hi ${who.name.split(' ')[0]}.`}<br />Your PIN.</Display>
        <div style={{ display: 'flex', gap: 14, margin: '10px 0' }}>{[0, 1, 2, 3].map((i) => <span key={i} style={{ width: 18, height: 18, borderRadius: '50%', background: i < pin.length ? C.wh : 'transparent', border: `1.5px solid ${C.dune}` }} />)}</div>
        <Data color={err ? C.or : C.muteD} size={12}>{err || 'The 4-digit PIN your manager gave you'}</Data>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 96px)', gap: 10 }}>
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
  const [camErr, setCamErr] = useState('');
  const [count, setCount] = useState(null);
  useEffect(() => {
    let dead = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((s) => { if (dead) { s.getTracks().forEach((t) => t.stop()); return; } stream.current = s; if (ref.current) { ref.current.srcObject = s; ref.current.play().catch(() => {}); } })
      .catch((e) => setCamErr(e?.message || 'Camera not available'));
    return () => { dead = true; stream.current?.getTracks().forEach((t) => t.stop()); };
  }, []);
  useEffect(() => {
    if (count === null) return undefined;
    if (count === 0) {
      const v = ref.current;
      const side = Math.min(v.videoWidth, v.videoHeight); const out = Math.min(720, side);
      const c = document.createElement('canvas'); c.width = out; c.height = out;
      const ctx = c.getContext('2d'); ctx.translate(out, 0); ctx.scale(-1, 1);
      ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, out, out);
      setCount(null);
      canvasToWebp(c, 0.8).then(onShot);
      return undefined;
    }
    const t = setTimeout(() => setCount((n) => n - 1), 800);
    return () => clearTimeout(t);
  }, [count, onShot]);
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 64 }}>
      <div style={{ width: 520, height: 520, position: 'relative', overflow: 'hidden', borderRadius: '50%', background: '#000' }}>
        <video ref={ref} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
        {count !== null && count > 0 && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Display size={180} color={C.wh}>{count}</Display></div>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: 380 }}>
        <Eyebrow color={C.dune}>{who.in ? 'Checking out' : 'Checking in'}</Eyebrow>
        <Display size={46} color={C.wh}>A quick photo.</Display>
        <Text size={15} color={C.dune} lh={1.45}>Look at the camera. The photo is only for your attendance record.</Text>
        {(camErr || err) && <Text size={14} color={C.or}>{camErr || err}</Text>}
        <Btn kind={who.in ? 'white' : 'lime'} h={64} icon={<Camera size={20} />} disabled={saving || count !== null || Boolean(camErr)} onClick={() => setCount(3)}>
          {saving ? 'Saving…' : who.in ? 'Check out' : 'Check in'}
        </Btn>
      </div>
    </div>
  );
}
