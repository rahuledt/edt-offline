// SUKI heat test — a thermal camera looks at two hair strands at once:
// a regular dryer blows on the left one, SUKI on the right. The tablet shows
// the live heat picture, the hottest point on each side, and after 15 seconds
// the difference. Needs the EDT Offline app and a USB thermal camera.
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, RotateCcw } from 'lucide-react';
import { C, Eyebrow, Data, Display, Text, Btn, SANS } from '../../ui/kit.jsx';
import { TopBar, Back } from './chrome.jsx';
import { b64ToBytes, decodeThermal, paintThermal, THERMAL_SIZE } from '../../lib/thermal.js';

const SECONDS = 15;
const { W, H } = THERMAL_SIZE;

// While °C isn't decoded for a frame type, one sample of it is sent per app start.
const sampled = new Set();

export default function HeatTest({ go, products, openProduct, setBusyFlow, api }) {
  const native = typeof window !== 'undefined' && typeof window.EDTApp?.scopeStatus === 'function' ? window.EDTApp : null;
  const [step, setStep] = useState('intro'); // intro | live | result
  const [usb, setUsb] = useState(() => { try { return native ? JSON.parse(native.scopeStatus()) : null; } catch { return null; } });
  const [now, setNow] = useState(null);      // { left, right, celsius }
  const [swap, setSwap] = useState(false);   // SUKI on the left instead
  const [run, setRun] = useState(null);      // { endsAt }
  const [left, setLeft] = useState(0);
  const [result, setResult] = useState(null);
  const canvas = useRef(null); const small = useRef(null);
  const peak = useRef({ a: -1e9, b: -1e9, sumA: 0, sumB: 0, n: 0 });
  const frames = useRef(0);
  const camOk = Boolean(native && usb?.state === 'open' && usb?.raw);

  useEffect(() => {
    if (!native) return undefined;
    window.__edtScope = (s) => setUsb(s);
    native.scopeConnect?.();
    return () => { window.__edtScope = null; };
  }, [native]);

  useEffect(() => { setBusyFlow?.(step === 'live'); return () => setBusyFlow?.(false); }, [step, setBusyFlow]);

  // Live frames from the camera.
  useEffect(() => {
    if (step !== 'live' || !native) return undefined;
    if (!small.current) { small.current = document.createElement('canvas'); small.current.width = W; small.current.height = H; }
    window.__edtScopeRaw = (b64, w) => {
      const d = decodeThermal(b64ToBytes(b64), w);
      frames.current += 1;
      // While this camera's format is being worked out: send two sample frames.
      if (!d.celsius && frames.current === 40 && !sampled.has(b64.length)) { sampled.add(b64.length); api?.('debugBlob', { b64, name: `thermal-${w}-${d.debug.rows || 0}` }).catch(() => {}); }
      if (frames.current === 1 || frames.current % 40 === 0) { window.__edtHeatDebug = { ...d.debug, celsius: d.celsius, frames: frames.current }; if (frames.current === 1) window.__edtBeat?.(); }
      if (!d.values) return;
      const r = paintThermal(small.current.getContext('2d'), d.values, d.celsius);
      const c = canvas.current;
      if (c) { const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(small.current, 0, 0, c.width, c.height); }
      setNow({ ...r, celsius: d.celsius });
    };
    native.scopeStream(true);
    return () => { native.scopeStream(false); window.__edtScopeRaw = null; };
  }, [step, native]);

  // During the timed run: remember the hottest reading on each side.
  useEffect(() => {
    if (!run || !now) return;
    const p = peak.current;
    p.a = Math.max(p.a, now.left.v); p.b = Math.max(p.b, now.right.v);
    p.sumA += now.left.v; p.sumB += now.right.v; p.n += 1; p.lo = now.lo; p.celsius = now.celsius;
  }, [now, run]);
  useEffect(() => {
    if (!run) return undefined;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((run.endsAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(t);
        const p = peak.current;
        const reg = swap ? p.b : p.a; const suki = swap ? p.a : p.b;
        setResult({ reg, suki, celsius: p.celsius, lo: p.lo, image: canvas.current?.toDataURL('image/jpeg', 0.85), swap });
        setRun(null); setStep('result');
      }
    }, 200);
    return () => clearInterval(t);
  }, [run, swap]);

  const start = () => { peak.current = { a: -1e9, b: -1e9, sumA: 0, sumB: 0, n: 0 }; setLeft(SECONDS); setRun({ endsAt: Date.now() + SECONDS * 1000 }); };
  const again = () => { setResult(null); setNow(null); setStep('live'); };
  const suki = products.find((p) => /^suki/i.test(p.title));
  const names = swap ? ['SUKI', 'Regular dryer'] : ['Regular dryer', 'SUKI'];
  const show = (v, celsius) => (v == null || v < -1e8 ? '—' : celsius ? `${Math.round(v)}°C` : `${Math.round((v / 255) * 100)}`);
  const status = !native ? 'Open this on the store tablet app' : camOk ? 'Thermal camera connected' : usb?.state === 'open' ? 'That’s the hair scope — plug in the thermal camera' : usb?.state === 'asking' ? 'Tap Allow on the screen' : usb?.state === 'noframes' ? 'Camera found, but no picture — unplug and plug it in again' : 'Plug the thermal camera into the tablet';

  if (step === 'intro') {
    const steps = [['01', 'Two hair strands, side by side', 'Hang them on the stand about a hand apart, facing the tablet’s camera'], ['02', 'Regular dryer left, SUKI right', 'Both on their hottest setting, the same distance from the hair'], ['03', 'Watch the heat for 15 seconds', 'The camera shows how hot each strand gets']];
    return (
      <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
        <TopBar dark showTv={false} left={<Back dark label="Home" onClick={() => go('home')} />} right={<Data color={camOk ? C.lime : C.dune} size={11}>{status}</Data>} />
        <div className="edt-in" style={{ position: 'absolute', left: 64, right: 64, top: 104, bottom: 40, display: 'flex', gap: 56 }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Eyebrow color={C.lime}>SUKI · heat test</Eyebrow>
            <Display size={56} color={C.wh}>Heat you can see.</Display>
            <Text size={18} color={C.dune} lh={1.45} style={{ maxWidth: 520 }}>Too much heat is what damages hair. A thermal camera shows how hot a regular dryer makes it — and how SUKI keeps it in the safe zone.</Text>
            <div style={{ marginTop: 'auto' }}><Btn kind="lime" h={64} style={{ width: 360 }} onClick={() => setStep('live')}>Start</Btn></div>
          </div>
          <div style={{ width: 520, borderBottom: `1px solid ${C.lineD}`, alignSelf: 'center' }}>
            {steps.map(([n, t, s]) => (
              <div key={n} style={{ display: 'flex', gap: 18, padding: '18px 0', borderTop: `1px solid ${C.lineD}`, alignItems: 'baseline' }}>
                <Data color={C.lime} size={13}>{n}</Data>
                <div><Text size={21} color={C.wh} lh={1.2}>{t}</Text><Text size={14} color={C.dune} lh={1.4}>{s}</Text></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (step === 'result' && result) {
    const { reg, suki: sk, celsius } = result;
    const diff = reg - sk;
    const clear = celsius ? diff >= 3 : diff >= 12;
    const headline = clear ? (celsius ? `SUKI kept the hair ${Math.round(diff)}°C cooler.` : 'SUKI kept the hair cooler.') : 'Both read about the same.';
    const base = celsius ? Math.min(result.lo ?? 22, 25) : 0;
    const bar = (v) => `${Math.max(6, Math.min(100, ((v - base) / ((Math.max(reg, sk) - base) || 1)) * 100))}%`;
    return (
      <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
        <TopBar dark showTv={false} left={<Back dark label="Home" onClick={() => go('home')} />} />
        <div className="edt-in" style={{ position: 'absolute', left: 48, right: 48, top: 96, bottom: 36, display: 'flex', gap: 40 }}>
          <div style={{ width: 600, flex: 'none', position: 'relative', alignSelf: 'center' }}>
            {result.image && <img src={result.image} alt="Heat picture of both hair strands" style={{ width: '100%', display: 'block' }} />}
            <Data color={C.wh} size={11} style={{ position: 'absolute', left: 12, top: 10 }}>{result.swap ? 'SUKI' : 'Regular dryer'}</Data>
            <Data color={C.wh} size={11} style={{ position: 'absolute', right: 12, top: 10 }}>{result.swap ? 'Regular dryer' : 'SUKI'}</Data>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 22, justifyContent: 'center' }}>
            <Eyebrow color={C.lime}>After 15 seconds</Eyebrow>
            <Display size={48} color={C.wh}>{headline}</Display>
            {[['Regular dryer', reg, C.or], ['SUKI', sk, C.lime]].map(([l, v, col]) => (
              <div key={l}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}><Text size={18} color={C.wh} style={{ flex: 1 }}>{l}</Text><span style={{ ...SANS, fontSize: 44, fontWeight: 300, color: C.wh, letterSpacing: '-0.03em' }}>{show(v, celsius)}</span></div>
                <div style={{ height: 10, background: '#2E2E2B' }}><div style={{ height: '100%', width: bar(v), background: col }} /></div>
              </div>
            ))}
            <Text size={14} color={C.dune} lh={1.45}>{!clear ? 'Check that both dryers are on, on their hottest setting and the same distance from the hair, then run it again.' : celsius ? 'Hottest point on each hair strand, measured by the thermal camera.' : 'Heat level of the hottest point on each strand (100 = hottest in the picture).'}</Text>
            <div style={{ display: 'flex', gap: 12, marginTop: 6 }}>
              <Btn kind="ondark" h={56} icon={<RotateCcw size={18} />} onClick={again}>Run again</Btn>
              {suki && <Btn kind="lime" h={56} style={{ flex: 1 }} onClick={() => openProduct(suki)}>See SUKI</Btn>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // live
  const vL = now?.left.v; const vR = now?.right.v;
  const dot = (s, k) => (now ? <span key={k} style={{ position: 'absolute', left: `${(s.x / W) * 100}%`, top: `${(s.y / H) * 100}%`, width: 22, height: 22, marginLeft: -11, marginTop: -11, border: `2px solid ${C.wh}`, borderRadius: '50%', boxShadow: '0 0 0 1px rgba(0,0,0,.6)' }} /> : null);
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <TopBar dark showTv={false} left={<Back dark label="Back" onClick={() => { setRun(null); setStep('intro'); }} />} right={<Data color={camOk ? C.lime : C.dune} size={11}>{status}</Data>} />
      <div style={{ position: 'absolute', left: 48, top: 92, bottom: 32, width: 792, display: 'flex', alignItems: 'center' }}>
        <div style={{ position: 'relative', width: '100%', aspectRatio: `${W}/${H}`, background: '#000' }}>
          <canvas ref={canvas} width={792} height={594} style={{ width: '100%', height: '100%', display: 'block' }} />
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 0, borderLeft: '1px dashed rgba(255,255,255,.6)' }} />
          <Data color={C.wh} size={12} style={{ position: 'absolute', left: 14, top: 12 }}>{names[0]}</Data>
          <Data color={C.wh} size={12} style={{ position: 'absolute', right: 14, top: 12 }}>{names[1]}</Data>
          {now && dot(now.left, 'l')}{now && dot(now.right, 'r')}
          {!now && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 40, textAlign: 'center' }}><Text size={18} color={C.dune}>{camOk ? 'Starting the camera…' : status}</Text></div>}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 880, right: 48, top: 104, bottom: 36, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Eyebrow color={C.lime}>{run ? `Measuring · ${left} s` : 'Live'}</Eyebrow>
        {[[names[0], vL], [names[1], vR]].map(([l, v]) => (
          <div key={l} style={{ background: '#1E1E1C', padding: '16px 18px' }}>
            <Data color={C.dune} size={11}>{`${l} · hottest point`}</Data>
            <div style={{ ...SANS, fontSize: 64, fontWeight: 300, color: C.wh, letterSpacing: '-0.04em', lineHeight: 1.1 }}>{show(v, now?.celsius)}</div>
          </div>
        ))}
        {now && !now.celsius && <Data color={C.muteD} size={10}>Heat level, 0–100 (this camera isn’t sending °C yet)</Data>}
        {run && <div style={{ height: 6, background: '#2E2E2B' }}><div style={{ height: '100%', width: `${100 - (left / SECONDS) * 100}%`, background: C.lime, transition: 'width .2s linear' }} /></div>}
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Btn kind="ondark" h={48} icon={<ArrowLeftRight size={16} />} disabled={Boolean(run)} onClick={() => setSwap((s) => !s)}>Swap sides</Btn>
          <Btn kind="lime" h={64} disabled={!now || Boolean(run)} onClick={start}>{run ? `${left} s…` : `Start ${SECONDS}-second test`}</Btn>
          <Text size={13} color={C.dune} lh={1.4}>Turn both dryers on, then press Start.</Text>
        </div>
      </div>
    </div>
  );
}
