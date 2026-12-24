// Tablet · SUKI Care-Dry test with the trichoscope (T07–T12).
// Intro → 7 questions → 3 close-ups (crown, hairline, temple) → analysis →
// routine → take it home (QR, or name + mobile with consent).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, QrCode, RefreshCw, ScanSearch } from 'lucide-react';
import { C, MONO, SANS, Wordmark, Eyebrow, Data, Display, Text, Bar, Tag, Btn, Chip, Dot, Img, Halftone, QR } from '../../ui/kit.jsx';
import { QUESTIONS, ZONES, recommend, LEVEL_WORD, SCALE_WORD } from '../../lib/suki.js';
import { deviceApi, loadIdentity } from '../../lib/deviceApi.js';
import { TopBar, Back, usePortrait } from './chrome.jsx';
import { track } from '../track.js';

const hairApi = (action, extra) => deviceApi(action, loadIdentity(), extra, '/api/hair');
const SCOPE_KEY = 'edt-scope-camera';
const SCOPE_HINT = /usb|uvc|scope|micro|endoscop|external|digital/i;

export default function HairTest({ go, products, productById, tv, say, setBusyFlow, look }) {
  const [step, setStep] = useState('intro'); // intro | q | scope | analysing | result | home
  const [qi, setQi] = useState(0);
  const [answers, setAnswers] = useState({});
  const [shots, setShots] = useState([]); // [{ zone, base64, preview }]
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const suki = useMemo(() => products.find((p) => p.category === 'beauty') || [...productById.values()].find((p) => p.category === 'beauty'), [products, productById]);

  const analyse = useCallback(async () => {
    setStep('analysing'); setError(''); setBusyFlow(true);
    try {
      const r = await hairApi('analyze', { answers, images: shots.map(({ zone, base64 }) => ({ zone, base64, mime: 'image/jpeg' })) });
      setResult(r); setStep('result'); track('hair_done');
    } catch (e) {
      setError(e.message || 'Analysis failed');
      setResult({ routine: recommend(answers, null), readings: null, offline: true });
      setStep('result');
    } finally { setBusyFlow(false); }
  }, [answers, shots, setBusyFlow]);

  if (step === 'intro') return <Intro onStart={() => setStep('q')} go={go} look={look} />;
  if (step === 'q') {
    return (
      <Question q={QUESTIONS[qi]} index={qi} value={answers[QUESTIONS[qi].id]}
        onBack={() => (qi ? setQi(qi - 1) : setStep('intro'))}
        onPick={(v) => {
          setAnswers((a) => ({ ...a, [QUESTIONS[qi].id]: v }));
          setTimeout(() => { if (qi < QUESTIONS.length - 1) setQi(qi + 1); else setStep('scope'); }, 260);
        }} />
    );
  }
  if (step === 'scope') return <Scope shots={shots} setShots={setShots} onBack={() => { setQi(QUESTIONS.length - 1); setStep('q'); }} onDone={analyse} say={say} />;
  if (step === 'analysing') return <Analysing shots={shots} />;
  if (step === 'result') return <Result result={result} answers={answers} error={error} tv={tv} suki={suki} go={go} onRetake={() => { setShots([]); setStep('scope'); }} onHome={() => setStep('home')} />;
  return <TakeHome result={result} say={say} onDone={() => go('home')} onBack={() => setStep('result')} />;
}

