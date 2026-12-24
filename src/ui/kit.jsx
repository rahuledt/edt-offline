// EDT Store App — design kit (EDT Brand System v2).
// Charcoal / White carry two-thirds of every layout; Clay, Dune and Starlight
// support; one highlight per layout: Brand Orange (kitchen) or Beauty Lime (SUKI).
import React, { useEffect, useRef, useState } from 'react';

export const C = {
  ch: '#131313', wh: '#FFFFFF', clay: '#625952', dune: '#C6BAAC', star: '#F4EFE9',
  or: '#FF671F', lime: '#DBE828', line: '#E2DDD7', lineD: '#2E2E2B', muteD: '#8F877F', panelD: '#1E1E1C', ok: '#3CCF6E',
};
export const accentOf = (cat) => (cat === 'beauty' ? C.lime : C.or);

export const SANS = { fontFamily: "'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif" };
export const MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, monospace" };

// ---------- logos ----------
const P = {
  E: 'M100.009 28.5586V0H0V100H100.009V71.4414H36.1716V64.2793H85.6838V35.7207H36.1716V28.5586H100.009Z',
  D: 'M188.827 0H122.214V100H188.827C207.271 100 222.134 85.0492 222.134 66.6965V33.393C222.223 14.9508 207.271 0 188.827 0ZM186.051 58.2811C186.051 62.8469 182.291 66.607 177.725 66.607H158.475V33.3035H177.725C182.291 33.3035 186.051 37.0636 186.051 41.6294V58.2811Z',
  T: 'M336.02 0H236.011V33.3035H267.885V100H304.146V33.3035H336.02V0Z',
  R1: 'M354.553 2.23814C356.881 2.23814 358.761 4.11817 358.761 6.44584V10.1164C358.761 12.444 356.881 14.3241 354.553 14.3241H350.882C348.554 14.3241 346.674 12.444 346.674 10.1164V6.44584C346.674 4.11817 348.554 2.23814 350.882 2.23814H354.553ZM354.553 0H350.882C347.301 0 344.436 2.95434 344.436 6.44584V10.1164C344.436 13.6974 347.39 16.5622 350.882 16.5622H354.553C358.134 16.5622 360.999 13.6079 360.999 10.1164V6.44584C360.999 2.86482 358.045 0 354.553 0Z',
  R2: 'M354.733 12.1754H356.971L355.807 9.5792C356.344 9.2211 356.702 8.59442 356.702 7.87821V6.53533C356.702 5.3715 355.807 4.47624 354.643 4.38672H348.555V8.95252V9.84777V12.1754H350.793V9.84777H353.569L354.643 12.1754H354.733ZM350.883 6.44581H353.927C353.927 6.44581 354.464 6.71438 354.464 7.07248V7.43059C354.464 7.43059 354.195 8.05726 353.927 8.05726H350.883V6.35628V6.44581Z',
};

export function Wordmark({ height = 20, color = C.ch, style }) {
  return (
    <svg viewBox="0 0 361 100" style={{ height, width: 'auto', display: 'block', ...style }} role="img" aria-label="EDT">
      <g fill={color}>{Object.values(P).map((d) => <path key={d.slice(0, 12)} d={d} />)}</g>
    </svg>
  );
}

// Vertical tag — always flush to an edge.
export function VTag({ height = 200, style }) {
  return (
    <svg viewBox="0 0 755.82 1000" style={{ height, width: 'auto', display: 'block', ...style }} role="img" aria-label="EDT">
      <rect width="755.82" height="1000" fill={C.ch} />
      <g fill="#fff">
        <polygon points="628.39 656.23 412.06 656.23 412.06 728.34 481.08 728.34 481.08 872.56 559.37 872.56 559.37 728.34 628.39 728.34 628.39 656.23" />
        <polygon points="628.39 189.25 628.39 127.44 412.06 127.44 412.06 343.77 628.39 343.77 628.39 281.96 490.35 281.96 490.35 266.51 597.48 266.51 597.48 204.7 490.35 204.7 490.35 189.25 628.39 189.25" />
        <path d="M556.27,391.84h-144.21v216.32h144.21c39.83,0,72.11-32.27,72.11-72.1v-72.11c0-39.83-32.29-72.11-72.11-72.11ZM550.09,518.03c0,9.96-8.08,18.02-18.02,18.02h-41.73v-72.1h41.73c9.94,0,18.02,8.06,18.02,18.01v36.07Z" />
      </g>
    </svg>
  );
}
export { EdtBadge as Badge } from '../lib/EdtBadge.jsx';

