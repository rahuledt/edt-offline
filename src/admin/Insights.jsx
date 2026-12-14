// Insights — what happens at the store screens: visits, products opened,
// videos watched, hair tests, portraits, and "Send to my phone" leads.
// Taps are anonymous; leads are only the numbers customers typed in.
import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, MONO, Data, Text, Btn, Img } from '../ui/kit.jsx';
import { sized } from '../lib/displayDefaults.js';
import { PageHead, Select, Notice, Stat, Segmented } from './dui.jsx';
import { must } from './api.js';

const IST = 330 * 60000;
const startOfIstDay = (t = Date.now()) => { const d = new Date(t + IST); d.setUTCHours(0, 0, 0, 0); return d.getTime() - IST; };
const RANGES = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 14 }, (_, i) => i + 9); // 9 am – 10 pm
const ptitle = (p) => p?.title || p?.sh_title || 'Removed product';
const mmss = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '—');
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const n = (v) => Number(v || 0).toLocaleString('en-IN');
const hourLabel = (h) => `${((h + 11) % 12) + 1}${h < 12 ? 'a' : 'p'}`;

// What happened to the WhatsApp message for a lead.
const WA = { sent: 'WhatsApp sent', failed: 'WhatsApp failed', off: 'WhatsApp not set up', pending: 'Sending' };