// ---------- T07 intro ----------
export function Intro({ onStart, go, look }) {
  const steps = [['01', 'Seven quick questions', 'Your hair, your routine — 40 seconds'], ['02', 'Three close-ups', 'The scope looks at crown, hairline and temple'], ['03', 'Your SUKI routine', 'Attachment, mode and finish — yours to keep']];
  const V = usePortrait();
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <Img src={look?.wallpapers?.hair || '/brand/brand-01.jpg'} style={V ? { position: 'absolute', left: 0, right: 0, top: 0, height: '34%' } : { position: 'absolute', left: 0, top: 0, bottom: 0, width: '44%' }} />
      <TopBar dark showTv={false} left={<Back dark label="Home" onClick={() => go('home')} />} />
      <div className="edt-in" style={{ position: 'absolute', left: V ? 48 : 'calc(44% + 64px)', right: 48, top: V ? 'calc(34% + 40px)' : 104, bottom: 40, display: 'flex', flexDirection: 'column', gap: 22 }}>
        <Eyebrow color={C.lime}>SUKI · Care-Dry test</Eyebrow>
        <Display size={50} color={C.wh} style={{ whiteSpace: 'pre-line' }}>{look?.texts?.hairHeadline || 'Every hair is different.\nSo is the care.'}</Display>
        <div style={{ borderBottom: `1px solid ${C.lineD}` }}>
          {steps.map(([n, t, s]) => (
            <div key={n} style={{ display: 'flex', gap: 18, padding: '15px 0', borderTop: `1px solid ${C.lineD}`, alignItems: 'baseline' }}>
              <Data color={C.lime} size={13}>{n}</Data>
              <div><Text size={20} color={C.wh} lh={1.2}>{t}</Text><Text size={14} color={C.dune} lh={1.35}>{s}</Text></div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Btn kind="lime" h={60} style={{ width: '100%' }} onClick={onStart}>Start the test · 3 min</Btn>
          <Text size={13} color={C.dune} lh={1.45}>Not a diagnosis — a smarter way to find the SUKI setup for how you already care for your hair. Close-ups are deleted after 24 hours.</Text>
        </div>
      </div>
    </div>
  );
}

// ---------- T08 question ----------
const WAVES = {
  straight: 'M10 8v48M24 8v48M38 8v48',
  wavy: 'M10 8c8 8-8 16 0 24s-8 16 0 24M24 8c8 8-8 16 0 24s-8 16 0 24M38 8c8 8-8 16 0 24s-8 16 0 24',
  curly: 'M14 8c10 4-10 8 0 12s-10 8 0 12-10 8 0 12-10 8 0 12M34 8c10 4-10 8 0 12s-10 8 0 12-10 8 0 12-10 8 0 12',
};
function Question({ q, index, value, onPick, onBack }) {
  const V = usePortrait(); // upright: answers are full-width rows that fill the screen
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TopBar showTv={false} left={<Back label="Back" onClick={onBack} />} right={<Data size={11}>SUKI Care-Dry test</Data>} />
      <div style={{ position: 'absolute', left: 32, right: 32, top: 84, display: 'flex', gap: 6 }}>
        {QUESTIONS.map((x, k) => <span key={x.id} style={{ flex: 1, height: 4, background: k <= index ? C.lime : C.line, transition: 'background .3s' }} />)}
      </div>
      <div key={q.id} className="edt-in" style={{ position: 'absolute', left: 32, right: 32, top: 136, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Eyebrow>{`${String(index + 1).padStart(2, '0')} / ${String(QUESTIONS.length).padStart(2, '0')}`}</Eyebrow>
        <Display size={52}>{q.title}</Display>
        {q.hint && <Text size={18} color={C.clay}>{q.hint}</Text>}
      </div>
      <div key={`${q.id}-o`} style={V ? { position: 'absolute', left: 32, right: 32, top: 330, bottom: 32, display: 'flex', flexDirection: 'column', gap: 12 } : { position: 'absolute', left: 32, right: 32, bottom: 48, display: 'flex', gap: 16 }}>
        {q.options.map(([v, l], k) => {
          const on = value === v;
          return (
            <button key={v} type="button" onClick={() => onPick(v)} className="edt-press edt-in"
              style={{ animationDelay: `${k * 60}ms`, ...(V ? { flex: '1 1 0', minHeight: 0, maxHeight: 240, flexDirection: 'row', alignItems: 'center', gap: 28, padding: '0 28px' } : { flex: 1, height: 300, flexDirection: 'column', alignItems: 'flex-start', padding: 24 }), border: `1px solid ${on ? C.ch : C.line}`, background: on ? C.ch : C.wh, color: on ? C.wh : C.ch, display: 'flex', justifyContent: 'space-between', cursor: 'pointer', textAlign: 'left' }}>
              {q.id === 'type'
                ? <svg width="48" height="64" viewBox="0 0 48 64" fill="none" stroke={on ? C.lime : C.ch} strokeWidth="2" aria-hidden><path d={WAVES[v]} /></svg>
                : <Data color={on ? C.lime : C.clay} size={13}>{String.fromCharCode(65 + k)}</Data>}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <span style={{ ...SANS, fontWeight: 300, fontSize: !V && l.length > 12 ? 30 : 40, letterSpacing: '-0.04em', lineHeight: 1 }}>{l}</span>
                {on && <Check size={26} color={C.lime} />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- T09 scope capture ----------
function Scope({ shots, setShots, onBack, onDone, say }) {
  const V = usePortrait(); // upright: camera circle on top, steps and buttons below
  // The circle takes whatever height the steps and buttons leave, so Capture is always on screen.
  const SZ = V ? Math.max(260, Math.min(window.innerWidth - 80, window.innerHeight - 600, 720)) : Math.min(620, window.innerHeight - 140);
  const CX = V ? `calc(50% - ${SZ / 2}px)` : 48; // circle left
  const TOP = V ? 84 : 100;
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const failedRef = useRef(new Set());
  const [cams, setCams] = useState([]);
  const [camId, setCamId] = useState(() => { try { return localStorage.getItem(SCOPE_KEY) || ''; } catch { return ''; } });
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState('');
  const [flash, setFlash] = useState(false);
  // USB trichoscope through the EDT Offline app (tablets that don't pass USB
  // cameras to the browser). Used whenever it's connected, unless staff pick
  // a tablet camera.
  const imgRef = useRef(null);
  const native = typeof window !== 'undefined' && typeof window.EDTApp?.scopeStatus === 'function' ? window.EDTApp : null;
  const [usb, setUsb] = useState(() => { try { return native ? JSON.parse(native.scopeStatus()) : null; } catch { return null; } });
  const [useUsb, setUseUsb] = useState(true);
  const usbOn = Boolean(native && usb?.state === 'open' && !usb?.raw && useUsb);
  useEffect(() => {
    if (!native) return undefined;
    window.__edtScope = (s) => setUsb(s);
    native.scopeConnect?.();
    return () => { window.__edtScope = null; };
  }, [native]);
  useEffect(() => {
    if (!usbOn) return undefined;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setReady(false); setErr('');
    window.__edtScopeFrame = (b64) => { if (imgRef.current) imgRef.current.src = `data:image/jpeg;base64,${b64}`; setReady(true); };
    native.scopeStream(true);
    return () => { native.scopeStream(false); window.__edtScopeFrame = null; };
  }, [usbOn, native]);
  const zi = Math.min(shots.length, ZONES.length - 1);
  const zone = ZONES[zi];
  const done = shots.length >= ZONES.length;

  const start = useCallback(async (id) => {
    setReady(false); setErr('');
    streamRef.current?.getTracks().forEach((t) => t.stop());
    try {
      const video = id ? { deviceId: { exact: id }, width: { ideal: 1280 }, height: { ideal: 960 } } : { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } };
      const s = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      streamRef.current = s;
      if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play().catch(() => {}); }
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      setCams(list);
      if (!id) {
        const scope = list.find((d) => SCOPE_HINT.test(d.label) && !failedRef.current.has(d.deviceId));
        if (scope && scope.deviceId !== s.getVideoTracks()[0]?.getSettings?.().deviceId) { setCamId(scope.deviceId); return; }
      }
      setReady(true);
    } catch (e) {
      if (id) { failedRef.current.add(id); try { localStorage.removeItem(SCOPE_KEY); } catch {} setCamId(''); return; }
      setErr(e?.name === 'NotAllowedError' ? 'Camera access is blocked — allow it in the app settings.' : `Can't open a camera (${e?.message || e?.name}).`);
    }
  }, []);

  useEffect(() => { if (!usbOn) start(camId); }, [camId, start, usbOn]);
  // The scope is refused until the app has the Camera permission. Once a tablet
  // camera has opened (permission given), try the scope again, once.
  const usbRetried = useRef(false);
  useEffect(() => {
    if (!native || !ready || usb?.state !== 'denied' || usbRetried.current) return;
    usbRetried.current = true;
    native.scopeConnect?.();
  }, [native, ready, usb?.state]);
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);
  useEffect(() => {
    const onChange = async () => setCams((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
    navigator.mediaDevices?.addEventListener?.('devicechange', onChange);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', onChange);
  }, []);

  const pick = (id) => { setUseUsb(false); try { localStorage.setItem(SCOPE_KEY, id); } catch {} setCamId(id); };
  const keep = (src, w, h) => {
    const side = Math.min(w, h);
    const out = Math.min(1024, side);
    const c = document.createElement('canvas'); c.width = out; c.height = out;
    c.getContext('2d').drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
    const url = c.toDataURL('image/jpeg', 0.85);
    setFlash(true); setTimeout(() => setFlash(false), 250);
    setShots((s) => [...s.slice(0, zi), { zone: zone.id, base64: url.split(',')[1], preview: url }]);
  };
  const capture = () => {
    if (usbOn) {
      const b64 = native.scopeCapture();
      if (!b64) return;
      const im = new Image();
      im.onload = () => keep(im, im.naturalWidth, im.naturalHeight);
      im.src = `data:image/jpeg;base64,${b64}`;
      return;
    }
    const v = videoRef.current;
    if (!v?.videoWidth) return;
    keep(v, v.videoWidth, v.videoHeight);
  };

  const activeLabel = cams.find((d) => d.deviceId === (streamRef.current?.getVideoTracks()[0]?.getSettings?.().deviceId))?.label || '';
  const isScope = usbOn || SCOPE_HINT.test(activeLabel);
  const usbNote = native && useUsb ? ({ asking: 'Tap Allow on the screen to use the scope', denied: 'USB access was refused — tap Connect scope', error: 'Scope found but it didn’t start — unplug it and plug it in again', noframes: 'Scope connected but sends no picture — unplug and plug in again' })[usb?.state] : null;
  // Small line for staff while the scope's picture hasn't arrived (helps us fix it remotely).
  const [dbg, setDbg] = useState('');
  useEffect(() => {
    if (!native?.scopeDebug || ready) return undefined;
    const t = setInterval(() => { try { const d = JSON.parse(native.scopeDebug()); setDbg(`USB ${d.state} · ${d.frames || 0} frames · ${(d.log || []).slice(-1)[0] || ''}`); } catch { /* ignore */ } }, 1000);
    const b = setInterval(() => window.__edtBeat?.(), 8000); // send the scope log while it's not working
    return () => { clearInterval(t); clearInterval(b); };
  }, [native, ready]);

  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <TopBar dark showTv={false} left={<Back dark label="Questions" onClick={onBack} />}
        right={<Data color={isScope ? C.lime : C.dune} size={11}>{usbNote || (ready ? (isScope ? 'Scope connected' : 'Using a tablet camera') : 'Starting camera…')}</Data>} />
      <div style={{ position: 'absolute', left: CX, top: TOP, width: SZ, height: SZ, borderRadius: '50%', overflow: 'hidden', background: '#000' }}>
        <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', display: usbOn ? 'none' : 'block' }} />
        {usbOn && <img ref={imgRef} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
        {done && shots[ZONES.length - 1] && <img src={shots[ZONES.length - 1].preview} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
        {flash && <div style={{ position: 'absolute', inset: 0, background: C.wh, opacity: 0.8 }} />}
        {err && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60, textAlign: 'center' }}><Text color={C.wh} size={16}>{err}</Text></div>}
      </div>
      <div style={{ position: 'absolute', left: CX, top: TOP, width: SZ, height: SZ, borderRadius: '50%', boxShadow: 'inset 0 0 0 1px rgba(219,232,40,.6)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: V ? 'calc(50% - 10px)' : 48 + SZ / 2 - 10, top: TOP + SZ / 2 - 10, width: 20, height: 20, border: `1.5px solid ${C.lime}`, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: V ? 32 : 64, top: TOP + 16 }}><Bar bg={C.ch} fg={C.lime} h={24}>{ready ? 'Live' : '…'}</Bar></div>

      <div style={{ position: 'absolute', left: V ? 32 : SZ + 104, right: V ? 32 : 48, top: V ? TOP + SZ + 24 : 100, bottom: V ? 24 : 36, display: 'flex', flexDirection: 'column', gap: V ? 14 : 16 }}>
        <Eyebrow color={C.lime}>{done ? 'All three close-ups' : `Close-up ${zi + 1} of ${ZONES.length}`}</Eyebrow>
        <Display size={56} color={C.wh}>{done ? 'Ready.' : zone.title}</Display>
        <Text size={17} color={C.dune} lh={1.45}>{done ? 'Check the close-ups below, retake any, then read them.' : `${zone.how} Hold still, then capture.`}</Text>
        <div style={V ? { display: 'flex', gap: 8, flex: 'none' } : { borderBottom: `1px solid ${C.lineD}` }}>
          {ZONES.map((z, k) => {
            const shot = shots[k];
            const now = k === zi && !done;
            return (
              <div key={z.id} style={V ? { flex: '1 1 0', minWidth: 0, display: 'grid', gridTemplateColumns: '48px 1fr', columnGap: 10, alignItems: 'center', height: 76, padding: '0 12px', border: `1px solid ${now ? C.lime : C.lineD}` } : { display: 'flex', alignItems: 'center', gap: 14, padding: '10px 0', borderTop: `1px solid ${C.lineD}` }}>
                {shot ? <img src={shot.preview} alt="" style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }} /> : <span style={{ width: 40, height: 40, borderRadius: '50%', border: `1px solid ${now ? C.lime : '#4A4A45'}`, flex: 'none' }} />}
                <div style={V ? { minWidth: 0 } : { display: 'contents' }}>
                <Text size={17} color={shot || now ? C.wh : C.muteD} lh={1.2}>{z.title}</Text>
                <span style={{ marginLeft: V ? 0 : 'auto' }}>
                  {shot ? <button type="button" onClick={() => setShots((s) => s.slice(0, k))} style={{ ...MONO, background: 'transparent', border: 0, color: C.wh, fontSize: 12, minHeight: V ? 30 : 40, padding: V ? 0 : '0 8px', textDecoration: 'underline', textTransform: 'uppercase', cursor: 'pointer' }}>Retake</button>
                    : <Data color={now ? C.lime : C.muteD} size={11}>{now ? 'Now' : 'Next'}</Data>}
                </span>
                </div>
              </div>
            );
          })}
        </div>
        {(cams.length > 1 || native) && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {native && (usb?.state === 'open'
              ? <Chip dark on={usbOn} onClick={() => setUseUsb(true)}>{`USB · ${(usb.name || 'Scope').slice(0, 16)}`}</Chip>
              : <Chip dark on={false} onClick={() => { setUseUsb(true); native.scopeConnect?.(); }}>Connect scope</Chip>)}
            {cams.map((d, k) => <Chip key={d.deviceId || k} dark on={!usbOn && (d.deviceId === camId || (!camId && d.label === activeLabel))} onClick={() => pick(d.deviceId)}>{(d.label || `Camera ${k + 1}`).replace(/\s*\(.*\)$/, '').slice(0, 22)}</Chip>)}
          </div>
        )}
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {done
            ? <Btn kind="lime" h={64} style={{ width: '100%' }} icon={<ScanSearch size={20} />} onClick={onDone}>Read my close-ups</Btn>
            : <Btn kind="lime" h={64} style={{ width: '100%' }} icon={<Camera size={20} />} onClick={capture} disabled={!ready}>Capture</Btn>}
          {!done && shots.length >= 1 && <Btn kind="ondark" h={44} onClick={onDone}>{`Continue with ${shots.length} close-up${shots.length > 1 ? 's' : ''}`}</Btn>}
          {!ready && !err && <Btn kind="ondark" h={44} icon={<RefreshCw size={16} />} onClick={() => (usbOn ? native.scopeConnect?.() : start(camId))}>Retry camera</Btn>}
          {!ready && dbg && <Data color={C.muteD} size={11}>{dbg}</Data>}
        </div>
      </div>
    </div>
  );
}

// ---------- T10 analysing ----------
function Analysing({ shots }) {
  const lines = ['Counting strands', 'Looking at strand thickness', 'Checking for flakes and oil', 'Matching your answers', 'Building your SUKI routine'];
  const [k, setK] = useState(0);
  useEffect(() => { const t = setInterval(() => setK((x) => Math.min(lines.length - 1, x + 1)), 2600); return () => clearInterval(t); }, [lines.length]);
  const V = usePortrait();
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.star }}>
      <Halftone color={C.lime} style={{ left: -120, top: -60, width: 820, height: 920 }} />
      <TopBar showTv={false} />
      <div style={V ? { position: 'absolute', left: 32, right: 32, top: 150, display: 'flex', justifyContent: 'space-around' } : { position: 'absolute', left: 96, top: 250, display: 'flex', gap: 24 }}>
        {shots.map((s, i) => (
          <div key={s.zone} style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
            <div style={{ width: V ? 176 : 128, height: V ? 176 : 128, borderRadius: '50%', overflow: 'hidden', animation: `edt-pulse 2.4s ${i * 0.3}s ease-in-out infinite` }}><img src={s.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
            <Data color={C.ch} size={11}>{s.zone}</Data>
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', left: V ? 56 : '53%', right: 56, top: V ? 480 : 140, bottom: 56, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Eyebrow>SUKI · Care-Dry test</Eyebrow>
        <Display size={56}>Reading your<br />close-ups.</Display>
        <div style={{ borderBottom: `1px solid ${C.line}`, marginTop: 12 }}>
          {lines.map((t, i) => (
            <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 0', borderTop: `1px solid ${C.line}` }}>
              {i < k ? <Check size={18} /> : i === k ? <Dot color={C.ch} size={10} style={{ animation: 'edt-pulse 1s infinite' }} /> : <Dot color={C.line} size={10} />}
              <Text size={17} color={i <= k ? C.ch : C.clay} lh={1.2}>{t}</Text>
            </div>
          ))}
        </div>
        <Data size={11} style={{ marginTop: 'auto' }}>Usually 10–20 seconds</Data>
      </div>
    </div>
  );
}

// ---------- T11 result ----------
function Result({ result, answers, error, tv, suki, go, onRetake, onHome }) {
  const routine = result?.routine || recommend(answers, null);
  const r = result?.readings;
  const rows = r ? [
    ['Density', LEVEL_WORD[r.density] || '—'], ['Fine strands', LEVEL_WORD[r.fine] || '—'],
    ['Flaking', SCALE_WORD[r.flaking] ?? '—'], ['Oil at the roots', SCALE_WORD[r.oil] ?? '—'],
  ] : [];
  const note = r?.perZone?.find((z) => z.note)?.note;
  const V = usePortrait(); // upright: close-ups on top, routine below
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TopBar tv={tv} left={<Back label="Retake close-ups" onClick={onRetake} />} />
      <div className="edt-in" style={V ? { position: 'absolute', left: 32, right: 32, top: 96, height: 'calc(42% - 110px)', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 12 } : { position: 'absolute', left: 32, top: 100, bottom: 32, width: 'calc(42% - 48px)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Eyebrow>Your close-ups</Eyebrow>
        {r ? (
          <>
            <div style={{ background: C.star, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><Tag cat="beauty" h={22}>SUKI</Tag><Data size={11}>{`${r.zones || rows.length} zones read`}</Data></div>
              <Display size={44}>{LEVEL_WORD[r.density] || 'Medium'} density</Display>
              {note && <Text size={14} color={C.clay} lh={1.4}>{note}</Text>}
            </div>
            <div style={{ borderBottom: `1px solid ${C.line}` }}>
              {rows.map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '11px 0', borderTop: `1px solid ${C.line}` }}><Text size={15} lh={1.2}>{k}</Text><Text size={16} weight={500} lh={1.2}>{v}</Text></div>)}
            </div>
          </>
        ) : (
          <div style={{ background: C.star, padding: 20 }}><Text size={15} color={C.clay} lh={1.45}>{error ? `We couldn’t read the close-ups (${error}). Your routine below comes from your answers.` : 'Routine from your answers.'}</Text></div>
        )}
        <Text size={12} color={C.clay} lh={1.45} style={{ marginTop: 'auto' }}>Not a diagnosis. Readings come from close-ups and only guide your drying routine — they’re not a medical opinion.</Text>
      </div>
      <div style={V ? { position: 'absolute', left: 0, right: 0, bottom: 0, height: '58%', background: C.ch, padding: '40px 40px 32px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12 } : { position: 'absolute', right: 0, top: 0, bottom: 0, width: '58%', background: C.ch, padding: '96px 40px 32px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Eyebrow color={C.lime}>Your SUKI routine</Eyebrow>
        <Display size={46} color={C.wh}>{routine.attachment}<br />+ CareDry™</Display>
        <Data color={C.dune} size={11}>{routine.profile}</Data>
        <div className="edt-scroll" style={{ flex: 1, minHeight: 0, borderBottom: `1px solid ${C.lineD}`, marginTop: 4 }}>
          {routine.steps.map((s, i) => (
            <div key={s.k + s.v} style={{ display: 'grid', gridTemplateColumns: '28px 104px 1fr', gap: 14, padding: '12px 0', borderTop: `1px solid ${C.lineD}`, alignItems: 'baseline' }}>
              <Data color={C.lime} size={12}>{String(i + 1).padStart(2, '0')}</Data><Data color={C.dune} size={11}>{s.k}</Data>
              <div><Text size={18} color={C.wh} lh={1.2}>{s.v}</Text><Text size={13} color={C.dune} lh={1.3}>{s.why}</Text></div>
            </div>
          ))}
          {routine.notes.map((n) => <div key={n} style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: `1px solid ${C.lineD}` }}><Dot color={C.lime} size={6} style={{ marginTop: 8 }} /><Text size={14} color={C.dune} lh={1.4}>{n}</Text></div>)}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Btn kind="lime" h={56} style={{ flex: 1 }} icon={<QrCode size={18} />} onClick={onHome}>Take it home</Btn>
          {suki && <Btn kind="ondark" h={56} onClick={() => go('product', { product: suki })}>See SUKI</Btn>}
        </div>
      </div>
    </div>
  );
}

// ---------- T12 take home ----------
function TakeHome({ result, say, onDone, onBack }) {
  const V = usePortrait();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(90);
  useEffect(() => { const t = setInterval(() => setLeft((s) => s - 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (left <= 0) onDone(); }, [left, onDone]);
  const touch = () => setLeft(90);

  const submit = async () => {
    setBusy(true);
    try { await hairApi('lead', { testId: result.id, name, phone, consent }); setSent(true); } catch (e) { say(e.message); } finally { setBusy(false); }
  };
  const field = { height: 52, border: `1px solid ${C.line}`, padding: '0 14px', fontSize: 17, letterSpacing: '-0.04em', background: C.wh, outline: 'none', borderRadius: 0 };
  return (
    <div style={{ position: 'absolute', inset: 0 }} onPointerDown={touch}>
      <TopBar showTv={false} left={<Back label="Your routine" onClick={onBack} />} />
      <div className="edt-in" style={{ position: 'absolute', left: 32, top: V ? 88 : 104, width: V ? 'auto' : 520, right: V ? 32 : 'auto', display: 'flex', flexDirection: V ? 'row' : 'column', alignItems: V ? 'center' : undefined, gap: V ? 28 : 18 }}>
        {V && result?.url && <QR url={result.url} size={V ? 270 : 250} style={{ border: `1px solid ${C.line}`, padding: 8, flex: 'none' }} />}
        <div style={{ display: 'flex', flexDirection: 'column', gap: V ? 14 : 18, minWidth: 0 }}>
          <Eyebrow>Take it home</Eyebrow>
          <Display size={V ? 46 : 54}>Scan to keep<br />your routine.</Display>
          <Text size={17} color={C.clay} lh={1.45}>Opens on your phone — routine, readings and SUKI settings. Nothing to install.</Text>
          {!result?.url && <Text color={C.clay}>The QR code needs the internet — ask our team to note your routine.</Text>}
        </div>
        {!V && result?.url && <QR url={result.url} size={250} style={{ border: `1px solid ${C.line}`, padding: 8 }} />}
      </div>
      {result?.id && (
        <div style={{ position: 'absolute', right: 32, top: V ? 408 : 104, width: V ? 'auto' : 540, left: V ? 32 : 'auto', background: C.star, padding: 28, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {sent ? (
            <>
              <Eyebrow color={C.ch}>Done</Eyebrow>
              <Display size={40}>Thanks{name ? `, ${name.split(' ')[0]}` : ''}.</Display>
              <Text size={15} color={C.clay} lh={1.45}>Our team will reach out about SUKI. Scan the code to keep your routine now.</Text>
            </>
          ) : (
            <>
              <Eyebrow color={C.ch}>Or let us follow up · optional</Eyebrow>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><Data size={11}>Name</Data><input value={name} onChange={(e) => setName(e.target.value)} style={field} autoComplete="off" /></label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><Data size={11}>Mobile · +91</Data><input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ''))} inputMode="numeric" maxLength={12} style={field} autoComplete="off" /></label>
              <button type="button" onClick={() => setConsent(!consent)} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: 'transparent', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer' }}>
                <span style={{ width: 22, height: 22, flex: 'none', border: `1.5px solid ${C.ch}`, background: consent ? C.ch : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{consent && <Check size={16} color={C.wh} />}</span>
                <Text size={14} lh={1.45}>EDT may contact me about SUKI and my routine. I can opt out any time.</Text>
              </button>
              <Btn kind="dark" h={56} style={{ width: '100%' }} disabled={!consent || phone.replace(/\D/g, '').length < 10 || busy} onClick={submit}>{busy ? 'Saving…' : 'Send my details'}</Btn>
              <Text size={12} color={C.clay} lh={1.4}>We keep your name, number and routine — never the close-ups.</Text>
            </>
          )}
        </div>
      )}
      <div style={{ position: 'absolute', left: 32, right: 32, bottom: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${C.line}`, paddingTop: 18 }}>
        <Data size={11}>{`Session clears in ${Math.floor(Math.max(0, left) / 60)}:${String(Math.max(0, left) % 60).padStart(2, '0')}`}</Data>
        <Btn kind="light" h={48} onClick={onDone}>Done</Btn>
      </div>
    </div>
  );
}