// ---------- type ----------
export const Eyebrow = ({ children, color = C.clay, size = 13, style }) => (
  <div style={{ ...MONO, fontWeight: 600, fontSize: size, lineHeight: 1.38, textTransform: 'uppercase', color, ...style }}>{children}</div>
);
export const Data = ({ children, color = C.clay, size = 12, style, className }) => (
  <span className={className} style={{ ...MONO, fontWeight: 400, fontSize: size, letterSpacing: '0.02em', textTransform: 'uppercase', color, ...style }}>{children}</span>
);
export const Display = ({ children, size = 56, color = C.ch, style, as: Tag = 'h1' }) => (
  <Tag style={{ ...SANS, margin: 0, fontWeight: 300, fontSize: size, lineHeight: 0.97, letterSpacing: '-0.04em', color, ...style }}>{children}</Tag>
);
export const Text = ({ children, size = 16, color = C.ch, weight = 400, lh = 1.5, style, as: Tag = 'p' }) => (
  <Tag style={{ ...SANS, margin: 0, fontSize: size, fontWeight: weight, lineHeight: lh, letterSpacing: size <= 14 ? '-0.035em' : '-0.04em', color, ...style }}>{children}</Tag>
);

// Mono highlight bar (one per layout).
export const Bar = ({ children, bg = C.or, fg = C.ch, h = 28, style }) => (
  <span style={{ ...MONO, display: 'inline-flex', alignItems: 'center', height: h, padding: `0 ${Math.round(h * 0.28)}px`, background: bg, color: fg, fontWeight: 600, fontSize: Math.round(h * 0.46), textTransform: 'uppercase', whiteSpace: 'nowrap', ...style }}>{children}</span>
);

// Product tag: square corners, dot = cap height; orange kitchen, lime beauty.
export const Tag = ({ children, cat = 'kitchen', h = 26, style }) => (
  <span style={{ ...MONO, display: 'inline-flex', alignItems: 'center', gap: Math.round(h * 0.28), height: h, padding: `0 ${Math.round(h * 0.34)}px`, background: accentOf(cat), color: C.ch, fontWeight: 500, fontSize: Math.round(h * 0.5), textTransform: 'uppercase', whiteSpace: 'nowrap', ...style }}>
    <span style={{ width: Math.round(h * 0.26), height: Math.round(h * 0.26), borderRadius: '50%', background: C.ch, flex: 'none' }} />{children}
  </span>
);

export const Dot = ({ color = C.ok, size = 8, style }) => <span style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', background: color, flex: 'none', ...style }} />;

// ---------- controls ----------
const BTN = {
  dark: [C.ch, C.wh, C.ch], light: [C.wh, C.ch, C.ch], ghost: ['transparent', C.ch, 'transparent'],
  orange: [C.or, C.ch, C.or], lime: [C.lime, C.ch, C.lime], white: [C.wh, C.ch, C.wh], ondark: ['transparent', C.wh, '#3A3A36'],
};
export function Btn({ children, kind = 'dark', h = 52, icon = null, onClick, disabled, style, type = 'button', title }) {
  const [bg, fg, bd] = BTN[kind] || BTN.dark;
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title}
      className="edt-press"
      style={{ ...MONO, height: h, minHeight: h, padding: children ? `0 ${Math.round(h * 0.42)}px` : 0, width: children ? undefined : h, minWidth: children ? undefined : h,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: bg, color: fg,
        border: `1px solid ${bd}`, fontWeight: 500, fontSize: h >= 52 ? 14 : 13, textTransform: 'uppercase', cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.45 : 1, borderRadius: 0, whiteSpace: 'nowrap', ...style }}>
      {icon}{children}
    </button>
  );
}