export default function Insights({ data }) {
  const [range, setRange] = useState('7');
  const [store, setStore] = useState('all');
  const [res, setRes] = useState(null);
  const [leads, setLeads] = useState([]);
  const [err, setErr] = useState('');

  const [from, to] = useMemo(() => {
    const end = Date.now() + 60000;
    const start = range === 'today' ? startOfIstDay() : startOfIstDay() - (Number(range) - 1) * 864e5;
    return [new Date(start).toISOString(), new Date(end).toISOString()];
  }, [range]);

  useEffect(() => {
    setErr(''); setRes(null);
    supabase.rpc('insights', { p_from: from, p_to: to, p_store: store === 'all' ? null : store }).then((r) => { try { setRes(must(r)); } catch (e) { setErr(e.message); } });
    let q = supabase.from('leads').select('*').gte('created_at', from).order('created_at', { ascending: false }).limit(500);
    if (store !== 'all') q = q.eq('store_id', store);
    q.then((r) => { try { setLeads(must(r)); } catch (e) { setErr(e.message); } });
  }, [from, to, store]);

  const productById = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);
  const mediaById = useMemo(() => new Map(data.media.map((m) => [m.id, m])), [data.media]);
  const storeName = (id) => data.stores.find((s) => s.id === id)?.name || '—';
  const t = res?.totals || {};

  const csv = () => {
    const rows = [['Date', 'Time', 'Store', 'Product', 'Name', 'Mobile', 'OK to message', 'From', 'WhatsApp'], ...leads.map((l) => {
      const d = new Date(l.created_at);
      return [d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }), d.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }), storeName(l.store_id), ptitle(productById.get(l.product_id)), l.name || '', l.phone, l.consent ? 'Yes' : 'No', l.source === 'tablet' ? 'Store tablet' : l.source === 'promoter' ? 'Promoter phone' : 'Phone page', WA[l.wa_status] || ''];
    })];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `edt-store-leads-${from.slice(0, 10)}.csv`; a.click();
  };

  return (
    <>
      <PageHead eyebrow="Store screens" title="Insights" sub="Anonymous taps from tablets — no names or photos. Leads are numbers customers typed in for a store offer." />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 24 }}>
        <Segmented value={range} onChange={setRange} options={RANGES} />
        <Select value={store} onChange={(e) => setStore(e.target.value)} style={{ width: 220 }}><option value="all">All stores</option>{data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      {!res && !err && <Data>Loading…</Data>}
      {res && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Stat k="Visits" v={n(t.sessions)} sub={`Average ${mmss(t.avgSession)} at the tablet`} />
            <Stat k="Products opened" v={n(t.productOpens)} sub={t.sessions ? `${(t.productOpens / t.sessions).toFixed(1)} per visit` : null} />
            <Stat k="Hair tests · portraits" v={`${n(t.hairTests)} · ${n(t.portraits)}`} sub="Finished on the tablet" />
            <Stat k="Store offer" v={n(t.claims)} sub={`${n(t.phoneSends)} opened Send to phone → ${n(t.phoneScans)} scanned → ${n(t.claims)} left a number`} />
          </div>

          <Section title="Visits per day" note="A visit starts with a touch and ends when the tablet goes back to its welcome or start screen.">
            <DayBars days={res.days || []} range={range} />
          </Section>

          <Section title="Products" note="Opened = product page opened on a tablet. Deeper = website, test reports or compare.">
            <ProductTable rows={res.products || []} productById={productById} />
          </Section>

          <div style={{ display: 'flex', gap: 36, flexWrap: 'wrap' }}>
            <Section title="Busy hours" note="Visits by day and hour (India time)." style={{ flex: '1 1 520px' }}>
              <Heat cells={res.hours || []} />
            </Section>
            <Section title="Videos" note="Plays on tablets · watched to the end" style={{ flex: '1 1 360px' }}>
              {(res.videos || []).length ? (res.videos || []).slice(0, 8).map((v) => {
                const m = mediaById.get(v.id);
                return (
                  <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
                    <div style={{ width: 34, height: 48, position: 'relative', background: C.star, flex: 'none' }}>{m?.thumb_url && <Img src={sized(m.thumb_url, 120)} style={{ position: 'absolute', inset: 0 }} />}</div>
                    <Text size={14} lh={1.25} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m?.name || m?.credit || 'Video'}</Text>
                    <Data color={C.ch} size={12}>{n(v.plays)}</Data>
                    <Data size={11} style={{ width: 44, textAlign: 'right' }}>{pct(v.done, v.plays)}</Data>
                  </div>
                );
              }) : <Text size={14} color={C.clay}>No videos played yet.</Text>}
            </Section>
          </div>

          {store === 'all' && (res.stores || []).length > 1 && (
            <Section title="Stores">
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Store', 'Visits', 'Products opened', 'Hair tests', 'Offer leads'].map((h, i) => <th key={h} style={{ ...MONO, fontSize: 10, fontWeight: 500, color: C.clay, textTransform: 'uppercase', textAlign: i ? 'right' : 'left', padding: '0 0 8px' }}>{h}</th>)}</tr></thead>
                <tbody>{res.stores.filter((s) => s.id).sort((a, b) => b.sessions - a.sessions).map((s) => (
                  <tr key={s.id} style={{ borderTop: `1px solid ${C.line}` }}><td style={{ padding: '10px 0' }}><Text size={15}>{storeName(s.id)}</Text></td>{[s.sessions, s.opens, s.hair, s.claims].map((v, i) => <td key={i} style={{ textAlign: 'right' }}><Data color={C.ch} size={13}>{n(v)}</Data></td>)}</tr>
                ))}</tbody>
              </table>
            </Section>
          )}

          <Section title={`Leads · ${leads.length}`} note="Customers who left their name and number on a store tablet or for a store offer." action={leads.length ? <Btn kind="light" h={40} icon={<Download size={15} />} onClick={csv}>CSV</Btn> : null}>
            {leads.length ? leads.slice(0, 30).map((l) => (
              <div key={l.id} style={{ display: 'grid', gridTemplateColumns: '130px 1fr 1fr 120px 110px 90px', gap: 12, alignItems: 'center', padding: '10px 0', borderTop: `1px solid ${C.line}` }}>
                <Data size={11}>{new Date(l.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</Data>
                <Text size={14}>{l.name || '—'}</Text>
                <Text size={14} color={C.clay}>{`${ptitle(productById.get(l.product_id))} · ${storeName(l.store_id)}`}</Text>
                <Data color={C.ch} size={13}>{l.phone}</Data>
                <Data size={10} color={l.wa_status === 'failed' ? C.or : undefined} title={l.wa_error || ''}>{WA[l.wa_status] || '—'}</Data>
                <Data size={10}>{l.consent ? 'OK to message' : 'No offers'}</Data>
              </div>
            )) : <Text size={14} color={C.clay}>No leads in this period. They come from Send to my phone on the store tablets.</Text>}
            {leads.length > 30 && <Data size={10} style={{ marginTop: 8 }}>{`Showing 30 of ${leads.length} — download the CSV for all.`}</Data>}
          </Section>
        </div>
      )}
    </>
  );
}

