// Compare products side by side (specs from Dashboard → Products → Compare).
// A product can also be compared with a "typical" alternative it describes,
// e.g. LUMA vs a regular coated air fryer.
import React, { useMemo } from 'react';
import { Plus, X, Check } from 'lucide-react';
import { C, MONO, Data, Display, Text, Tag, Img, Stars } from '../../ui/kit.jsx';
import { formatPrice, sized } from '../../lib/displayDefaults.js';
import { TopBar, Back } from './chrome.jsx';

const shortName = (p) => p.title.replace(/\s+[-–|].*$/, '');

export default function Compare({ product: base, picks, products, productById, tv, go, openProduct }) {
  const others = products.filter((p) => p.id !== base.id && (p.specs || []).length);
  // Up to two typical alternatives the product describes (e.g. ceramic coated, regular).
  const altsOf = (p) => [['alt', p.compareLabel, 1], ['alt2', p.compareLabel2, 2]]
    .filter(([k]) => (p.specs || []).some((r) => r[k]))
    .map(([k, title, n]) => ({ id: `alt${n}:${p.id}`, alt: true, title: title || 'Typical alternative', specs: (p.specs || []).map((r) => ({ label: r.label, value: r[k] })) }));
  const altById = (id) => { const [kind, pid] = id.split(':'); return altsOf(productById.get(pid) || base).find((a) => a.id.startsWith(`${kind}:`)); };
  const baseAlts = altsOf(base);
  const options = [...baseAlts, ...others].filter(Boolean);
  const chosen = picks || (baseAlts.length ? baseAlts.map((a) => a.id) : [options[0]?.id].filter(Boolean));
  const cols = [base, ...chosen.map((id) => (id.startsWith('alt') && id.includes(':') ? altById(id) : productById.get(id))).filter(Boolean)].slice(0, 3);
  const setPicks = (ids) => go('compare', { product: base, picks: ids });

  const labels = useMemo(() => {
    const seen = new Set(); const out = [];
    cols.forEach((c) => (c.specs || []).forEach((r) => { const k = r.label.trim(); if (k && !seen.has(k.toLowerCase())) { seen.add(k.toLowerCase()); out.push(k); } }));
    return out;
  }, [cols]);
  const val = (c, label) => (c.specs || []).find((r) => r.label.trim().toLowerCase() === label.toLowerCase())?.value || '—';
  // "Yes" / "No" show as a tick or a cross.
  const cell = (v, first) => {
    const t = String(v).trim().toLowerCase();
    if (['yes', 'y', '✓', '✔', 'true'].includes(t)) return <span aria-label="Yes" style={{ width: 30, height: 30, borderRadius: '50%', background: first ? C.or : C.ch, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Check size={18} color={C.wh} strokeWidth={3} /></span>;
    if (['no', 'n', '✗', '✕', '×', 'false'].includes(t)) return <span aria-label="No" style={{ width: 30, height: 30, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><X size={20} color={C.clay} strokeWidth={1.6} /></span>;
    return null;
  };
  const w = `calc((100% - 220px) / ${cols.length})`;

  return (
    <div style={{ position: 'absolute', inset: 0, background: C.wh }}>
      <TopBar tv={tv} left={<Back label={shortName(base)} onClick={() => openProduct(base)} />} />
      <div className="edt-scroll" style={{ position: 'absolute', left: 32, right: 32, top: 88, bottom: 24, overflow: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          <Data size={11} style={{ marginRight: 6 }}>Compare with</Data>
          {options.map((o) => {
            const on = chosen.includes(o.id);
            return (
              <button key={o.id} type="button" onClick={() => setPicks(on ? chosen.filter((x) => x !== o.id) : [...chosen, o.id].slice(-2))} className="edt-press"
                style={{ ...MONO, height: 40, padding: '0 14px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, textTransform: 'uppercase', border: `1px solid ${on ? C.ch : C.line}`, background: on ? C.ch : C.wh, color: on ? C.wh : C.ch, cursor: 'pointer' }}>
                {on ? <X size={14} /> : <Plus size={14} />}{o.alt ? o.title : shortName(o)}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', borderBottom: `1px solid ${C.ch}` }}>
          <div style={{ width: 220, flex: 'none' }} />
          {cols.map((c, k) => (
            <div key={c.id} style={{ width: w, padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 8, borderLeft: `1px solid ${C.line}` }}>
              <div style={{ position: 'relative', height: 150, background: c.alt ? C.star : C.star }}>
                {c.alt ? <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><Data size={11}>Typical</Data></div>
                  : <Img src={c.cutout || sized(c.image, 400)} fit="contain" style={{ position: 'absolute', inset: 8, background: 'transparent' }} />}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{!c.alt && <Tag cat={c.category} h={22}>{k === 0 ? 'This' : 'EDT'}</Tag>}<Text size={20} lh={1.15}>{c.alt ? c.title : shortName(c)}</Text></div>
              {!c.alt && <Data color={C.ch} size={13}>{formatPrice(c.price)}</Data>}
              {!c.alt && c.rating ? <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Stars value={c.rating} size={12} /><Data size={10}>{`${c.rating.toFixed(1)} · ${c.reviewCount}`}</Data></div> : null}
            </div>
          ))}
        </div>
        {labels.map((l) => (
          <div key={l} style={{ display: 'flex', borderBottom: `1px solid ${C.line}` }}>
            <div style={{ width: 220, flex: 'none', padding: '14px 12px 14px 0' }}><Data size={11}>{l}</Data></div>
            {cols.map((c, k) => <div key={c.id} style={{ width: w, padding: '12px 16px', borderLeft: `1px solid ${C.line}`, background: k === 0 ? '#FBF7F1' : 'transparent' }}>{cell(val(c, l), k === 0) || <Text size={16} lh={1.35} weight={k === 0 ? 500 : 400} color={c.alt ? C.clay : C.ch}>{val(c, l)}</Text>}</div>)}
          </div>
        ))}
        {!labels.length && <Text color={C.clay} style={{ marginTop: 24 }}>No comparison details yet — add them in the dashboard (Products → this product → Compare).</Text>}
      </div>
    </div>
  );
}
