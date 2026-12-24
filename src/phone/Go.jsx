// /go?s&p&d&k — "Send to my phone" from a store tablet's product page.
// Shows the product, the store-only offer (code revealed after a mobile
// number, if the offer asks for one) and a link that opens the product on
// edtworld.com with the code already applied.
import { storeLine } from '../lib/stores.js';
import React, { useEffect, useState } from 'react';
import { C, Wordmark, Eyebrow, Data, Display, Text, Btn, Img, Stars, KitStyle } from '../ui/kit.jsx';
import { formatPrice } from '../lib/displayDefaults.js';

const fmtEnd = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : null);

export default function Go() {
  const q = Object.fromEntries(new URLSearchParams(window.location.search));
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', consent: false });
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [got, setGot] = useState(null); // { code, url }
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.title = 'EDT';
    fetch(`/api/go?${new URLSearchParams({ s: q.s || '', p: q.p || '', d: q.d || '', k: q.k || '' })}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setData(d); document.title = `${d.product.title} · EDT`; })
      .catch((e) => setErr(e.message || 'Something went wrong'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const claim = async (e) => {
    e.preventDefault(); setFormErr(''); setBusy(true);
    try {
      const r = await fetch('/api/go', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...q, ...form }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error);
      setGot(d);
    } catch (x) { setFormErr(x.message); } finally { setBusy(false); }
  };
  const copy = async (code) => { try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ } };

  const p = data?.product; const o = data?.offer;
  const code = got?.code || o?.code || null;
  const url = got?.url || data?.url;
  return (
    <div style={{ minHeight: '100dvh', background: C.wh, maxWidth: 480, margin: '0 auto', padding: '18px 20px 32px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <KitStyle />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><Wordmark height={16} />{data && <Data size={10}>{`EDT · ${data.store.name}`}</Data>}</div>
      {err && <><Display size={34} style={{ marginTop: 40 }}>Link not found.</Display><Text color={C.clay} size={15}>{err}</Text></>}
      {!err && !data && <Data>Loading…</Data>}
      {p && (
        <div className="edt-in" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ position: 'relative', aspectRatio: '1/1', background: C.star }}><Img src={p.image} fit="contain" style={{ position: 'absolute', inset: 12, background: 'transparent' }} /></div>
          <div>
            {p.tagline && <Data size={10}>{p.tagline}</Data>}
            <Display size={40}>{p.title}</Display>
            {p.rating && <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}><Stars value={p.rating} size={15} /><Data size={11} color={C.ch}>{`${p.rating.toFixed(1)} · ${p.reviewCount} reviews`}</Data></div>}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
              <Text size={24} lh={1}>{formatPrice(p.offerPrice ?? p.price)}</Text>
              {(p.offerPrice != null || p.compareAt) && <Text size={16} color={C.clay} lh={1} style={{ textDecoration: 'line-through' }}>{formatPrice(p.offerPrice != null ? p.price : p.compareAt)}</Text>}
              {p.offerLabel && <Data color={C.or} size={11}>{`${p.offerLabel} · at EDT ${data.store.name}`}</Data>}
            </div>
          </div>

          {o && (
            <div style={{ background: C.ch, color: C.wh, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Eyebrow color={C.or} size={11}>{`Only for ${data.store.name} visitors`}</Eyebrow>
              <Text size={20} color={C.wh} lh={1.25}>{o.title || 'Store offer'}</Text>
              {o.text && <Text size={14} color={C.dune} lh={1.4}>{o.text}</Text>}
              {code ? (
                <button type="button" onClick={() => copy(code)} style={{ marginTop: 4, height: 56, border: `1px dashed ${C.dune}`, background: 'transparent', color: C.wh, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', cursor: 'pointer' }}>
                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 22, letterSpacing: 2 }}>{code}</span>
                  <Data color={C.dune} size={10}>{copied ? 'Copied' : 'Tap to copy'}</Data>
                </button>
              ) : (
                <form onSubmit={claim} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name (optional)" autoComplete="name" style={field} />
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Mobile number" inputMode="numeric" autoComplete="tel" required style={field} />
                  <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', color: C.dune, fontSize: 12, lineHeight: 1.4 }}>
                    <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} style={{ marginTop: 2 }} />
                    EDT can send me offers and product updates on WhatsApp or SMS.
                  </label>
                  {formErr && <Text size={13} color={C.or}>{formErr}</Text>}
                  <Btn kind="light" h={52} type="submit" disabled={busy}>{busy ? 'One moment…' : 'Show my code'}</Btn>
                </form>
              )}
              {o.endsAt && <Data color={C.dune} size={10}>{`Valid till ${fmtEnd(o.endsAt)}`}</Data>}
            </div>
          )}

          {(!o || code) && (
            <a href={url} style={{ textDecoration: 'none' }}>
              <Btn kind="dark" h={56} style={{ width: '100%' }}>{code ? 'Buy on edtworld.com · code applied' : 'See it on edtworld.com'}</Btn>
            </a>
          )}
          <Text size={12} color={C.clay} lh={1.4}>{`Saved from the EDT display at ${storeLine(data.store)}. Keep this page to come back to it.`}</Text>
        </div>
      )}
    </div>
  );
}
const field = { height: 48, padding: '0 14px', border: 0, background: '#262624', color: '#fff', fontSize: 16, fontFamily: "'IBM Plex Sans', sans-serif", outline: 'none' };
