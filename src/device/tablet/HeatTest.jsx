// SUKI heat test — a thermal camera watches a hair strand while a dryer blows on it.
// Two recordings, one after the other: a regular dryer, then SUKI. Each one draws
// the heat on the hair second by second, and the result puts both lines on one
// chart. Needs the EDT Offline app and a USB thermal camera.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { askCameraPermission } from './usbCamera.js';
import { RotateCcw, RotateCw, FlipHorizontal2, X, Check } from 'lucide-react';
import { C, Eyebrow, Data, Display, Text, Btn, SANS } from '../../ui/kit.jsx';
import { TopBar, Back, usePortrait } from './chrome.jsx';
import { b64ToBytes, decodeThermal, paintThermal, THERMAL_SIZE } from '../../lib/thermal.js';

const SECONDS = 15;
const { W, H } = THERMAL_SIZE;
const WHO = { reg: { name: 'Regular dryer', color: C.or }, suki: { name: 'SUKI', color: C.lime } };

// While °C isn't decoded for a frame type, one sample of it is sent per app start.
const sampled = new Set();
// Where a point of the camera's picture lands after turning and mirroring it, in % of the box.
function spot({ x, y }, { rot, flip }) {
  let u = x / W; let v = y / H;
  for (let r = 0; r < rot; r += 90) [u, v] = [1 - v, u];
  if (flip) u = 1 - u;
  return { left: `${u * 100}%`, top: `${v * 100}%` };
}

// The other way round: which point of the camera's picture sits under a tap (u, v from 0 to 1).
function fromTap(u, v, { rot, flip }) {
  if (flip) u = 1 - u;
  for (let r = 0; r < rot; r += 90) [u, v] = [v, 1 - u];
  const keep = (n, max) => Math.max(2, Math.min(max - 3, Math.round(n)));
  return { x: keep(u * W, W), y: keep(v * H, H) };
}
// Temperature of a small patch (5 × 5 points) around one point of the picture.
function readAt(values, { x, y }) {
  let sum = 0;
  for (let j = -2; j <= 2; j += 1) for (let i = -2; i <= 2; i += 1) sum += values[(y + j) * W + x + i];
  return sum / 25;
}
// A ring on the picture with its reading beside it.
function Mark({ at, view, color, label, strong }) {
  const p = spot(at, view); const left = parseFloat(p.left) > 78; const low = parseFloat(p.top) > 90; const high = parseFloat(p.top) < 6;
  return (
    <div style={{ position: 'absolute', ...p, pointerEvents: 'none' }}>
      <span style={{ position: 'absolute', width: strong ? 34 : 20, height: strong ? 34 : 20, transform: 'translate(-50%,-50%)', border: `${strong ? 3 : 2}px solid ${color}`, borderRadius: '50%', boxShadow: '0 0 0 1px rgba(0,0,0,.6), inset 0 0 0 1px rgba(0,0,0,.4)' }} />
      {strong && <span style={{ position: 'absolute', width: 5, height: 5, transform: 'translate(-50%,-50%)', background: color, borderRadius: '50%' }} />}
      <span style={{ ...SANS, position: 'absolute', top: low ? -34 : high ? 4 : strong ? -17 : -12, [left ? 'right' : 'left']: strong ? 24 : 16, background: strong ? color : 'rgba(19,19,19,.75)', color: strong ? C.ch : C.wh, fontSize: strong ? 22 : 14, lineHeight: strong ? '34px' : '24px', padding: strong ? '0 10px' : '0 7px', whiteSpace: 'nowrap' }}>{label}</span>
    </div>
  );
}

// What one recording looked like, leaving out the first two seconds while the hair warms up.
function summary(pts) {
  const v = pts.filter((p) => p.t >= 2).map((p) => p.v);
  if (v.length < 4) return null;
  const s = [...v].sort((a, b) => a - b);
  const lo = s[Math.floor(s.length * 0.05)]; const hi = s[Math.ceil(s.length * 0.95) - 1];
  return { avg: v.reduce((a, b) => a + b, 0) / v.length, lo, hi, swing: hi - lo };
}

