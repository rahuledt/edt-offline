// The promoter's own space on the store tablet (after their PIN):
// sales against target, past months, monthly attendance, leave / week off,
// and the end-of-day report (units per product, interactions, competitor notes).
import React, { useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Minus, Pencil, Plus } from 'lucide-react';
import { C, MONO, SANS, Eyebrow, Data, Display, Text, Btn, Img } from '../../ui/kit.jsx';
import { usePortrait } from './chrome.jsx';
import { formatPrice, sized } from '../../lib/displayDefaults.js';

const PANEL = '#1E1E1C'; const EDGE = '#2E2E2B';
const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—');
const monthName = (m, long) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: long ? 'long' : 'short', year: 'numeric' });
const dayName = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const shiftMonth = (m, n) => { const d = new Date(`${m}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const num = (v) => Number(v || 0).toLocaleString('en-IN');
const field = { ...SANS, background: PANEL, border: `1px solid ${EDGE}`, color: C.wh, fontSize: 17, padding: '12px 14px', outline: 'none', borderRadius: 0, width: '100%', boxSizing: 'border-box' };

// Progress against the monthly target (units or rupees).
function Target({ target, units, value, extra = 0, extraValue = 0 }) {
  if (!target) return <Data color={C.muteD} size={11}>No target set yet — your manager sets it in the dashboard</Data>;
  const isValue = target.type === 'value';
  const got = isValue ? value + extraValue : units + extra;
  const pct = Math.min(100, Math.round((got / target.value) * 100));
  const left = Math.max(0, target.value - got);
  const show = (v) => (isValue ? formatPrice(v) : num(v));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <span style={{ ...SANS, fontWeight: 300, fontSize: 44, letterSpacing: '-0.04em', lineHeight: 1 }}>{show(got)}</span>
        <Text size={17} color={C.dune} lh={1}>{`of ${show(target.value)}${isValue ? '' : ' units'}`}</Text>
        <Data color={pct >= 100 ? C.lime : C.dune} size={12} style={{ marginLeft: 'auto' }}>{`${pct}%`}</Data>
      </div>
      <div style={{ height: 8, background: '#3A3A36' }}><div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? C.lime : C.or, transition: 'width .4s' }} /></div>
      <Data color={C.dune} size={11}>{left ? `${show(left)}${isValue ? '' : ' more'} to reach this month’s target` : 'Target reached this month'}</Data>
    </div>
  );
}

// ---------- end-of-day report ----------
export function DayReport({ me, title, onSave }) {
  const V = usePortrait(); // upright: one column that scrolls, with Save always at the bottom
  const old = me.today.report;
  const [qty, setQty] = useState(() => Object.fromEntries((old?.sales || []).map((s) => [s.productId, s.qty])));
  const [people, setPeople] = useState(old ? String(old.interactions) : '');
  const [competitor, setCompetitor] = useState(old?.competitor_notes || '');
  const [notes, setNotes] = useState(old?.notes || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const bump = (id, d) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(500, (q[id] || 0) + d)) }));
  const units = Object.values(qty).reduce((a, b) => a + b, 0);
  const value = me.products.reduce((a, p) => a + (qty[p.id] || 0) * (p.price || 0), 0);
  // the month so far without today's saved report, so the bar moves as they type
  const baseUnits = me.month.units - (old?.units || 0); const baseValue = me.month.value - Number(old?.value || 0);
  const save = async () => {
    setBusy(true); setErr('');
    try { await onSave({ sales: Object.entries(qty).filter(([, n]) => n > 0).map(([productId, n]) => ({ productId, qty: n })), interactions: Number(people) || 0, competitor, notes }); } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <div className="edt-in" style={{ position: 'absolute', left: 32, right: 32, top: 84, bottom: 24, display: 'flex', ...(V ? { flexDirection: 'column', gap: 20, overflowY: 'auto' } : { gap: 28 }) }}>
      <div style={{ flex: V ? 'none' : '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Eyebrow color={C.lime}>{`Today’s report · ${dayName(me.today.day)}`}</Eyebrow>
        <Display size={38} color={C.wh}>{title || 'Today’s sales.'}</Display>
        <Data color={C.dune} size={11}>How many of each did you sell today?</Data>
        <div className="edt-scroll" style={{ flex: 1, overflow: 'auto', borderTop: `1px solid ${EDGE}` }}>
          {me.products.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '9px 0', borderBottom: `1px solid ${EDGE}` }}>
              <div style={{ width: 44, height: 44, position: 'relative', background: '#F4EFE9', flex: 'none' }}>{p.image && <Img src={sized(p.image, 120)} fit="contain" style={{ position: 'absolute', inset: 3, background: 'transparent' }} />}</div>
              <div style={{ flex: 1, minWidth: 0 }}><Text size={17} color={C.wh} lh={1.2}>{p.title}</Text><Data color={C.muteD} size={11}>{formatPrice(p.price)}</Data></div>
              <button type="button" aria-label={`One less ${p.title}`} onClick={() => bump(p.id, -1)} disabled={!qty[p.id]} className="edt-press" style={{ ...step, opacity: qty[p.id] ? 1 : 0.35 }}><Minus size={20} /></button>
              <span style={{ ...SANS, width: 44, textAlign: 'center', fontSize: 26, fontWeight: 300, color: qty[p.id] ? C.lime : C.muteD }}>{qty[p.id] || 0}</span>
              <button type="button" aria-label={`One more ${p.title}`} onClick={() => bump(p.id, 1)} className="edt-press" style={step}><Plus size={20} /></button>
            </div>
          ))}
        </div>
      </div>
      <div style={{ width: V ? '100%' : 460, flex: 'none', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ background: PANEL, padding: 18 }}>
          <Data color={C.dune} size={11} style={{ marginBottom: 8 }}>{`Your target · ${monthName(me.month.key, true)}`}</Data>
          <Target target={me.promoter.target} units={baseUnits} value={baseValue} extra={units} extraValue={value} />
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Data color={C.dune} size={11}>People you spoke to today</Data>
          <input value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="0" style={{ ...field, width: 160, fontSize: 24 }} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Data color={C.dune} size={11}>Competitors — what did you see or hear?</Data>
          <textarea value={competitor} onChange={(e) => setCompetitor(e.target.value)} rows={3} maxLength={1500} placeholder="Their offers, prices, what customers compared us with, sales they made…" style={{ ...field, resize: 'none', lineHeight: 1.4 }} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Data color={C.dune} size={11}>Anything else (optional)</Data>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1500} placeholder="Stock, display, customer feedback…" style={{ ...field, resize: 'none', lineHeight: 1.4 }} />
        </label>
        {err && <Text size={14} color={C.or}>{err}</Text>}
        <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 14, ...(V ? { position: 'sticky', bottom: 0, background: C.ch, paddingTop: 12, zIndex: 1 } : null) }}>
          <Data color={C.dune} size={11} style={{ flex: 1 }}>{`${units} unit${units === 1 ? '' : 's'} · ${formatPrice(value) || '₹0'}`}</Data>
          <Btn kind="lime" h={60} icon={<Check size={18} />} onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save report'}</Btn>
        </div>
      </div>
    </div>
  );
}
const step = { width: 48, height: 48, display: 'grid', placeItems: 'center', background: PANEL, border: `1px solid ${EDGE}`, color: C.wh, cursor: 'pointer', flex: 'none' };

// ---------- dashboard ----------
export default function PromoterHome({ me, done, call, setMe, onReport }) {
  const V = usePortrait();
  const [tab, setTab] = useState('sales');
  const first = me.promoter.name.split(' ')[0];
  const pending = me.leaves.filter((l) => l.status === 'pending').length;
  return (
    <div className="edt-in" style={{ position: 'absolute', left: 32, right: 32, top: 84, bottom: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexDirection: V ? 'column' : 'row', alignItems: V ? 'stretch' : 'flex-end', gap: V ? 16 : 20 }}>
        <div style={{ flex: V ? 'none' : 1 }}>
          <Display size={40} color={C.wh}>{done ? (done.kind === 'in' ? `Good ${new Date().getHours() < 12 ? 'morning' : 'day'}, ${first}.` : `See you, ${first}.`) : `${first}’s dashboard`}</Display>
          <Data color={done?.late ? C.or : C.dune} size={12} style={{ marginTop: 6 }}>
            {done ? `${done.kind === 'in' ? 'Checked in' : 'Checked out'} at ${time(done.at)}${done.late ? ' · after shift start' : ''}`
              : me.today.in ? `In since ${time(me.today.firstIn)}` : me.today.lastOut ? `Checked out at ${time(me.today.lastOut)}` : 'Not checked in today'}
          </Data>
        </div>
        <div style={{ display: 'flex' }}>
          {[['sales', 'Sales'], ['attendance', 'Attendance'], ['off', pending ? `Time off · ${pending}` : 'Time off']].map(([id, l]) => (
            <button key={id} type="button" onClick={() => setTab(id)} style={{ ...MONO, flex: V ? '1 1 0' : 'none', height: 48, padding: V ? 0 : '0 20px', fontSize: 13, textTransform: 'uppercase', border: `1px solid ${tab === id ? C.wh : EDGE}`, background: tab === id ? C.wh : 'transparent', color: tab === id ? C.ch : C.wh, cursor: 'pointer', marginLeft: -1 }}>{l}</button>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        {tab === 'sales' && <Sales me={me} onReport={onReport} />}
        {tab === 'attendance' && <Attendance me={me} call={call} setMe={setMe} />}
        {tab === 'off' && <TimeOff me={me} call={call} setMe={setMe} />}
      </div>
    </div>
  );
}

function Stat({ k, v, sub }) {
  return <div style={{ flex: 1, background: PANEL, padding: '14px 16px' }}><Data color={C.dune} size={11}>{k}</Data><div style={{ ...SANS, fontWeight: 300, fontSize: 32, letterSpacing: '-0.03em', lineHeight: 1.15, color: C.wh }}>{v}</div>{sub && <Data color={C.muteD} size={11}>{sub}</Data>}</div>;
}

function Sales({ me, onReport }) {
  const V = usePortrait();
  const r = me.today.report; const m = me.month;
  const isThis = m.key === me.today.day.slice(0, 7);
  return (
    <div style={{ height: '100%', display: 'flex', ...(V ? { flexDirection: 'column', overflowY: 'auto' } : null), gap: V ? 14 : 20 }}>
      <div style={{ flex: V ? 'none' : '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ background: PANEL, padding: 20 }}>
          <Data color={C.dune} size={11} style={{ marginBottom: 10 }}>{`Your target · ${monthName(m.key, true)}`}</Data>
          <Target target={me.promoter.target} units={m.units} value={m.value} />
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Stat k="Units this month" v={num(m.units)} sub={formatPrice(m.value) || '₹0'} />
          <Stat k="People spoken to" v={num(m.interactions)} sub={`${m.days} day${m.days === 1 ? '' : 's'} reported`} />
          <Stat k="All time" v={num(me.total.units)} sub={formatPrice(me.total.value) || '₹0'} />
        </div>
        <div style={{ background: PANEL, padding: 18, display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ flex: 1 }}>
            <Data color={C.dune} size={11}>Today’s report</Data>
            <Text size={17} color={C.wh} lh={1.3}>{r ? `${r.units} unit${r.units === 1 ? '' : 's'} · ${r.interactions} people${r.competitor_notes ? ' · competitor notes added' : ''}` : 'Not filled in yet'}</Text>
          </div>
          {isThis && <Btn kind={r ? 'ondark' : 'lime'} h={48} icon={<Pencil size={16} />} onClick={onReport}>{r ? 'Edit' : 'Fill in'}</Btn>}
        </div>
        <div className="edt-scroll" style={{ flex: 1, overflow: 'auto' }}>
          <Data color={C.dune} size={11} style={{ marginBottom: 6 }}>Sold this month, by product</Data>
          {m.byProduct.length ? m.byProduct.map((p) => (
            <div key={p.productId} style={{ display: 'flex', gap: 12, padding: '8px 0', borderTop: `1px solid ${EDGE}` }}>
              <Text size={16} color={C.wh} style={{ flex: 1 }}>{p.title}</Text><Data color={C.wh} size={13}>{num(p.qty)}</Data><Data color={C.muteD} size={12} style={{ width: 96, textAlign: 'right' }}>{formatPrice(p.value)}</Data>
            </div>
          )) : <Text size={14} color={C.muteD}>Nothing reported this month yet.</Text>}
        </div>
      </div>
      <div style={{ width: V ? 'auto' : 400, flex: 'none', background: PANEL, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Data color={C.dune} size={11}>Month by month</Data>
        <div className="edt-scroll" style={{ flex: 1, overflow: 'auto' }}>
          {me.history.length ? me.history.map((h) => (
            <div key={h.month} style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '10px 0', borderTop: `1px solid ${EDGE}` }}>
              <Text size={16} color={C.wh} style={{ flex: 1 }}>{monthName(h.month)}</Text>
              <Data color={C.wh} size={13}>{`${num(h.units)} units`}</Data>
              <Data color={C.muteD} size={12} style={{ width: 96, textAlign: 'right' }}>{formatPrice(h.value) || '₹0'}</Data>
            </div>
          )) : <Text size={14} color={C.muteD}>Your past months will show here once you’ve saved a report.</Text>}
        </div>
        <div style={{ borderTop: `1px solid ${C.wh}`, paddingTop: 10, display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <Text size={16} color={C.wh} style={{ flex: 1 }}>Total so far</Text>
          <Data color={C.lime} size={13}>{`${num(me.total.units)} units`}</Data>
          <Data color={C.dune} size={12} style={{ width: 96, textAlign: 'right' }}>{formatPrice(me.total.value) || '₹0'}</Data>
        </div>
      </div>
    </div>
  );
}

// Month calendar. Status is never colour alone: each day also carries a short label.
const STATUS = {
  present: ['Present', C.lime], late: ['Late', C.or], weekoff: ['Week off', '#8FB4FF'], leave: ['Leave', '#C9A6FF'], absent: ['Absent', '#6B645D'], pending: ['Asked', C.dune],
};
function Attendance({ me, call, setMe }) {
  const V = usePortrait(); // upright: calendar on top, totals under it
  const m = me.month.key; const today = me.today.day;
  const [busy, setBusy] = useState(false);
  const go = async (n) => { setBusy(true); try { setMe(await call('me', { month: shiftMonth(m, n) })); } finally { setBusy(false); } };
  const cells = useMemo(() => {
    const att = new Map(me.month.attendance.map((a) => [a.day, a]));
    const off = (d, st) => me.leaves.find((l) => l.status === st && l.from_date <= d && l.to_date >= d);
    const first = new Date(`${m}-01T12:00:00Z`); const lead = (first.getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const out = Array.from({ length: lead }, () => null);
    for (let k = 1; k <= count; k += 1) {
      const d = `${m}-${String(k).padStart(2, '0')}`; const a = att.get(d); const ok = off(d, 'approved'); const ask = off(d, 'pending');
      let status = null;
      if (a?.in) status = a.late ? 'late' : 'present';
      else if (ok) status = ok.kind;
      else if (ask) status = 'pending';
      else if (d < today) status = 'absent';
      out.push({ d, k, a, status });
    }
    return out;
  }, [me, m, today]);
  const tally = (s) => cells.filter((c) => c?.status === s).length;
  const hours = Math.round(me.month.attendance.reduce((n, a) => n + a.minutes, 0) / 60);
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: V ? 'column' : 'row', gap: V ? 16 : 20 }}>
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10, opacity: busy ? 0.5 : 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" aria-label="Previous month" onClick={() => go(-1)} style={step}><ChevronLeft size={20} /></button>
          <Text size={22} color={C.wh} style={{ width: 220, textAlign: 'center' }}>{monthName(m, true)}</Text>
          <button type="button" aria-label="Next month" onClick={() => go(1)} disabled={m >= today.slice(0, 7)} style={{ ...step, opacity: m >= today.slice(0, 7) ? 0.3 : 1 }}><ChevronRight size={20} /></button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <Data key={d} color={C.muteD} size={11}>{d}</Data>)}</div>
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gridAutoRows: '1fr', gap: 4 }}>
          {cells.map((c, i) => (c ? (
            <div key={c.d} style={{ background: PANEL, padding: '6px 8px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderLeft: `3px solid ${c.status ? STATUS[c.status][1] : 'transparent'}`, outline: c.d === today ? `1px solid ${C.wh}` : 'none' }}>
              <Text size={15} color={c.status === 'absent' ? C.muteD : C.wh} lh={1}>{c.k}</Text>
              <div>
                {c.status && <Data color={STATUS[c.status][1]} size={11} style={{ display: 'block' }}>{STATUS[c.status][0]}</Data>}
                {c.a?.in && <Data color={C.muteD} size={11} style={{ display: 'block', whiteSpace: V ? 'normal' : 'nowrap' }}>{`${time(c.a.in).replace(' ', '')}${c.a.out ? `–${time(c.a.out).replace(' ', '')}` : ''}`}</Data>}
              </div>
            </div>
          ) : <span key={`x${i}`} />))}
        </div>
      </div>
      <div style={V ? { flex: 'none', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 } : { width: 260, flex: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {[['present', tally('present') + tally('late'), 'Days present'], ['late', tally('late'), 'Of those, late'], ['weekoff', tally('weekoff'), 'Week offs'], ['leave', tally('leave'), 'Leave days'], ['absent', tally('absent'), 'Absent']].map(([s, n, l]) => (
          <div key={s} style={{ background: PANEL, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, borderLeft: `3px solid ${STATUS[s][1]}` }}>
            <Text size={15} color={C.wh} style={{ flex: 1 }}>{l}</Text><span style={{ ...SANS, fontSize: 24, fontWeight: 300 }}>{n}</span>
          </div>
        ))}
        <div style={{ background: PANEL, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}><Text size={15} color={C.wh} style={{ flex: 1 }}>Hours in store</Text><span style={{ ...SANS, fontSize: 24, fontWeight: 300 }}>{hours}</span></div>
        {me.promoter.shiftStart && <Data color={C.muteD} size={11} style={{ marginTop: 4, gridColumn: V ? '1 / -1' : undefined }}>{`Shift starts ${me.promoter.shiftStart} · late after 10 minutes`}</Data>}
      </div>
    </div>
  );
}

const LEAVE_STATUS = { pending: ['Waiting for approval', C.dune], approved: ['Approved', C.lime], rejected: ['Not approved', C.or] };
function TimeOff({ me, call, setMe }) {
  const V = usePortrait();
  const [form, setForm] = useState(null); // 'leave' | 'weekoff'
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const open = (k) => { setForm(k); setFrom(''); setTo(''); setReason(''); setErr(''); };
  const send = async (body) => { setBusy(true); setErr(''); try { setMe(await call('leave', body)); setForm(null); } catch (e) { setErr(e.message); } setBusy(false); };
  const range = (l) => (l.from_date === l.to_date ? dayName(l.from_date) : `${dayName(l.from_date)} – ${dayName(l.to_date)}`);
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: V ? 'column' : 'row', gap: V ? 28 : 20 }}>
      <div style={{ width: V ? 'auto' : 440, flex: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {!form && (
          <>
            <button type="button" className="edt-press" onClick={() => open('weekoff')} style={pick}><CalendarDays size={24} /><div><Text size={22} color={C.wh} lh={1.15}>Add my week off</Text><Data color={C.muteD} size={11}>One day off in each week (Mon–Sun) — pick the day</Data></div></button>
            <button type="button" className="edt-press" onClick={() => open('leave')} style={pick}><CalendarDays size={24} /><div><Text size={22} color={C.wh} lh={1.15}>Apply for leave</Text><Data color={C.muteD} size={11}>One or more days, with a reason</Data></div></button>
            <Text size={13} color={C.muteD} lh={1.45}>Your manager approves these from the dashboard. You’ll see the answer here.</Text>
          </>
        )}
        {form && (
          <div style={{ background: PANEL, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Text size={24} color={C.wh}>{form === 'weekoff' ? 'My week off' : 'Leave'}</Text>
            <div style={{ display: 'flex', gap: 12 }}>
              <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}><Data color={C.dune} size={11}>{form === 'weekoff' ? 'Which day' : 'From'}</Data><input type="date" value={from} min={me.today.day} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); }} style={{ ...field, colorScheme: 'dark' }} /></label>
              {form === 'leave' && <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}><Data color={C.dune} size={11}>To</Data><input type="date" value={to} min={from || me.today.day} onChange={(e) => setTo(e.target.value)} style={{ ...field, colorScheme: 'dark' }} /></label>}
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><Data color={C.dune} size={11}>{form === 'weekoff' ? 'Note (optional)' : 'Reason'}</Data><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} style={{ ...field, resize: 'none', lineHeight: 1.4 }} /></label>
            {err && <Text size={14} color={C.or}>{err}</Text>}
            <div style={{ display: 'flex', gap: 10 }}>
              <Btn kind="ondark" h={52} onClick={() => setForm(null)}>Cancel</Btn>
              <Btn kind="lime" h={52} style={{ flex: 1 }} disabled={busy || !from || (form === 'leave' && !reason.trim())} onClick={() => send({ kind: form, from, to: form === 'weekoff' ? from : to, reason })}>{busy ? 'Sending…' : 'Send for approval'}</Btn>
            </div>
          </div>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Data color={C.dune} size={11}>My requests</Data>
        <div className="edt-scroll" style={{ flex: 1, overflow: 'auto' }}>
          {me.leaves.length ? me.leaves.map((l) => (
            <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', borderTop: `1px solid ${EDGE}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Text size={17} color={C.wh} lh={1.25}>{`${l.kind === 'weekoff' ? 'Week off' : 'Leave'} · ${range(l)}`}</Text>
                {(l.reason || l.decision_note) && <Data color={C.muteD} size={11}>{[l.reason, l.decision_note && `Manager: ${l.decision_note}`].filter(Boolean).join(' · ')}</Data>}
              </div>
              <Data color={LEAVE_STATUS[l.status][1]} size={11}>{LEAVE_STATUS[l.status][0]}</Data>
              {l.status === 'pending' && <Btn kind="ondark" h={40} disabled={busy} onClick={() => send({ cancelId: l.id })}>Cancel</Btn>}
            </div>
          )) : <Text size={14} color={C.muteD}>No requests yet.</Text>}
        </div>
      </div>
    </div>
  );
}
const pick = { display: 'flex', alignItems: 'center', gap: 16, padding: 22, background: PANEL, border: `1px solid ${EDGE}`, color: C.wh, cursor: 'pointer', textAlign: 'left' };
