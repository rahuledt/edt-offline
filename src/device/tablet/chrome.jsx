// Tablet chrome: top bar, TV chip, back link.
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Monitor, MonitorOff, BatteryCharging, BatteryFull, BatteryMedium, BatteryLow, BatteryWarning } from 'lucide-react';
import { C, Wordmark, Data, Dot } from '../../ui/kit.jsx';

// The tablet held upright (vertical mount): screens switch to their vertical layout.
export function usePortrait() {
  const get = () => (typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false);
  const [p, setP] = useState(get);
  useEffect(() => { // The on-screen keyboard shortens the page; that isn't the tablet turning.
    const on = () => { if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return; setP(get()); }; window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  return p;
}

// ---------- shared chrome ----------
export function TopBar({ dark, left, right, tv, showTv = true }) {
  const fg = dark ? C.wh : C.ch;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 76, padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', zIndex: 4, pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto' }}>{left ?? <Wordmark height={18} color={fg} />}</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', pointerEvents: 'auto' }}>
        {right}
        <ClockChip dark={dark} />
        {showTv && <TvChip tv={tv} dark={dark} />}
      </div>
    </div>
  );
}

// Battery: from the EDT app (Android), else the browser's battery API.
function useBattery() {
  const [b, setB] = useState(null);
  useEffect(() => {
    let off = false; let bm = null; let t;
    const read = async () => {
      try {
        const a = window.EDTApp?.battery ? JSON.parse(window.EDTApp.battery()) : null;
        if (a && typeof a.level === 'number') { if (!off) setB(a); return; }
        if (!bm && navigator.getBattery) bm = await navigator.getBattery();
        if (bm && !off) setB({ level: Math.round(bm.level * 100), charging: bm.charging });
      } catch { /* no battery info */ }
    };
    read(); t = setInterval(read, 60000);
    return () => { off = true; clearInterval(t); };
  }, []);
  return b;
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  return now;
}

// Day, time and battery, next to the TV chip.
export function ClockChip({ dark }) {
  const fg = dark ? C.wh : C.ch;
  const now = useNow();
  const bat = useBattery();
  const day = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const time = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).replace(/\s?(am|pm)$/i, (m) => m.toUpperCase());
  const lvl = bat?.level;
  const Icon = bat?.charging ? BatteryCharging : lvl == null ? null : lvl > 70 ? BatteryFull : lvl > 35 ? BatteryMedium : lvl > 15 ? BatteryLow : BatteryWarning;
  const low = lvl != null && lvl <= 15 && !bat?.charging;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 36, padding: '0 12px', border: `1px solid ${dark ? '#3A3A36' : C.line}`, background: dark ? 'rgba(19,19,19,.4)' : C.wh }}>
      <Data color={fg} size={11}>{day}</Data>
      <Data color={fg} size={11}>{time}</Data>
      {Icon && <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Icon size={17} color={low ? C.or : fg} /><Data color={low ? C.or : fg} size={11}>{`${lvl}%`}</Data></span>}
    </div>
  );
}

export function TvChip({ tv, dark }) {
  const fg = dark ? C.wh : C.ch;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36, padding: '0 12px', border: `1px solid ${dark ? '#3A3A36' : C.line}`, background: dark ? 'rgba(19,19,19,.4)' : C.wh }}>
      {tv ? <Monitor size={16} color={fg} /> : <MonitorOff size={16} color={fg} />}
      <Dot color={tv ? C.ok : C.dune} size={7} />
      <Data color={fg} size={11}>{tv ? tv.name : 'No TV linked'}</Data>
    </div>
  );
}

export function Back({ label, onClick, dark }) {
  const fg = dark ? C.wh : C.ch;
  return (
    <button type="button" onClick={onClick} className="edt-press" style={{ display: 'flex', alignItems: 'center', gap: 10, height: 44, padding: '0 10px 0 0', background: 'transparent', border: 0, color: fg, cursor: 'pointer' }}>
      <ArrowLeft size={20} color={fg} /><Data color={fg} size={12}>{label}</Data>
    </button>
  );
}

