// /routine?t=<id> — the SUKI routine on the visitor's phone (P03).
// Opened from the QR on the store tablet. No photos, no contact details.
import React, { useEffect, useState } from 'react';
import { C, Wordmark, Eyebrow, Data, Display, Text, Tag, Btn, Dot, KitStyle } from '../ui/kit.jsx';
import { LEVEL_WORD, SCALE_WORD } from '../lib/suki.js';

const SHOP = 'https://edtworld.com/products/suki';

export default function Routine() {
  const id = new URLSearchParams(window.location.search).get('t');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    document.title = 'Your SUKI routine · EDT';
    if (!id) { setErr('This link is missing its routine.'); return; }
    fetch(`/api/hair?t=${encodeURIComponent(id)}`).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setData(d); }).catch((e) => setErr(e.message || 'Routine not found'));
  }, [id]);

  const r = data?.routine;
  const rd = data?.readings || {};
  const readings = [['Density', LEVEL_WORD[rd.density]], ['Flaking', SCALE_WORD[rd.flaking]], ['Oil', SCALE_WORD[rd.oil]]].filter(([, v]) => v);
  return (
    <div style={{ minHeight: '100dvh', background: C.ch, color: C.wh, maxWidth: 480, margin: '0 auto', padding: '20px 20px 28px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <KitStyle />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><Wordmark height={16} color={C.wh} /><Tag cat="beauty" h={22}>SUKI</Tag></div>
      {err && <><Display size={36} color={C.wh} style={{ marginTop: 40 }}>Routine not found.</Display><Text color={C.dune} size={15}>{err}</Text></>}
      {!err && !r && <Data color={C.dune}>Loading…</Data>}
      {r && (
        <div className="edt-in" style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 18 }}>
          <Eyebrow color={C.lime} size={12}>Your SUKI routine</Eyebrow>
          <Display size={40} color={C.wh}>{r.attachment}<br />+ CareDry™</Display>
          {r.profile && <Data color={C.dune} size={10}>{r.profile}</Data>}
          <div style={{ borderBottom: `1px solid ${C.lineD}`, marginTop: 6 }}>
            {r.steps.map((s, i) => (
              <div key={s.k + s.v} style={{ display: 'grid', gridTemplateColumns: '26px 1fr', gap: 12, padding: '13px 0', borderTop: `1px solid ${C.lineD}` }}>
                <Data color={C.lime} size={12}>{String(i + 1).padStart(2, '0')}</Data>
                <div><Data color={C.dune} size={10}>{s.k}</Data><Text size={17} color={C.wh} lh={1.25}>{s.v}</Text><Text size={13} color={C.dune} lh={1.35}>{s.why}</Text></div>
              </div>
            ))}
          </div>
          {r.notes?.map((n) => <div key={n} style={{ display: 'flex', gap: 10 }}><Dot color={C.lime} size={6} style={{ marginTop: 8 }} /><Text size={14} color={C.dune} lh={1.4}>{n}</Text></div>)}
          {readings.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              {readings.map(([k, v]) => <div key={k} style={{ flex: 1, background: C.panelD, padding: 12, display: 'flex', flexDirection: 'column', gap: 4 }}><Data color={C.dune} size={10}>{k}</Data><Text size={18} weight={300} color={C.wh} lh={1}>{v}</Text></div>)}
            </div>
          )}
          <a href={SHOP} style={{ textDecoration: 'none', marginTop: 10 }}><Btn kind="lime" h={54} style={{ width: '100%' }}>See SUKI on edtworld.com</Btn></a>
          <Data color={C.muteD} size={10}>{`Guidance, not a diagnosis${data.store ? ` · EDT ${data.store}` : ''} · ${new Date(data.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}</Data>
        </div>
      )}
    </div>
  );
}