export function Chip({ children, on, dark, onClick, style }) {
  const bg = on ? (dark ? C.wh : C.ch) : 'transparent';
  const fg = on ? (dark ? C.ch : C.wh) : (dark ? C.wh : C.ch);
  const bd = on ? bg : (dark ? '#3A3A36' : C.line);
  return (
    <button type="button" onClick={onClick} className="edt-press"
      style={{ ...MONO, height: 36, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 8, background: bg, color: fg, border: `1px solid ${bd}`, fontWeight: 500, fontSize: 12, textTransform: 'uppercase', cursor: 'pointer', borderRadius: 0, whiteSpace: 'nowrap', ...style }}>
      {children}
    </button>
  );
}

export function Toggle({ on, onChange, dark, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange?.(!on)}
      style={{ width: 44, height: 26, background: on ? (dark ? C.lime : C.ch) : (dark ? '#3A3A36' : C.line), position: 'relative', border: 0, cursor: 'pointer', flex: 'none', padding: 0 }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, background: on ? (dark ? C.ch : C.wh) : (dark ? C.dune : C.wh), transition: 'left .15s' }} />
    </button>
  );
}

// ---------- surfaces ----------
// Halftone dot field (fades toward transparent). Use as a background layer.
export function Halftone({ color = C.lime, fade = 'radial', style, size = 9, dot = 2.4 }) {
  const mask = fade === 'right' ? 'linear-gradient(to right, #000 0%, transparent 85%)'
    : fade === 'top' ? 'linear-gradient(to top, #000 0%, transparent 85%)'
      : 'radial-gradient(circle at 35% 50%, #000 0%, transparent 70%)';
  return <div aria-hidden style={{ position: 'absolute', backgroundImage: `radial-gradient(${color} ${dot}px, transparent ${dot + 0.4}px)`, backgroundSize: `${size}px ${size}px`, WebkitMaskImage: mask, maskImage: mask, pointerEvents: 'none', ...style }} />;
}

// Tech layer card: one card, one number; solid fill fading into halftone.
export function TechCard({ tag, cat = 'kitchen', value, unit, label, rows = [], dark, width = 300, fill = 0.6, style }) {
  const bg = dark ? C.ch : C.star; const fg = dark ? C.wh : C.ch; const sub = dark ? C.dune : C.clay;
  const acc = accentOf(cat);
  return (
    <div style={{ width, background: bg, padding: 20, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12, ...style }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>{tag && <Tag cat={cat} h={22}>{tag}</Tag>}<Data color={sub} size={11}>EDT · Tech</Data></div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span style={{ ...SANS, fontWeight: 300, fontSize: 56, lineHeight: 0.97, letterSpacing: '-0.04em', color: fg }}>{value}</span>
        {unit && <span style={{ ...SANS, fontSize: 18, letterSpacing: '-0.04em', color: fg }}>{unit}</span>}
      </div>
      {label && <Text size={14} color={sub} lh={1.4}>{label}</Text>}
      <div style={{ display: 'flex', height: 6 }}>
        <div style={{ width: `${Math.round(fill * 100)}%`, background: acc }} />
        <div style={{ flex: 1, backgroundImage: `radial-gradient(${acc} 1.1px, transparent 1.4px)`, backgroundSize: '5px 5px', WebkitMaskImage: 'linear-gradient(to right,#000,transparent)', maskImage: 'linear-gradient(to right,#000,transparent)' }} />
      </div>
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: `1px solid ${dark ? C.lineD : C.line}` }}><Data color={sub}>{k}</Data><Data color={fg}>{v}</Data></div>
      ))}
    </div>
  );
}

