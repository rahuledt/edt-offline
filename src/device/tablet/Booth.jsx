// Tablet · anime portrait booth (T13–T14).
// Live camera → 3·2·1 → Gemini repaint → shown on the linked TV + QR to save it.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, SwitchCamera } from 'lucide-react';
import { C, MONO, Eyebrow, Data, Display, Text, Bar, Btn, QR } from '../../ui/kit.jsx';
import { requestStylize, boostSaturation, applyGrain } from '../../lib/stylize.js';
import { blobToBase64 } from '../../lib/deviceApi.js';
import { TopBar, Back } from './chrome.jsx';

const FACING_KEY = 'edt-kiosk-facing';
const toJpeg = (dataUrl) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); c.toBlob((b) => (b ? resolve(b) : reject(new Error('Encode failed'))), 'image/jpeg', 0.92); };
  img.onerror = reject; img.src = dataUrl;
});

export default function Booth({ go, tv, api, say, setBusyFlow }) {
  const videoRef = useRef(null);
  const stageRef = useRef(null);
  const streamRef = useRef(null);
  const [facing, setFacing] = useState(() => { try { return localStorage.getItem(FACING_KEY) || 'user'; } catch { return 'user'; } });
  const [phase, setPhase] = useState('ready'); // ready | countdown | painting | done | error
  const [count, setCount] = useState(3);
  const [camErr, setCamErr] = useState('');
  const [result, setResult] = useState(null); // { url, image }
  const [error, setError] = useState('');
  const [secs, setSecs] = useState(0);

  const send = useCallback((state) => { if (tv) api('command', { cmd: { type: 'boothStatus', state } }).catch(() => {}); }, [api, tv]);

  const start = useCallback(async () => {
    setCamErr('');
    streamRef.current?.getTracks().forEach((t) => t.stop());
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      streamRef.current = s;
      if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play().catch(() => {}); }
    } catch (e) {
      setCamErr(e?.name === 'NotAllowedError' ? 'Camera access is blocked — allow it in the app settings.' : `Can’t start the camera (${e?.message || e?.name}).`);
    }
  }, [facing]);
  useEffect(() => { start(); return () => streamRef.current?.getTracks().forEach((t) => t.stop()); }, [start]);
  useEffect(() => () => { send('idle'); setBusyFlow(false); }, [send, setBusyFlow]);

  const capture = () => new Promise((resolve, reject) => {
    const v = videoRef.current; const stage = stageRef.current;
    if (!v?.videoWidth) { reject(new Error('Camera not ready yet')); return; }
    const target = 16 / 9; const vw = v.videoWidth; const vh = v.videoHeight;
    let sx = 0; let sy = 0; let sw = vw; let sh = vh;
    if (vw / vh > target) { sw = vh * target; sx = (vw - sw) / 2; } else { sh = vw / target; sy = (vh - sh) / 2; }
    const c = document.createElement('canvas'); c.width = Math.round(sw); c.height = Math.round(sh);
    const ctx = c.getContext('2d');
    if (facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Capture failed'))), 'image/jpeg', 0.92);
    void stage;
  });

  const run = async () => {
    let blob;
    try { blob = await capture(); } catch (e) { setError(e.message); setPhase('error'); send('idle'); return; }
    setPhase('painting'); send('painting'); setBusyFlow(true);
    try {
      const raw = await requestStylize(blob, { aspectRatio: '16:9' });
      const finished = await applyGrain(await boostSaturation(raw, 115), 12);
      const jpeg = await toJpeg(finished);
      let url = null;
      if (tv) {
        const r = await api('portrait', { imageBase64: await blobToBase64(jpeg), mime: 'image/jpeg' });
        url = r.url;
      }
      setResult({ image: finished, url }); setPhase('done');
    } catch (e) {
      setError(e.message || 'Something went wrong'); setPhase('error'); send('idle');
    } finally { setBusyFlow(false); }
  };

  useEffect(() => {
    if (phase !== 'countdown') return undefined;
    if (count === 0) { run(); return undefined; }
    const t = setTimeout(() => setCount((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, count]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== 'painting') return undefined;
    setSecs(0); const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'done' && phase !== 'error') return undefined;
    const t = setTimeout(() => { setPhase('ready'); setResult(null); setError(''); }, phase === 'done' ? 30000 : 15000);
    return () => clearTimeout(t);
  }, [phase]);

  const flip = () => { const n = facing === 'user' ? 'environment' : 'user'; try { localStorage.setItem(FACING_KEY, n); } catch {} setFacing(n); };
  const go3 = () => { if (phase === 'ready' && !camErr) { setCount(3); setPhase('countdown'); send('countdown'); } };

  if (phase === 'done' && result) {
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <TopBar tv={tv} left={<Back label="Anime portrait" onClick={() => { setPhase('ready'); setResult(null); }} />} />
        <div className="edt-in" style={{ position: 'absolute', left: 32, top: 96, width: 'calc(62% - 32px)', aspectRatio: '16/9', padding: 10, boxSizing: 'border-box', background: C.wh, boxShadow: `0 0 0 1px ${C.line}` }}>
          <img src={result.image} alt="Your portrait" style={{ width: '100%', height: '100%', objectFit: 'cover', animation: 'edt-reveal 1s ease' }} />
        </div>
        {tv && <div style={{ position: 'absolute', left: 32, top: 'calc(96px + (62vw - 32px) * 9 / 16 + 20px)', display: 'flex', gap: 10, alignItems: 'center' }}><Bar h={30}>{`Now on ${tv.name}`}</Bar><Data size={11}>{`Painted in ${secs} s`}</Data></div>}
        <div style={{ position: 'absolute', left: 'calc(62% + 40px)', right: 32, top: 110, bottom: 32, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Eyebrow>Your portrait</Eyebrow>
          <Display size={50}>That’s you,<br />the EDT way.</Display>
          {result.url ? (
            <>
              <Text size={16} color={C.clay} lh={1.45}>Scan to save it on your phone.</Text>
              <QR url={result.url} size={190} style={{ border: `1px solid ${C.line}`, padding: 6 }} />
            </>
          ) : <Text size={16} color={C.clay} lh={1.45}>Link a TV to this tablet to save and share portraits.</Text>}
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Btn kind="dark" h={56} style={{ width: '100%' }} onClick={() => { setPhase('ready'); setResult(null); }}>Next person</Btn>
            <Btn kind="light" h={44} onClick={() => go('home')}>Done</Btn>
          </div>
        </div>
      </div>
    );
  }

  const painting = phase === 'painting';
  return (
    <div ref={stageRef} style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <video ref={videoRef} playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: facing === 'user' ? 'scaleX(-1)' : 'none', filter: painting ? 'blur(18px) brightness(.6)' : 'none', transition: 'filter .6s' }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(19,19,19,.55), rgba(19,19,19,0) 22%, rgba(19,19,19,0) 70%, rgba(19,19,19,.7))' }} />
      <TopBar dark tv={tv} left={<Back dark label="Home" onClick={() => go('home')} />} />
      {!painting && [['left', 'top', '3px 0 0 3px'], ['right', 'top', '3px 3px 0 0'], ['left', 'bottom', '0 0 3px 3px'], ['right', 'bottom', '0 3px 3px 0']].map(([x, y, bw]) => (
        <div key={x + y} style={{ position: 'absolute', [x]: 96, [y]: y === 'top' ? 96 : 150, width: 28, height: 28, borderStyle: 'solid', borderColor: C.wh, borderWidth: bw }} />
      ))}
      {phase === 'countdown' && <div key={count} className="edt-in" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Display size={220} color={C.wh}>{count || '✦'}</Display></div>}
      {painting && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <Eyebrow color={C.or}>{tv ? `Painting · then on ${tv.name}` : 'Painting'}</Eyebrow>
          <Display size={72} color={C.wh}>Painting you…</Display>
          <div style={{ width: 320, height: 4, background: '#3A3A36', overflow: 'hidden' }}><div style={{ width: '40%', height: '100%', background: C.or, animation: 'edt-sweep 1.4s ease-in-out infinite' }} /></div>
          <Data color={C.dune} size={12}>{`${secs} s · usually about 15 s`}</Data>
        </div>
      )}
      {(camErr || phase === 'error') && (
        <div style={{ position: 'absolute', left: '50%', top: '42%', transform: 'translate(-50%,-50%)', width: 520, background: C.wh, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Eyebrow color={C.ch}>Something went wrong</Eyebrow>
          <Text size={16} lh={1.45}>{camErr || error}</Text>
          <Btn kind="dark" h={48} icon={<RefreshCw size={16} />} onClick={() => { setPhase('ready'); setError(''); if (camErr) start(); }}>Try again</Btn>
        </div>
      )}
      {!painting && (
        <div style={{ position: 'absolute', left: 32, right: 32, bottom: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><Eyebrow color={C.or} size={12}>Anime portrait</Eyebrow><Text size={22} color={C.wh} lh={1.2}>Become an EDT illustration.</Text></div>
          <button type="button" aria-label="Take portrait" onClick={go3} disabled={phase !== 'ready'} className="edt-press"
            style={{ width: 92, height: 92, borderRadius: '50%', background: C.or, border: `4px solid ${C.wh}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: phase === 'ready' ? 1 : 0.5 }}>
            <Camera size={34} color={C.ch} />
          </button>
          <Btn kind="ondark" h={44} icon={<SwitchCamera size={16} />} onClick={flip}>Flip</Btn>
        </div>
      )}
      <span style={{ display: 'none', ...MONO }} />
    </div>
  );
}
