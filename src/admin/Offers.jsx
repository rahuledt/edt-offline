// Offers — scheduled price offers, banners on the store screens, and
// store-only codes for "Send to my phone". Start and end times switch them
// on and off by themselves.
import React, { useMemo, useState } from 'react';
import { Plus, Tag as TagIcon, Megaphone, Smartphone } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Toggle, Bar } from '../ui/kit.jsx';
import { formatPrice } from '../lib/displayDefaults.js';
import { PageHead, Field, Input, Sheet, Notice, Empty, Segmented } from './dui.jsx';
import { must, notifyDevices } from './api.js';

const KINDS = {
  price: { label: 'Price offer', icon: TagIcon, sub: 'A lower in-store price on the tablets and TV, with the old price struck through. It changes what the screens show — bill it at the counter as usual. For the website, use a Phone code.' },
  banner: { label: 'Banner', icon: Megaphone, sub: 'A line on the welcome screen, home screen and TV' },
  code: { label: 'Phone code', icon: Smartphone, sub: 'A store-only discount code customers get with “Send to my phone”' },
};
const ptitle = (p) => p.title || p.sh_title || 'Untitled';
const toLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16); };
const fromLocal = (v) => (v ? new Date(v).toISOString() : null);
const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const stateOf = (o, now = Date.now()) => {
  if (!o.active) return 'off';
  if (o.ends_at && Date.parse(o.ends_at) <= now) return 'ended';
  if (o.starts_at && Date.parse(o.starts_at) > now) return 'scheduled';
  return 'live';
};
const STATE = { live: ['Live now', C.ok], scheduled: ['Scheduled', C.or], ended: ['Ended', C.muteD], off: ['Off', C.muteD] };

export default function Offers({ data, reload }) {
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const offers = data.offers || [];
  const groups = useMemo(() => ['live', 'scheduled', 'off', 'ended'].map((k) => [k, offers.filter((o) => stateOf(o) === k)]).filter(([, l]) => l.length), [offers]);
  const storeNames = (ids) => (!ids?.length ? 'All stores' : ids.map((id) => data.stores.find((s) => s.id === id)?.name).filter(Boolean).join(', '));
  const prodNames = (ids) => (!ids?.length ? 'All products' : ids.map((id) => data.products.find((p) => p.id === id)).filter(Boolean).map(ptitle).join(', '));
  const toggle = async (o, active) => { try { must(await supabase.from('offers').update({ active }).eq('id', o.id)); await reload(['offers']); notifyDevices(); } catch (e) { setErr(e.message); } };

  return (
    <>
      <PageHead eyebrow="Tablets · TVs · phones" title="Offers" sub="Set a start and end time and offers switch on and off by themselves."
        actions={<Btn kind="dark" icon={<Plus size={16} />} onClick={() => setEdit({ kind: 'price' })}>New offer</Btn>} />
      {err && <Notice tone="error">{err}</Notice>}
      {!offers.length && <Empty title="No offers yet">Add a festive price, a banner on the store screens, or a store-only code for “Send to my phone”.</Empty>}
      {groups.map(([k, list]) => (
        <div key={k} style={{ marginBottom: 28 }}>
          <Data size={11} style={{ marginBottom: 8 }}>{`${STATE[k][0]} · ${list.length}`}</Data>
          {list.map((o) => {
            const K = KINDS[o.kind]; const Icon = K.icon;
            const detail = o.kind === 'price' ? `${o.discount_type === 'percent' ? `${o.discount_value}% off` : `${formatPrice(o.discount_value)} off`} · ${prodNames(o.product_ids)}`
              : o.kind === 'code' ? `Code ${o.code || '—'}${o.ask_phone ? ' · asks for mobile number' : ''} · ${prodNames(o.product_ids)}` : o.text;
            return (
              <div key={o.id} onClick={() => setEdit(o)} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 0', borderTop: `1px solid ${C.line}`, cursor: 'pointer' }}>
                <div style={{ width: 40, height: 40, display: 'grid', placeItems: 'center', background: C.star, flex: 'none' }}><Icon size={18} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Text size={16} lh={1.2}>{o.title || K.label}</Text><Data size={10} color={STATE[k][1]}>{K.label}</Data></div>
                  <Data size={10} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[detail, storeNames(o.store_ids)].filter(Boolean).join(' · ')}</Data>
                </div>
                <Data size={10} style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{[o.starts_at && `from ${when(o.starts_at)}`, o.ends_at && `till ${when(o.ends_at)}`].filter(Boolean).join(' · ') || 'No end date'}</Data>
                <div onClick={(e) => e.stopPropagation()}><Toggle on={o.active} onChange={(v) => toggle(o, v)} label="On" /></div>
              </div>
            );
          })}
        </div>
      ))}
      {edit && <OfferSheet offer={edit} data={data} onClose={() => setEdit(null)} reload={reload} />}
    </>
  );
}