// Heat on the hair over the recording: one line per dryer, each named at its end.
function Chart({ series, celsius, width = 504, height = 220, fill }) {
  const all = series.flatMap((s) => s.pts.map((p) => p.v));
  const pad = { l: 44, r: 96, t: 12, b: 26 };
  let lo = all.length ? Math.min(...all) : 0; let hi = all.length ? Math.max(...all) : 1;
  const room = Math.max((hi - lo) * 0.15, celsius ? 3 : 8); lo -= room; hi += room;
  const x = (t) => pad.l + (Math.min(t, SECONDS) / SECONDS) * (width - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  const unit = (v) => (celsius ? `${Math.round(v)}°` : `${Math.round((v / 255) * 100)}`);
  const ticks = [0, 0.5, 1].map((f) => lo + room + f * (hi - lo - 2 * room));
  // keep the two end labels from sitting on top of each other
  const ends = series.filter((s) => s.pts.length).map((s) => ({ s, at: y(s.pts[s.pts.length - 1].v) })).sort((a, b) => a.at - b.at);
  if (ends.length === 2 && ends[1].at - ends[0].at < 18) { const mid = (ends[0].at + ends[1].at) / 2; ends[0].at = mid - 9; ends[1].at = mid + 9; }
  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: fill ? '100%' : undefined, display: 'block' }} role="img" aria-label="Heat on the hair over 15 seconds">
      {all.length > 0 && ticks.map((v, i) => (
        <g key={i}>
          <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke="#34342F" strokeWidth="1" />
          <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fill={C.dune} style={{ ...SANS, fontSize: 12 }}>{unit(v)}</text>
        </g>
      ))}
      {[0, 5, 10, 15].map((t) => <text key={t} x={x(t)} y={height - 6} textAnchor="middle" fill={C.dune} style={{ ...SANS, fontSize: 12 }}>{`${t} s`}</text>)}
      {series.map((s) => s.pts.length > 1 && <polyline key={s.name} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={s.pts.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} />)}
      {ends.map(({ s, at }) => {
        const p = s.pts[s.pts.length - 1];
        return (
          <g key={s.name}>
            <circle cx={x(p.t)} cy={y(p.v)} r="4.5" fill={s.color} stroke={C.ch} strokeWidth="2" />
            <text x={x(p.t) + 10} y={at + 4} fill={C.wh} style={{ ...SANS, fontSize: 13 }}>{s.name}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function HeatTest({ go, products, openProduct, setBusyFlow, api }) {
  const native = typeof window !== 'undefined' && typeof window.EDTApp?.scopeStatus === 'function' ? window.EDTApp : null;
  const [step, setStep] = useState('intro'); // intro | live | result
  const V = usePortrait(); // upright tablet: blocks stack
  const [who, setWho] = useState('reg');     // which dryer is being recorded
  const [usb, setUsb] = useState(() => { try { return native ? JSON.parse(native.scopeStatus()) : null; } catch { return null; } });
  const [now, setNow] = useState(null);      // { hot, celsius }
  const [run, setRun] = useState(null);      // { startAt, endsAt }
  const [left, setLeft] = useState(0);
  const [lines, setLines] = useState({ reg: [], suki: [] });
  // Which way up the camera sits on this tablet. Staff turn the picture once; the tablet remembers.
  const viewKey = `edt-heat-view:${V ? 'upright' : 'sideways'}`;
  const [view, setView] = useState(() => { try { return JSON.parse(localStorage.getItem(viewKey)) || { rot: V ? 180 : 0, flip: false }; } catch { return { rot: V ? 180 : 0, flip: false }; } });
  const viewRef = useRef(view); viewRef.current = view;
  const turn = (v) => { setView(v); try { localStorage.setItem(viewKey, JSON.stringify(v)); } catch { /* not saved */ } };
  const canvas = useRef(null); const small = useRef(null);
  // The point someone tapped on the picture. Without one, the hottest point is read.
  const [pin, setPin] = useState(null); const pinRef = useRef(null); pinRef.current = pin;
  const lastValues = useRef(null);
  const [how, setHow] = useState({ reg: null, suki: null }); // what each recording read: 'pin' or 'hot'
  const [missed, setMissed] = useState(false);
  const linesRef = useRef(lines); linesRef.current = lines;
  const frames = useRef(0); const recent = useRef([]); const unitC = useRef(false);
  const camOk = Boolean(native && usb?.state === 'open' && usb?.raw);

  useEffect(() => {
    if (!native) return undefined;
    window.__edtScope = (s) => setUsb(s);
    native.scopeConnect?.();
    return () => { window.__edtScope = null; };
  }, [native]);

  // Refused: nearly always the app's Camera permission is missing. Ask for it once, then try the USB camera again.
  const [noCam, setNoCam] = useState(false); // Camera permission is off and Android won't ask again
  const asked = useRef(false);
  const retryUsb = useCallback(async () => {
    const ok = await askCameraPermission();
    setNoCam(!ok);
    if (ok) native?.scopeConnect?.();
  }, [native]);
  useEffect(() => {
    if (!native || usb?.state !== 'denied' || asked.current) return;
    asked.current = true;
    retryUsb();
  }, [native, usb?.state, retryUsb]);

  useEffect(() => { setBusyFlow?.(step === 'live'); return () => setBusyFlow?.(false); }, [step, setBusyFlow]);

  // Live frames from the camera.
  useEffect(() => {
    if (step !== 'live' || !native) return undefined;
    if (!small.current) { small.current = document.createElement('canvas'); small.current.width = W; small.current.height = H; }
    window.__edtScopeRaw = (b64, w) => {
      const d = decodeThermal(b64ToBytes(b64), w);
      frames.current += 1;
      if (!d.celsius && !d.raw16 && frames.current === 40 && !sampled.has(b64.length)) { sampled.add(b64.length); api?.('debugBlob', { b64, name: `thermal-${w}-${d.debug.rows || 0}` }).catch(() => {}); }
      if (frames.current === 1 || frames.current % 40 === 0) { window.__edtHeatDebug = { ...d.debug, celsius: d.celsius, frames: frames.current }; if (frames.current === 1) window.__edtBeat?.(); }
      if (!d.values) return;
      lastValues.current = d.values;
      const r = paintThermal(small.current.getContext('2d'), d.values, d.celsius);
      const c = canvas.current;
      if (c) {
        const { rot, flip } = viewRef.current; const side = rot % 180 !== 0;
        const cw = side ? 480 : 640; const ch = side ? 640 : 480;
        if (c.width !== cw) { c.width = cw; c.height = ch; }
        const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.save(); ctx.translate(cw / 2, ch / 2); if (flip) ctx.scale(-1, 1); ctx.rotate((rot * Math.PI) / 180);
        ctx.drawImage(small.current, -320, -240, 640, 480); ctx.restore();
      }
      // steady the reading: the middle of the last three frames
      recent.current = [...recent.current.slice(-2), r.hot.v];
      const mid = [...recent.current].sort((a, b) => a - b)[Math.floor(recent.current.length / 2)];
      unitC.current = d.celsius;
      setNow({ hot: { ...r.hot, v: mid }, pin: pinRef.current ? readAt(d.values, pinRef.current) : null, lo: r.lo, hi: r.hi, celsius: d.celsius });
    };
    // Newer app: only the useful part of each frame, about 12 a second.
    native.scopeRate?.(80, 292 * 512);
    native.scopeStream(true);
    return () => { native.scopeStream(false); window.__edtScopeRaw = null; };
  }, [step, native]);

  // While recording: add each reading to this dryer's line.
  useEffect(() => {
    if (!run || !now) return;
    const t = (Date.now() - run.startAt) / 1000;
    if (t <= SECONDS) setLines((l) => ({ ...l, [who]: [...l[who], { t, v: how[who] === 'pin' && now.pin != null ? now.pin : now.hot.v }] }));
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!run) return undefined;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((run.endsAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(t); setRun(null);
        // On to the next step by itself; stays here only if the camera sent nothing.
        if (linesRef.current[who].length < 4) setMissed(true);
        else if (who === 'reg') setWho('suki');
        else setStep('result');
      }
    }, 200);
    return () => clearInterval(t);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const record = () => { setMissed(false); setHow((h) => ({ ...h, [who]: pin ? 'pin' : 'hot' })); setLines((l) => ({ ...l, [who]: [] })); setLeft(SECONDS); setRun({ startAt: Date.now(), endsAt: Date.now() + SECONDS * 1000 }); };
  const tap = (e) => {
    if (run || !now) return;
    const b = e.currentTarget.getBoundingClientRect(); const u = (e.clientX - b.left) / b.width; const v = (e.clientY - b.top) / b.height;
    const at = fromTap(u, v, view); setPin(at);
    if (lastValues.current) setNow((n) => ({ ...n, pin: readAt(lastValues.current, at) }));
  };
  const restart = () => { setMissed(false); setPin(null); setHow({ reg: null, suki: null }); setLines({ reg: [], suki: [] }); setWho('reg'); setRun(null); setStep('live'); };
  const suki = products.find((p) => /^suki/i.test(p.title));
  const celsius = now ? now.celsius : unitC.current;
  const show = (v) => (v == null || v < -1e8 ? '—' : celsius ? `${Math.round(v)}°C` : `${Math.round((v / 255) * 100)}`);
  const status = !native ? 'Open this on the store tablet app' : camOk ? 'Thermal camera connected' : usb?.state === 'open' ? 'That’s the hair scope — plug in the thermal camera' : usb?.state === 'asking' ? 'Tap Allow on the screen' : usb?.state === 'denied' ? (noCam ? 'Camera permission is off for this app' : 'Thermal camera found, but access was refused') : usb?.state === 'error' ? 'Camera found, but it didn’t start — unplug and plug it in again' : usb?.state === 'noframes' ? 'Camera found, but no picture — unplug and plug it in again' : 'Plug the thermal camera into the tablet';
  const series = ['reg', 'suki'].map((k) => ({ ...WHO[k], pts: lines[k] }));
  const fix = native && usb?.state === 'denied' ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start', border: '1px solid #3A3A36', padding: 18, maxWidth: 520, textAlign: 'left' }}>
      <Text size={16} color={C.wh} lh={1.4}>{noCam ? 'The thermal camera is plugged in, but the Camera permission is off for EDT Offline. In the tablet’s Settings: Apps → EDT Offline → Permissions → Camera → Allow. Then come back and tap Try again.' : 'The thermal camera is plugged in, but the tablet refused access. Tap Try again, then Allow on each question.'}</Text>
      <Btn kind="lime" h={48} onClick={retryUsb}>Try again</Btn>
    </div>
  ) : null;

  if (step === 'intro') {
    const steps = [['01', 'Regular dryer first', 'Blow it on a hair strand in front of the camera for 15 seconds'], ['02', 'Then SUKI', 'A fresh strand, the same distance away, for 15 seconds'], ['03', 'Compare the two lines', 'One chart shows how the heat on the hair behaved with each dryer']];
    return (
      <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
        <TopBar dark showTv={false} left={<Back dark label="Home" onClick={() => go('home')} />} right={<Data color={camOk ? C.lime : C.dune} size={11}>{status}</Data>} />
        <div className="edt-in" style={{ position: 'absolute', left: V ? 48 : 64, right: V ? 48 : 64, top: 104, bottom: 40, display: 'flex', flexDirection: V ? 'column' : 'row', gap: V ? 32 : 56 }}>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 20, justifyContent: V ? 'center' : undefined }}>
            <Eyebrow color={C.lime}>SUKI · heat test</Eyebrow>
            <Display size={56} color={C.wh}>Heat you can see.</Display>
            <Text size={18} color={C.dune} lh={1.45} style={{ maxWidth: 520 }}>Too much heat is what damages hair. A thermal camera records the heat on the hair from a regular dryer, then from SUKI, so you can see the difference.</Text>
            {fix}
            {!V && <div style={{ marginTop: 'auto' }}><Btn kind="lime" h={64} style={{ width: 360 }} onClick={restart}>Start</Btn></div>}
          </div>
          <div style={{ width: V ? '100%' : 520, borderBottom: `1px solid ${C.lineD}`, alignSelf: 'center' }}>
            {steps.map(([n, t, s]) => (
              <div key={n} style={{ display: 'flex', gap: 18, padding: '18px 0', borderTop: `1px solid ${C.lineD}`, alignItems: 'baseline' }}>
                <Data color={C.lime} size={13}>{n}</Data>
                <div><Text size={21} color={C.wh} lh={1.2}>{t}</Text><Text size={14} color={C.dune} lh={1.4}>{s}</Text></div>
              </div>
            ))}
          </div>
          {V && <Btn kind="lime" h={72} style={{ width: '100%', flex: 'none' }} onClick={restart}>Start</Btn>}
        </div>
      </div>
    );
  }

  if (step === 'result') {
    const a = summary(lines.reg); const b = summary(lines.suki);
    const n = (v) => (celsius ? `${Math.round(v)}°C` : `${Math.round((v / 255) * 100)}`);
    const big = celsius ? 5 : 15; // a change in heat worth calling out
    const varies = a && b && b.swing >= big && b.swing >= a.swing * 1.5;
    const cooler = a && b && a.avg - b.avg >= (celsius ? 3 : 10);
    const headline = !a || !b ? 'Not enough was recorded.'
      : varies ? 'SUKI kept changing its heat. The regular dryer held one.'
        : cooler ? (celsius ? `SUKI ran ${Math.round(a.avg - b.avg)}°C cooler on the hair.` : 'SUKI ran cooler on the hair.')
          : 'Both dryers read about the same.';
    const note = !a || !b ? 'Run the test again and keep the dryer on the hair for the full 15 seconds.'
      : varies || cooler ? `${how.reg === 'pin' && how.suki === 'pin' ? 'The point tapped on the picture' : 'Hottest point on the hair'}, read by the thermal camera${celsius ? '' : ' as a heat level from 0 to 100'}.`
        : 'Check that each dryer was on its hottest setting and the same distance from the hair, then run it again.';
    const mixed = how.reg !== how.suki ? ' One dryer was read at a tapped point and the other at its hottest point, so run it again for a fair comparison.' : '';
    return (
      <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
        <TopBar dark showTv={false} left={<Back dark label="Home" onClick={() => go('home')} />} />
        <div className="edt-in" style={{ position: 'absolute', left: 48, right: 48, top: 96, bottom: 36, display: 'flex', flexDirection: V ? 'column' : 'row', gap: V ? 24 : 44 }}>
          <div style={{ width: V ? '100%' : 'min(640px, 52vw)', flex: 'none', alignSelf: 'center' }}>
            <Data color={C.dune} size={11}>{`Heat on the hair${celsius ? ' · °C' : ' · level 0–100'}`}</Data>
            <div style={{ marginTop: 10 }}><Chart series={series} celsius={celsius} width={640} height={380} /></div>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 20, justifyContent: 'center' }}>
            <Eyebrow color={C.lime}>15 seconds each</Eyebrow>
            <Display size={42} color={C.wh}>{headline}</Display>
            {a && b && [['reg', a], ['suki', b]].map(([k, s]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 14, borderTop: `1px solid ${C.lineD}`, paddingTop: 14 }}>
                <span style={{ width: 12, height: 12, borderRadius: '50%', background: WHO[k].color, flex: 'none' }} />
                <Text size={18} color={C.wh} style={{ flex: 1 }}>{WHO[k].name}</Text>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ ...SANS, fontSize: 34, fontWeight: 300, color: C.wh, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{Math.round(s.hi) === Math.round(s.lo) ? n(s.hi) : `${celsius ? Math.round(s.lo) : Math.round((s.lo / 255) * 100)}–${n(s.hi)}`}</div>
                  <Data color={C.dune} size={11}>{`average ${n(s.avg)}`}</Data>
                </div>
              </div>
            ))}
            <Text size={14} color={C.dune} lh={1.45}>{note + mixed}</Text>
            <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
              <Btn kind="ondark" h={56} icon={<RotateCcw size={18} />} onClick={restart}>Run again</Btn>
              {suki && <Btn kind="lime" h={56} style={{ flex: 1 }} onClick={() => openProduct(suki)}>See SUKI</Btn>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // live: one dryer at a time. The button always stays on screen: the picture and
  // the chart share whatever height is left.
  const me = WHO[who]; const read = pin && now?.pin != null ? now.pin : now?.hot.v;
  const regAvg = summary(lines.reg);
  const tabs = [['reg', 'Regular dryer'], ['suki', 'SUKI'], ['result', 'Result']];
  const open = (k) => { if (run) return; setMissed(false); if (k === 'result') setStep('result'); else setWho(k); };
  const can = (k) => k === 'reg' || (k === 'suki' ? lines.reg.length > 3 : lines.reg.length > 3 && lines.suki.length > 3);
  const recorded = lines[who].length > 3 && !run;
  const say = missed ? 'The camera sent no readings. Check its cable, then record again.'
    : run ? 'Keep the dryer on the hair, at the same distance.'
      : who === 'suki' && !recorded ? `Regular dryer done${regAvg ? `: ${show(regAvg.avg)} on average` : ''}. Now take a fresh strand, blow SUKI on it, then press Record.`
        : recorded ? 'Already recorded. Record again to replace it, or pick a step above.'
          : 'Blow the regular dryer on a hair strand in front of the camera, then press Record.';
  const picture = (
    <div onClick={tap} style={{ position: 'relative', background: '#000', cursor: 'crosshair', touchAction: 'manipulation', maxWidth: '100%', margin: '0 auto',
      ...(view.rot % 180 ? { aspectRatio: `${H}/${W}`, height: V ? '44vh' : 'min(100%, 660px)' } : V ? { aspectRatio: `${W}/${H}`, width: 'min(100%, 60vh)' } : { aspectRatio: `${W}/${H}`, width: '100%' }) }}>
      <canvas ref={canvas} width={640} height={480} style={{ width: '100%', height: '100%', display: 'block' }} />
      {now && <Mark at={now.hot} view={view} color={C.wh} label={`Hottest ${show(now.hot.v)}`} />}
      {now && pin && <Mark at={pin} view={view} color={C.lime} label={show(now.pin)} strong />}
      {now && celsius && <Data color={C.wh} size={11} style={{ position: 'absolute', left: 14, bottom: 14, pointerEvents: 'none' }}>{`${Math.round(now.lo)}° – ${Math.round(now.hi)}°`}</Data>}
      {run && <div style={{ position: 'absolute', right: 14, bottom: 12, background: me.color, color: C.ch, padding: '4px 14px', ...SANS, fontSize: 40, lineHeight: 1.1, pointerEvents: 'none' }}>{`${left} s`}</div>}
      {now && !run && (
        <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
          {[['Turn picture', RotateCw, () => turn({ ...view, rot: (view.rot + 90) % 360 })], ['Mirror picture', FlipHorizontal2, () => turn({ ...view, flip: !view.flip })]].map(([l, I, on]) => (
            <button key={l} type="button" aria-label={l} title={l} onClick={on} style={{ width: 44, height: 44, border: 0, background: 'rgba(19,19,19,.6)', color: C.wh, display: 'grid', placeItems: 'center', cursor: 'pointer' }}><I size={20} /></button>
          ))}
        </div>
      )}
      {!now && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 40, textAlign: 'center' }}>{fix || <Text size={18} color={C.dune}>{camOk ? 'Starting the camera…' : status}</Text>}</div>}
    </div>
  );
  const steps3 = (
    <div style={{ display: 'flex', gap: 8, flex: 'none' }}>
      {tabs.map(([k, l], i) => {
        const on = k === who; const ok = can(k); const c = WHO[k]?.color || C.wh; const had = k !== 'result' && lines[k].length > 3 && !(run && on);
        return (
          <button key={k} type="button" disabled={!ok || Boolean(run)} onClick={() => open(k)} aria-current={on ? 'step' : undefined} title={l}
            style={{ ...SANS, flex: 1, minWidth: 0, height: 52, padding: '0 4px', background: 'transparent', border: 0, borderTop: `3px solid ${on ? c : had ? C.dune : '#34342F'}`, color: on ? C.wh : C.dune, opacity: ok ? 1 : 0.6, display: 'flex', alignItems: 'center', gap: 8, fontSize: V || window.innerWidth >= 1200 ? 17 : 14, overflow: 'hidden', textAlign: 'left', whiteSpace: 'nowrap', cursor: ok ? 'pointer' : 'default' }}>
            {had ? <Check size={18} color={c} /> : <span style={{ color: on ? c : C.dune }}>{i + 1}</span>}{l}
          </button>
        );
      })}
    </div>
  );
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <TopBar dark showTv={false} left={<Back dark label="Back" onClick={() => { setRun(null); if (who === 'suki' && !run) { setWho('reg'); } else setStep('intro'); }} />} right={<Data color={camOk ? C.lime : C.dune} size={11}>{status}</Data>} />
      <div style={{ position: 'absolute', left: V ? 'min(48px, 5vw)' : 48, right: V ? 'min(48px, 5vw)' : 48, top: 80, bottom: 28, display: 'flex', flexDirection: V ? 'column' : 'row', gap: V ? 16 : 40 }}>
        {V && steps3}
        <div style={V ? { flex: 'none' } : { width: 'min(640px, 52vw)', flex: 'none', display: 'flex', alignItems: 'center' }}>{picture}</div>
        <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {!V && steps3}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flex: 'none', minHeight: 64 }}>
            <div style={{ ...SANS, fontSize: 'clamp(48px, 7vh, 84px)', fontWeight: 300, color: C.wh, letterSpacing: '-0.04em', lineHeight: 1, whiteSpace: 'nowrap' }}>{show(read)}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Text size={16} color={C.wh} lh={1.3}>{pin ? 'At the point you tapped' : celsius ? 'Hottest point' : 'Heat level, 0–100'}</Text>
              {!pin && !run && <Text size={14} color={C.dune} lh={1.3}>Tap the picture to read any spot</Text>}
            </div>
            {pin && !run && <Btn kind="ondark" h={44} icon={<X size={16} />} onClick={() => setPin(null)}>Clear point</Btn>}
          </div>
          <div style={{ background: '#1E1E1C', padding: '12px 10px 6px', flex: '1 1 0', minHeight: 0, maxHeight: V ? 340 : 300, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
            {series.some((x) => x.pts.length) ? <Chart series={series} celsius={celsius} fill /> : <Text size={15} color={C.dune}>The heat line draws here while recording</Text>}
          </div>
          <div style={{ marginTop: 'auto', flex: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Text size={17} color={missed ? C.or : C.wh} lh={1.4}>{say}</Text>
            <button type="button" className="edt-press" disabled={!now || Boolean(run)} onClick={record} style={{ position: 'relative', overflow: 'hidden', height: 72, width: '100%', border: 0, background: run ? '#2E2E2B' : C.lime, color: run ? C.wh : C.ch, opacity: now ? 1 : 0.45, cursor: run ? 'default' : 'pointer', ...SANS, fontSize: 20 }}>
              {run && <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${100 - (left / SECONDS) * 100}%`, background: me.color, opacity: 0.35, transition: 'width .2s linear' }} />}
              <span style={{ position: 'relative' }}>{run ? `Recording ${me.name} · ${left} s left` : `${recorded ? 'Record again' : 'Record'} · ${me.name} · ${SECONDS} s`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
