// One product, full screen: a tablet dedicated to a single product (e.g. SUKI only).
// Dashboard → Stores & screens → the tablet → "A touch on the welcome screen opens"
// → One product, full screen. The product is big, with its price and offer and the
// things a customer can do with it; a strip at the bottom shows the other EDT products.
// The picture at the top can be the product's cut-out or a picture set for this tablet.
import React from 'react';
import { ArrowRight, Clapperboard, Columns3, FileText, Smartphone, ScanSearch, LayoutGrid, Thermometer } from 'lucide-react';
import { C, MONO, SANS, Data, Display, Text, Img, Stars } from '../../ui/kit.jsx';
import { formatPrice, sized } from '../../lib/displayDefaults.js';
import { TopBar, usePortrait } from './chrome.jsx';
import { OfferLine } from './Products.jsx';

const LINE = '#E4DED6';
const STONE = '#F3F0EB';
const shortName = (p) => String(p.title || '').replace(/\s+[-–|].*$/, '');

export default function SingleHome({ product: p, others, picture, modules, library, tv, go, openProduct, sendToPhone }) {
  const V = usePortrait();
  if (!p) return null;
  const vids = (p.videoIds || []).map((id) => library.find((v) => v.id === id)).filter(Boolean);
  const reports = p.reports || [];
  const canCompare = (p.specs || []).some((r) => r.alt || r.alt2);
  const beauty = p.category === 'beauty' || /suki/i.test(p.title || '');
  // SUKI's own tests. With both switched on they sit side by side; otherwise one wide button.
  const tests = beauty ? [
    modules.hair && { id: 'hair', Icon: ScanSearch, bg: C.lime, fg: C.ch, label: 'Hair test', long: 'Take the free hair test', sub: '3 minutes · find your routine', wide: '7 questions and a close-up scan · 3 minutes', on: () => go('hair') },
    modules.heat && { id: 'heat', Icon: Thermometer, bg: C.ch, fg: C.wh, label: 'Heat test', long: 'See the heat test', sub: 'SUKI vs a regular dryer', wide: 'SUKI vs a regular dryer, on a thermal camera', on: () => go('heat') },
  ].filter(Boolean) : [];
  const main = tests.length ? tests : [{ id: 'see', bg: C.ch, fg: C.wh, long: `See everything about ${shortName(p)}`, wide: 'Photos, key points, reviews and details', on: () => openProduct(p) }];
  const was = p.compareAt && p.compareAt > p.price ? formatPrice(p.compareAt) : null;
  const tiles = [
    modules.watch !== false && vids.length > 0 && { id: 'videos', label: 'Real videos', n: vids.length, Icon: Clapperboard, on: () => go('videos', { product: p }) },
    canCompare && { id: 'compare', label: 'Compare', Icon: Columns3, on: () => go('compare', { product: p }) },
    reports.length > 0 && { id: 'reports', label: reports.length === 1 ? 'Test report' : 'Test reports', n: reports.length, Icon: FileText, on: () => go('product', { product: p, tab: 'reports' }) },
    { id: 'send', label: 'Send to my phone', Icon: Smartphone, on: () => sendToPhone(p) },
    { id: 'details', label: 'All details', Icon: LayoutGrid, on: () => openProduct(p) },
  ].filter(Boolean).slice(0, 4);

  const hero = (
    <div style={{ position: 'relative', overflow: 'hidden', ...(V ? { flex: 1, minHeight: 0 } : { flex: '0 0 54%' }) }}>
      {picture
        ? <Img src={sized(picture, 1600)} style={{ position: 'absolute', inset: 0 }} />
        : <>
          <Img src={p.cutout || sized(p.image, 1400)} fit="contain" pos="center bottom" style={{ position: 'absolute', inset: V ? '8px 24px 18px' : '12px 12px 18px', background: 'transparent' }} />
          <div style={{ position: 'absolute', left: '8%', right: '8%', bottom: 18, height: 1, background: LINE }} />
        </>}
    </div>
  );

  const info = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: V ? 8 : 12 }}>
      <span style={{ ...MONO, alignSelf: 'flex-start', height: 28, padding: '0 10px', display: 'inline-flex', alignItems: 'center', background: beauty ? C.lime : C.ch, color: beauty ? C.ch : C.wh, fontSize: 12, fontWeight: 500, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{shortName(p)}{p.category === 'beauty' ? ' · Care-Dryer' : ''}</span>
      <Display size={V ? 76 : 96} style={{ lineHeight: 0.95 }}>{`${shortName(p)}.`}</Display>
      {p.tagline && <Text size={V ? 19 : 21} color={C.clay} lh={1.3}>{p.tagline}</Text>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span style={{ ...SANS, fontSize: 34, letterSpacing: '-0.02em', color: C.ch }}>{formatPrice(p.price)}</span>
        {was && <Text size={17} color={C.clay} style={{ textDecoration: 'line-through' }}>{was}</Text>}
        <OfferLine product={p} h={26} />
        {p.rating ? <span style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: V ? 'auto' : 0 }}><Stars value={p.rating} size={14} color={C.or} /><Data color={C.ch} size={11}>{`${p.rating.toFixed(1)} · ${p.reviewCount}`}</Data></span> : null}
      </div>
    </div>
  );

  const actions = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        {main.map(({ id, Icon, bg, fg, label, long, sub, wide, on }) => (
          <button key={id} type="button" className="edt-press" onClick={on}
            style={{ flex: '1 1 0', minWidth: 0, height: V ? 84 : 76, border: 0, background: bg, color: fg, display: 'flex', alignItems: 'center', gap: 14, padding: '0 20px', cursor: 'pointer', textAlign: 'left' }}>
            {Icon && <Icon size={28} strokeWidth={1.6} color={id === 'heat' ? C.lime : fg} style={{ flex: 'none' }} />}
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ ...MONO, fontSize: 16, fontWeight: 600, letterSpacing: '0.03em', textTransform: 'uppercase' }}>{main.length > 1 ? label : long}</span>
              <span style={{ ...SANS, fontSize: 14, lineHeight: 1.2, opacity: 0.8 }}>{main.length > 1 ? sub : wide}</span>
            </span>
            <ArrowRight size={22} style={{ flex: 'none' }} />
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {tiles.map(({ id, label, n, Icon, on }) => (
          <button key={id} type="button" className="edt-press" onClick={on}
            style={{ flex: 1, minWidth: 0, height: V ? 84 : 86, border: `1px solid ${LINE}`, background: C.wh, padding: 14, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'stretch', cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><Icon size={22} strokeWidth={1.6} color={C.ch} />{n ? <Data size={11}>{n}</Data> : null}</span>
            <Text size={15} weight={500} lh={1.2} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</Text>
          </button>
        ))}
      </div>
    </div>
  );

  const strip = others.length > 0 && (
    <div style={{ flex: 'none', borderTop: `1px solid ${LINE}`, padding: V ? '12px 32px 20px' : '12px 32px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Data color={C.ch} size={11} style={{ letterSpacing: '0.1em' }}>Other products from EDT</Data>
        {others.length > (V ? 4 : 4) && <Data size={11}>Swipe for more →</Data>}
      </div>
      <div className="edt-scroll" style={{ display: 'flex', gap: 10, overflowX: 'auto', overflowY: 'hidden' }}>
        {others.map((o) => (
          <button key={o.id} type="button" className="edt-press" onClick={() => openProduct(o)}
            style={V
              ? { flex: 'none', width: 164, border: 0, background: STONE, padding: 10, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, cursor: 'pointer', textAlign: 'left' }
              : { flex: 'none', width: 232, height: 80, border: 0, background: STONE, padding: '8px 14px 8px 8px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left' }}>
            <div style={{ position: 'relative', flex: 'none', ...(V ? { width: '100%', height: 84 } : { width: 64, height: 64 }) }}>
              <Img src={o.cutout || sized(o.image, 300)} fit="contain" pos="center bottom" style={{ position: 'absolute', inset: 0, background: 'transparent' }} />
            </div>
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, width: V ? '100%' : 'auto' }}>
              <Text size={15} weight={500} lh={1.2} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shortName(o)}</Text>
              <Data color={o.offerLabel ? C.or : C.clay} size={11}>{formatPrice(o.price)}</Data>
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div style={{ position: 'absolute', inset: 0, background: C.wh, display: 'flex', flexDirection: 'column' }}>
      <TopBar tv={tv} />
      {V ? (
        <div className="edt-in" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 14, padding: '76px 32px 16px' }}>
          {hero}
          {info}
          {actions}
        </div>
      ) : (
        <div className="edt-in" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 36, padding: '76px 40px 16px 24px' }}>
          {hero}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20 }}>
            {info}
            {actions}
          </div>
        </div>
      )}
      {strip}
    </div>
  );
}