function OfferSheet({ offer: o, data, onClose, reload }) {
  const [f, setF] = useState({
    kind: o.kind || 'price', title: o.title || '', text: o.text || '', code: o.code || '', ask_phone: o.ask_phone ?? true,
    discount_type: o.discount_type || 'percent', discount_value: o.discount_value ?? '',
    product_ids: o.product_ids || [], store_ids: o.store_ids || [],
    starts_at: toLocal(o.starts_at), ends_at: toLocal(o.ends_at), active: o.active ?? true, show_timer: o.show_timer ?? false,
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const flip = (k, id) => setF((x) => ({ ...x, [k]: x[k].includes(id) ? x[k].filter((y) => y !== id) : [...x[k], id] }));
  const products = data.products.filter((p) => p.active);

  const sample = products.find((p) => !f.product_ids.length || f.product_ids.includes(p.id));
  const base = sample ? Number(sample.price ?? sample.sh_price) : null;
  const v = Number(f.discount_value);
  const after = base && v ? (f.discount_type === 'percent' ? Math.round(base * (1 - v / 100)) : Math.max(0, Math.round(base - v))) : null;

  const save = async () => {
    setErr('');
    try {
      if (f.kind === 'price' && !(v > 0)) throw new Error('Enter the discount');
      if (f.kind === 'price' && f.discount_type === 'percent' && v >= 90) throw new Error('That discount looks too big');
      if (f.kind === 'code' && !f.code.trim()) throw new Error('Enter the discount code (create it in Shopify first)');
      if (f.kind === 'banner' && !f.title.trim()) throw new Error('Enter the banner text');
      if (f.starts_at && f.ends_at && fromLocal(f.ends_at) <= fromLocal(f.starts_at)) throw new Error('The end must be after the start');
      setBusy(true);
      const row = {
        kind: f.kind, title: f.title.trim(), text: f.text.trim(), active: f.active,
        code: f.kind === 'code' ? f.code.trim().toUpperCase() : null, ask_phone: f.ask_phone,
        discount_type: f.kind === 'price' ? f.discount_type : null, discount_value: f.kind === 'price' ? v : null,
        product_ids: f.kind === 'banner' ? [] : f.product_ids, store_ids: f.store_ids,
        starts_at: fromLocal(f.starts_at), ends_at: fromLocal(f.ends_at),
        show_timer: f.kind === 'price' && Boolean(f.ends_at) && f.show_timer,
      };
      must(o.id ? await supabase.from('offers').update(row).eq('id', o.id) : await supabase.from('offers').insert(row));
      await reload(['offers']); notifyDevices(); onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  const remove = async () => { if (!window.confirm('Delete this offer?')) return; must(await supabase.from('offers').delete().eq('id', o.id)); await reload(['offers']); notifyDevices(); onClose(); };

  return (
    <Sheet eyebrow={o.id ? 'Edit offer' : 'New offer'} title={f.title || KINDS[f.kind].label} onClose={onClose}
      footer={<>{o.id && <Btn kind="light" onClick={remove}>Delete</Btn>}<Btn kind="dark" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {!o.id && <Segmented value={f.kind} onChange={set('kind')} options={Object.entries(KINDS).map(([k, x]) => [k, x.label])} />}
        <Text size={13} color={C.clay}>{KINDS[f.kind].sub}</Text>
        {err && <Notice tone="error">{err}</Notice>}

        <Field label={f.kind === 'banner' ? 'Banner' : 'Label'} hint={f.kind === 'banner' ? 'Short, e.g. “Diwali sale”' : f.kind === 'code' ? 'Shown to the customer, e.g. “Extra ₹500 off for store visitors”' : 'Shown next to the price, e.g. “Festive price”'}>
          <Input value={f.title} onChange={set('title')} placeholder={f.kind === 'banner' ? 'Diwali sale' : f.kind === 'code' ? 'Extra ₹500 off' : 'Festive price'} />
        </Field>
        <Field label="Line under it (optional)" hint={f.kind === 'banner' ? 'e.g. “Up to 20% off on LUMA and FLOW”' : null}><Input value={f.text} onChange={set('text')} /></Field>

        {f.kind === 'price' && (
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
            <Field label="Discount" style={{ width: 200 }}><Segmented value={f.discount_type} onChange={set('discount_type')} options={[['percent', '% off'], ['amount', '₹ off']]} /></Field>
            <Field label={f.discount_type === 'percent' ? 'Percent' : 'Rupees'} style={{ width: 140 }}><Input type="number" value={f.discount_value} onChange={set('discount_value')} /></Field>
            {after != null && <Data size={11} style={{ paddingBottom: 14 }}>{`${ptitle(sample)}: ${formatPrice(base)} → ${formatPrice(after)}`}</Data>}
          </div>
        )}
        {f.kind === 'code' && (
          <>
            <Field label="Discount code" hint="Create the same code in Shopify (Discounts) first — the phone link applies it at checkout automatically."><Input value={f.code} onChange={set('code')} placeholder="BANDRA500" style={{ textTransform: 'uppercase', fontFamily: "'IBM Plex Mono', monospace" }} /></Field>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><div style={{ flex: 1 }}><Text size={15}>Ask for a mobile number first</Text><Data size={10}>The code shows after they enter it — numbers appear in Insights → Leads</Data></div><Toggle on={f.ask_phone} onChange={set('ask_phone')} label="Ask" /></div>
          </>
        )}

        {f.kind !== 'banner' && (
          <Field label={`Products · ${f.product_ids.length ? f.product_ids.length : 'all'}`} hint="None picked = every product">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{products.map((p) => <Chip key={p.id} on={f.product_ids.includes(p.id)} onClick={() => flip('product_ids', p.id)}>{ptitle(p)}</Chip>)}</div>
          </Field>
        )}
        <Field label={`Stores · ${f.store_ids.length ? f.store_ids.length : 'all'}`} hint="None picked = every store">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{data.stores.map((s) => <Chip key={s.id} on={f.store_ids.includes(s.id)} onClick={() => flip('store_ids', s.id)}>{s.name}</Chip>)}</div>
        </Field>
        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Starts" hint="Empty = now" style={{ flex: 1 }}><Input type="datetime-local" value={f.starts_at} onChange={set('starts_at')} /></Field>
          <Field label="Ends" hint="Empty = until you turn it off" style={{ flex: 1 }}><Input type="datetime-local" value={f.ends_at} onChange={set('ends_at')} /></Field>
        </div>
        {f.kind === 'price' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: f.ends_at ? 1 : 0.5 }}><div style={{ flex: 1 }}><Text size={15}>Show a countdown</Text><Data size={10}>{f.ends_at ? 'Next to the price on the tablets: “Ends in 2d 04h”' : 'Set an end time first'}</Data></div><Toggle on={Boolean(f.ends_at) && f.show_timer} onChange={(v) => f.ends_at && set('show_timer')(v)} label="Countdown" /></div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><div style={{ flex: 1 }}><Text size={15}>On</Text><Data size={10}>Turn off to pause without deleting</Data></div><Toggle on={f.active} onChange={set('active')} label="On" /></div>

        <div style={{ padding: 16, background: C.star, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Data size={10}>Preview</Data>
          {f.kind === 'price' && <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><Text size={22} lh={1}>{after != null ? formatPrice(after) : '₹—'}</Text>{base && <Text size={15} color={C.clay} lh={1} style={{ textDecoration: 'line-through' }}>{formatPrice(base)}</Text>}<Bar h={24}>{f.title || 'Store offer'}</Bar></div>}
          {f.kind === 'banner' && <div style={{ display: 'flex' }}><Bar h={32}>{f.title || 'Banner'}</Bar>{f.text && <div style={{ display: 'flex', alignItems: 'center', padding: '0 12px', background: C.wh }}><Data color={C.ch} size={11}>{f.text}</Data></div>}</div>}
          {f.kind === 'code' && <div style={{ background: C.ch, padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}><Data color={C.or} size={10}>Only for store visitors</Data><Text size={17} color={C.wh}>{f.title || 'Store offer'}</Text><Text size={20} color={C.wh} style={{ fontFamily: "'IBM Plex Mono', monospace", letterSpacing: 2 }}>{f.code.toUpperCase() || 'CODE'}</Text></div>}
        </div>
      </div>
    </Sheet>
  );
}
