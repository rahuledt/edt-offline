// Dashboard building blocks (EDT design kit, desktop + phone).
import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { C, MONO, SANS, Eyebrow, Data, Display, Text, Btn, Dot } from '../ui/kit.jsx';

export function PageHead({ eyebrow, title, actions, sub }) {
  return (
    <div className="dash-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, paddingBottom: 20, borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <Display size={44} as="h1" style={{ fontSize: 'clamp(32px, 4vw, 44px)' }}>{title}</Display>
        {sub && <Text size={14} color={C.clay}>{sub}</Text>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}

export const Field = ({ label, children, hint, style }) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, ...style }}>
    <Data size={10}>{label}</Data>
    {children}
    {hint && <Text size={12} color={C.clay} lh={1.4}>{hint}</Text>}
  </label>
);

const inputStyle = { ...SANS, height: 44, border: `1px solid ${C.line}`, padding: '0 12px', fontSize: 15, letterSpacing: '-0.04em', color: C.ch, background: C.wh, outline: 'none', borderRadius: 0, width: '100%', boxSizing: 'border-box' };
export const Input = (props) => <input {...props} style={{ ...inputStyle, ...props.style }} />;
export const TextArea = (props) => <textarea {...props} style={{ ...inputStyle, height: 'auto', minHeight: 90, padding: 12, lineHeight: 1.45, ...props.style }} />;
export const Select = ({ children, ...props }) => <select {...props} style={{ ...inputStyle, appearance: 'auto', ...props.style }}>{children}</select>;

export function Row({ children, style, onClick }) {
  return <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', borderBottom: `1px solid ${C.line}`, cursor: onClick ? 'pointer' : 'default', ...style }}>{children}</div>;
}

export function Empty({ title, children, action }) {
  return (
    <div style={{ padding: '48px 24px', background: C.star, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
      <Text size={20} lh={1.2}>{title}</Text>
      {children && <Text size={14} color={C.clay} lh={1.5} style={{ maxWidth: 560 }}>{children}</Text>}
      {action}
    </div>
  );
}

export function Stat({ k, v, sub }) {
  return (
    <div style={{ flex: '1 1 180px', padding: 20, background: C.star, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      <Data size={10}>{k}</Data>
      <span style={{ ...SANS, fontWeight: 300, fontSize: 44, letterSpacing: '-0.04em', lineHeight: 0.97 }}>{v}</span>
      {sub && <Text size={13} color={C.clay} lh={1.3}>{sub}</Text>}
    </div>
  );
}

export const isOnline = (ts) => ts && Date.now() - Date.parse(ts) < 3 * 60000;
export function ago(ts) {
  if (!ts) return 'never';
  const s = Math.round((Date.now() - Date.parse(ts)) / 1000);
  if (s < 60) return `${s}s ago`; if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`; return `${Math.round(s / 86400)} d ago`;
}
// Off hours: the tablet switched its own screen off until this time.
export const isAsleep = (status) => Number(status?.sleeping) > Date.now() - 3 * 60000;
export function Status({ ts, status }) {
  if (isAsleep(status)) return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Dot color="#4F7FE0" size={8} /><Data color={C.clay} size={11}>{`Screen off · turns on ${new Date(Number(status.sleeping)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`}</Data></span>;
  const away = Boolean(status?.away);
  const on = isOnline(ts) && !away;
  const label = on ? 'Online' : away ? `App closed or screen off · ${ago(ts)}` : `Offline · ${ago(ts)}`;
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Dot color={on ? C.ok : away ? C.or : '#C9C2BA'} size={8} /><Data color={on ? C.ch : C.clay} size={11}>{label}</Data></span>;
}

// Right-hand sheet (full screen on phones).
export function Sheet({ title, eyebrow, onClose, children, footer, width = 760 }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 80 }}>
      <div onClick={onClose} className="edt-fade" style={{ position: 'absolute', inset: 0, background: 'rgba(19,19,19,.45)' }} />
      <div className="edt-in dash-sheet" style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `min(${width}px, 100vw)`, background: C.wh, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, padding: '28px 32px 18px', borderBottom: `1px solid ${C.line}` }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>{eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}<Display size={34}>{title}</Display></div>
          <button type="button" aria-label="Close" onClick={onClose} style={{ background: 'transparent', border: 0, cursor: 'pointer', padding: 6 }}><X size={22} /></button>
        </div>
        <div className="edt-scroll" style={{ flex: 1, padding: '22px 32px' }}>{children}</div>
        {footer && <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 32px', borderTop: `1px solid ${C.line}`, flexWrap: 'wrap' }}>{footer}</div>}
      </div>
    </div>
  );
}

export function Notice({ children, tone = 'info' }) {
  return <div style={{ padding: '12px 16px', background: tone === 'error' ? '#FFF1EA' : C.star, borderLeft: `3px solid ${tone === 'error' ? C.or : C.ch}` }}><Text size={14} lh={1.45}>{children}</Text></div>;
}

export function Segmented({ value, options, onChange }) {
  return (
    <div style={{ display: 'inline-flex', alignSelf: 'flex-start', border: `1px solid ${C.ch}`, maxWidth: '100%', overflowX: 'auto' }}>
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} style={{ ...MONO, flex: 'none', whiteSpace: 'nowrap', padding: '10px 16px', fontSize: 12, fontWeight: 500, textTransform: 'uppercase', border: 0, cursor: 'pointer', background: value === v ? C.ch : C.wh, color: value === v ? C.wh : C.ch }}>{l}</button>
      ))}
    </div>
  );
}

export { Btn };