// Image that fades in; falls back to a Starlight block.
export function Img({ src, alt = '', fit = 'cover', pos = 'center', style, className }) {
  const [ok, setOk] = useState(false);
  return (
    <div className={className} style={{ position: 'relative', overflow: 'hidden', background: C.star, ...style }}>
      {src && <img src={src} alt={alt} loading="lazy" draggable={false} onLoad={() => setOk(true)} onError={() => setOk(false)}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit, objectPosition: pos, opacity: ok ? 1 : 0, transition: 'opacity .45s' }} />}
    </div>
  );
}

// Scales a fixed-size design (e.g. 1920×1080 TV) to fill the screen.
export function Stage({ w = 1920, h = 1080, children, bg = C.ch }) {
  const [s, setS] = useState(1);
  useEffect(() => {
    const fit = () => setS(Math.min(window.innerWidth / w, window.innerHeight / h));
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [w, h]);
  return (
    <div style={{ position: 'fixed', inset: 0, background: bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: w, height: h, marginLeft: -w / 2, marginTop: -h / 2, transform: `scale(${s})`, overflow: 'hidden' }}>{children}</div>
    </div>
  );
}

// Long-press helper (staff gestures).
export function useHold(fn, ms = 1500) {
  const t = useRef(null);
  return {
    onPointerDown: () => { clearTimeout(t.current); if (fn) t.current = setTimeout(fn, ms); },
    onPointerUp: () => clearTimeout(t.current),
    onPointerLeave: () => clearTimeout(t.current),
    onContextMenu: (e) => e.preventDefault(),
  };
}

export function KitStyle() {
  return (
    <style>{`
      .edt-press { transition: transform .12s ease, opacity .2s; -webkit-tap-highlight-color: transparent; }
      .edt-press:active { transform: scale(.98); }
      .edt-scroll { overflow: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
      .edt-scroll::-webkit-scrollbar { display: none; }
      @keyframes edt-in { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
      @keyframes edt-fade { from { opacity: 0 } to { opacity: 1 } }
      @keyframes edt-reveal { from { opacity: 0; transform: scale(1.04) } to { opacity: 1; transform: none } }
      @keyframes edt-sweep { from { transform: translateX(-100%) } to { transform: translateX(250%) } }
      @keyframes edt-spin { to { transform: rotate(360deg) } }
      @keyframes edt-pulse { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
      .edt-in { animation: edt-in .45s cubic-bezier(.2,.7,.2,1) both; }
      .edt-fade { animation: edt-fade .5s ease both; }
      input, textarea, select { font-family: 'IBM Plex Sans', sans-serif; }
    `}</style>
  );
}

// Fake-free QR (real QR code drawn from a URL).
export function QR({ url, size = 220, dark = C.ch, light = C.wh, style }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let dead = false;
    if (!url) return undefined;
    import('qrcode').then((q) => q.default.toDataURL(url, { margin: 1, width: size * 2, color: { dark, light } })).then((d) => { if (!dead) setSrc(d); }).catch(() => {});
    return () => { dead = true; };
  }, [url, size, dark, light]);
  return <div style={{ width: size, height: size, background: light, ...style }}>{src && <img src={src} alt="QR code" style={{ width: '100%', height: '100%', imageRendering: 'pixelated' }} />}</div>;
}

// Star rating (partial stars drawn by clipping a filled row over an empty one).
export function Stars({ value = 0, size = 14, color = C.ch, empty = '#D8D2CA' }) {
  const pct = Math.max(0, Math.min(5, Number(value) || 0)) / 5 * 100;
  const row = (c) => <span style={{ color: c, letterSpacing: size * 0.08, fontSize: size, lineHeight: 1, whiteSpace: 'nowrap' }}>★★★★★</span>;
  return (
    <span aria-label={`${Number(value).toFixed(1)} out of 5`} role="img" style={{ position: 'relative', display: 'inline-block', lineHeight: 1 }}>
      {row(empty)}
      <span style={{ position: 'absolute', inset: 0, width: `${pct}%`, overflow: 'hidden' }}>{row(color)}</span>
    </span>
  );
}
