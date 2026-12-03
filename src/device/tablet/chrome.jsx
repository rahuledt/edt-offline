// Tablet chrome: top bar, TV chip, back link.
import React from 'react';
import { ArrowLeft, Monitor, MonitorOff } from 'lucide-react';
import { C, Wordmark, Data, Dot } from '../../ui/kit.jsx';

// ---------- shared chrome ----------
export function TopBar({ dark, left, right, tv, showTv = true }) {
  const fg = dark ? C.wh : C.ch;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 76, padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', zIndex: 4, pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto' }}>{left ?? <Wordmark height={18} color={fg} />}</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', pointerEvents: 'auto' }}>
        {right}
        {showTv && <TvChip tv={tv} dark={dark} />}
      </div>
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