function Section({ title, note, action, children, style }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12, ...style }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
        <div style={{ flex: 1 }}><Text size={20} lh={1.2}>{title}</Text>{note && <Text size={13} color={C.clay} lh={1.35}>{note}</Text>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

// One series → no legend; the title names it. Hover shows the exact numbers.
function DayBars({ days, range }) {
  const count = range === 'today' ? 1 : Number(range);
  const start = startOfIstDay() - (count - 1) * 864e5;
  const byDay = new Map(days.map((d) => [d.day, d]));
  const list = Array.from({ length: count }, (_, i) => {
    const key = new Date(start + i * 864e5 + IST).toISOString().slice(0, 10);
    return { key, ...(byDay.get(key) || { sessions: 0, opens: 0 }) };
  });
  const max = Math.max(1, ...list.map((d) => d.sessions));
  const every = count > 31 ? 14 : count > 8 ? 5 : 1;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: count > 31 ? 1 : 2, height: 160, borderBottom: `1px solid ${C.ch}` }}>
        {list.map((d) => (
          <div key={d.key} title={`${new Date(`${d.key}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.sessions} visits · ${d.opens} products opened`}
            style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', cursor: 'default' }}>
            <div style={{ width: '100%', maxWidth: 48, margin: '0 auto', height: `${(d.sessions / max) * 100}%`, minHeight: d.sessions ? 2 : 0, background: C.ch, borderRadius: '4px 4px 0 0' }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: count > 31 ? 1 : 2, marginTop: 6 }}>
        {list.map((d, i) => <div key={d.key} style={{ flex: 1, textAlign: 'center' }}>{(i % every === 0 || i === list.length - 1) && <Data size={9}>{new Date(`${d.key}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</Data>}</div>)}
      </div>
      <Data size={10} style={{ marginTop: 6 }}>{`Highest day: ${max === 1 && !list.some((d) => d.sessions) ? 0 : max} visits`}</Data>
    </div>
  );
}

function ProductTable({ rows, productById }) {
  const list = rows.filter((r) => r.opens || r.sends || r.claims).slice(0, 12);
  const max = Math.max(1, ...list.map((r) => r.opens));
  if (!list.length) return <Text size={14} color={C.clay}>No products opened yet.</Text>;
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr 80px 80px 80px', gap: 12, paddingBottom: 6 }}>
        {['Product', 'Opened', 'Deeper', 'To phone', 'Leads'].map((h, i) => <Data key={h} size={10} style={{ textAlign: i > 1 ? 'right' : 'left' }}>{h}</Data>)}
      </div>
      {list.map((r) => (
        <div key={r.id} title={`${ptitle(productById.get(r.id))}: opened ${r.opens}, deeper ${r.deeper}, sent to phone ${r.sends}, leads ${r.claims}`}
          style={{ display: 'grid', gridTemplateColumns: '200px 1fr 80px 80px 80px', gap: 12, alignItems: 'center', padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
          <Text size={14} lh={1.2} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ptitle(productById.get(r.id))}</Text>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ height: 12, width: `${(r.opens / max) * 100}%`, minWidth: r.opens ? 2 : 0, background: C.ch, borderRadius: '0 4px 4px 0' }} />
            <Data color={C.ch} size={12}>{n(r.opens)}</Data>
          </div>
          {[r.deeper, r.sends, r.claims].map((v, i) => <Data key={i} color={C.ch} size={12} style={{ textAlign: 'right' }}>{n(v)}</Data>)}
        </div>
      ))}
    </div>
  );
}

// Sequential, one hue (orange), light → dark; empty cells stay the surface tint.
function Heat({ cells }) {
  const m = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.n]));
  const max = Math.max(1, ...cells.map((c) => c.n));
  const ramp = ['#F4F0EB', '#FBDCC8', '#F8B98F', '#F49257', '#E8671F', '#B84A0E'];
  const color = (v) => (v ? ramp[Math.min(5, 1 + Math.floor((v / max) * 4.999))] : ramp[0]);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `40px repeat(${HOURS.length}, 1fr)`, gap: 2 }}>
      <div />
      {HOURS.map((h) => <Data key={h} size={9} style={{ textAlign: 'center' }}>{h % 2 ? '' : hourLabel(h)}</Data>)}
      {DAYS.map((d, i) => (
        <React.Fragment key={d}>
          <Data size={10} style={{ alignSelf: 'center' }}>{d}</Data>
          {HOURS.map((h) => { const v = m.get(`${i + 1}-${h}`) || 0; return <div key={h} title={`${d} ${hourLabel(h)}m: ${v} visit${v === 1 ? '' : 's'}`} style={{ height: 24, background: color(v), borderRadius: 2 }} />; })}
        </React.Fragment>
      ))}
      <div />
      <div style={{ gridColumn: `2 / span ${HOURS.length}`, display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <Data size={9}>Fewer</Data>{ramp.slice(1).map((c) => <span key={c} style={{ width: 16, height: 10, background: c, borderRadius: 2 }} />)}<Data size={9}>More</Data>
      </div>
    </div>
  );
}
