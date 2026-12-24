// Team — brand store promoters: selfie check-ins, daily sales reports and
// targets, leave / week-off approvals, store transfers (kept out of the main
// menu; open it from the bottom of the sidebar or /#team).
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Download, ArrowRight, MapPin, Check, X, Smartphone, Target as TargetIcon } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Toggle, Dot } from '../ui/kit.jsx';
import { PageHead, Field, Input, Select, Sheet, Notice, Empty, Segmented } from './dui.jsx';
import { adminApi, must } from './api.js';
import { storeLine } from '../lib/stores.js';
import { formatPrice } from '../lib/displayDefaults.js';

const IST = 330 * 60000;
const istDay = (d) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const dayRange = (day) => { const start = new Date(`${day}T00:00:00Z`).getTime() - IST; return [new Date(start).toISOString(), new Date(start + 864e5).toISOString()]; };
const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');
const mins = (iso) => { const d = new Date(Date.parse(iso) + IST); return d.getUTCHours() * 60 + d.getUTCMinutes(); };

// Two stores can share a name, so the city always goes with it.
const storeLabel = (stores, id) => storeLine(stores.find((x) => x.id === id));

export default function Team({ data }) {
  const [view, setView] = useState('day');
  const [linkCopied, setLinkCopied] = useState(false);
  const [day, setDay] = useState(istDay(new Date()));
  const [store, setStore] = useState('all');
  const [people, setPeople] = useState(null);
  const [rows, setRows] = useState([]);
  const [urls, setUrls] = useState({});
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState(null);
  const [leaves, setLeaves] = useState([]);
  const loadLeaves = () => supabase.from('leave_requests').select('*').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(300).then((r) => { try { setLeaves(must(r)); } catch (e) { setErr(e.message); } });
  useEffect(() => { loadLeaves(); }, []);
  const pending = leaves.filter((l) => l.status === 'pending').length;
  const offOn = (pid, d) => leaves.find((l) => l.promoter_id === pid && l.status === 'approved' && l.from_date <= d && l.to_date >= d);

  const loadPeople = () => supabase.from('promoters').select('*').order('name').then((r) => { try { setPeople(must(r)); } catch (e) { setErr(e.message); } });
  useEffect(() => { loadPeople(); }, []);
  useEffect(() => {
    const [a, b] = dayRange(day);
    supabase.from('attendance').select('*').gte('created_at', a).lt('created_at', b).order('created_at').then(async (r) => {
      try {
        const list = must(r); setRows(list);
        const paths = list.map((x) => x.photo_path).filter(Boolean);
        if (paths.length) {
          const { data: signed } = await supabase.storage.from('attendance').createSignedUrls(paths, 3600);
          setUrls(Object.fromEntries((signed || []).map((s) => [s.path, s.signedUrl])));
        } else setUrls({});
      } catch (e) { setErr(e.message); }
    });
  }, [day]);

  const storeName = (id) => storeLabel(data.stores, id) || 'Not at a store yet';
  const shown = (people || []).filter((p) => p.active && (store === 'all' || p.store_id === store));
  const byPerson = useMemo(() => { const m = new Map(); for (const r of rows) m.set(r.promoter_id, [...(m.get(r.promoter_id) || []), r]); return m; }, [rows]);
  const shiftDay = (n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); setDay(d.toISOString().slice(0, 10)); };
  const isToday = day === istDay(new Date());

  const summary = shown.map((p) => {
    const list = byPerson.get(p.id) || [];
    const ins = list.filter((r) => r.kind === 'in'); const outs = list.filter((r) => r.kind === 'out');
    const first = ins[0]; const last = outs[outs.length - 1];
    let worked = 0; let open = null;
    for (const r of list) { if (r.kind === 'in') open = r; else if (open) { worked += Date.parse(r.created_at) - Date.parse(open.created_at); open = null; } }
    if (open && isToday) worked += Date.now() - Date.parse(open.created_at);
    const late = first && p.shift_start ? mins(first.created_at) > Number(p.shift_start.slice(0, 2)) * 60 + Number(p.shift_start.slice(3)) + 10 : false;
    return { p, first, last, worked, late, inNow: list[list.length - 1]?.kind === 'in', off: offOn(p.id, day) };
  });
  const present = summary.filter((s) => s.first).length;

  const exportMonth = async () => {
    const month = day.slice(0, 7);
    const [a] = dayRange(`${month}-01`); const end = new Date(`${month}-01T00:00:00Z`); end.setUTCMonth(end.getUTCMonth() + 1);
    const list = must(await supabase.from('attendance').select('promoter_id, kind, created_at, store_id').gte('created_at', a).lt('created_at', new Date(end.getTime() - IST).toISOString()).order('created_at'));
    const name = new Map((people || []).map((p) => [p.id, p.name]));
    const lines = [['Date', 'Promoter', 'Store', 'Check', 'Time'], ...list.map((r) => [istDay(new Date(r.created_at)), name.get(r.promoter_id) || '', storeName(r.store_id), r.kind === 'in' ? 'In' : 'Out', hm(r.created_at)])];
    const csv = lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); el.download = `edt-attendance-${month}.csv`; el.click();
  };

  const Thumb = ({ r }) => (r?.photo_path && urls[r.photo_path]
    ? <button type="button" onClick={() => setPhoto(urls[r.photo_path])} style={{ width: 40, height: 40, padding: 0, border: 0, borderRadius: '50%', overflow: 'hidden', cursor: 'pointer', flex: 'none' }}><img src={urls[r.photo_path]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></button>
    : <span style={{ width: 40, height: 40, borderRadius: '50%', background: C.star, flex: 'none' }} />);

  const copyLink = async () => {
    const url = `${window.location.origin}/promoter`;
    try { await navigator.clipboard.writeText(url); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2500); } catch { window.prompt('Promoter phone link', url); }
  };
  return (
    <>
      <PageHead eyebrow="Promoter attendance · selfie check-in on the store tablet or phone" title="Team"
        actions={<><Btn kind="light" h={44} icon={linkCopied ? <Check size={16} /> : <Smartphone size={16} />} title="Promoters sign in at this link with their mobile number and PIN" onClick={copyLink}>{linkCopied ? 'Link copied' : 'Phone link'}</Btn><Btn kind="light" h={44} icon={<Download size={16} />} onClick={exportMonth}>Month CSV</Btn><Btn kind="dark" h={44} icon={<Plus size={16} />} onClick={() => setEdit({})}>Add promoter</Btn></>} />
      {err && <Notice tone="error">{err}</Notice>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <Segmented value={view} onChange={setView} options={[['day', 'Attendance'], ['logins', 'Sign-ins'], ['sales', 'Sales'], ['off', pending ? `Time off · ${pending}` : 'Time off'], ['people', 'Promoters']]} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Chip on={store === 'all'} onClick={() => setStore('all')}>All stores</Chip>
          {data.stores.map((s) => <Chip key={s.id} on={store === s.id} onClick={() => setStore(s.id)}>{storeLabel(data.stores, s.id)}</Chip>)}
        </div>
      </div>

      {view === 'day' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Btn kind="light" h={40} icon={<ChevronLeft size={16} />} title="Previous day" onClick={() => shiftDay(-1)} />
            <Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ width: 170 }} />
            <Btn kind="light" h={40} icon={<ChevronRight size={16} />} title="Next day" onClick={() => shiftDay(1)} disabled={isToday} />
            <Text size={14} color={C.clay}>{`${present} of ${shown.length} checked in`}</Text>
          </div>
          {people && !shown.length ? (
            <Empty title="No promoters yet." action={<Btn kind="dark" h={44} onClick={() => setEdit({})}>Add promoter</Btn>}>
              Add each brand store promoter with a 4-digit PIN. On the store tablet they long-press the EDT logo for 2 seconds, sign in with their mobile number and PIN, and take a selfie to check in or out.
            </Empty>
          ) : (
            <div>
              {summary.map(({ p, first, last, worked, late, inNow, off }) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 180px', minWidth: 0 }}><Text size={15} weight={500} lh={1.2}>{p.name}</Text><Data size={10}>{[storeName(p.store_id), p.shift_start ? `Shift ${p.shift_start}` : null].filter(Boolean).join(' · ')}</Data></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: 170 }}><Thumb r={first} /><div><Data size={10}>{first && !first.device_id ? 'In · phone' : 'In'}</Data><Text size={14} lh={1.2}>{hm(first?.created_at)}</Text></div></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: 170 }}><Thumb r={last} /><div><Data size={10}>{last && !last.device_id ? 'Out · phone' : 'Out'}</Data><Text size={14} lh={1.2}>{hm(last?.created_at)}</Text></div></div>
                  <Data color={C.ch} size={12} style={{ width: 80 }}>{worked ? `${Math.floor(worked / 36e5)}h ${Math.round((worked % 36e5) / 6e4)}m` : '—'}</Data>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, width: 120 }}>
                    <Dot color={!first ? '#C9C2BA' : late ? C.or : C.ok} />
                    <Data color={C.ch} size={11}>{!first ? (off ? (off.kind === 'weekoff' ? 'Week off' : 'On leave') : 'Absent') : inNow && isToday ? (late ? 'In · late' : 'In') : late ? 'Late' : 'Done'}</Data>
                  </span>
                  {first?.lat != null
                    ? <a href={`https://www.google.com/maps?q=${first.lat},${first.lng}`} target="_blank" rel="noreferrer" title={first.device_id ? 'Where the tablet was at check-in' : 'Where the phone was at check-in'} style={{ display: 'flex', alignItems: 'center', gap: 4, color: C.ch, width: 110 }}><MapPin size={14} /><Data color={C.ch} size={10}>{first.accuracy_m ? `Map · ±${first.accuracy_m} m` : 'Map'}</Data></a>
                    : <Data size={10} style={{ width: 110 }}>{first ? 'No location' : ''}</Data>}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {view === 'logins' && <LoginsView data={data} people={people || []} store={store} storeName={storeName} day={day} setDay={setDay} />}
      {view === 'sales' && <SalesView people={people || []} store={store} storeName={storeName} />}
      {view === 'off' && <TimeOffView leaves={leaves} people={people || []} store={store} storeName={storeName} reload={loadLeaves} />}

      {view === 'people' && (
        <div>
          {(people || []).filter((p) => store === 'all' || p.store_id === store).map((p) => (
            <div key={p.id} onClick={() => setEdit(p)} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: `1px solid ${C.line}`, cursor: 'pointer', opacity: p.active ? 1 : 0.5 }}>
              <div style={{ flex: 1 }}><Text size={15} weight={500} lh={1.2}>{p.name}</Text><Data size={10}>{[storeName(p.store_id), p.phone, p.shift_start ? `Shift ${p.shift_start}` : null, p.target_value ? `Target ${p.target_type === 'value' ? formatPrice(p.target_value) : `${Number(p.target_value)} units`} / month` : 'No target', p.active ? null : 'Inactive'].filter(Boolean).join(' · ')}</Data></div>
              <ArrowRight size={16} />
            </div>
          ))}
        </div>
      )}

      {view === 'people' && <Transfers people={people || []} store={store} storeName={storeName} />}
      {edit && <PromoterSheet p={edit} stores={data.stores} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); loadPeople(); }} />}
      {photo && (
        <div onClick={() => setPhoto(null)} style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(19,19,19,.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out' }}>
          <img src={photo} alt="Check-in selfie" style={{ maxWidth: '80vw', maxHeight: '80vh' }} />
        </div>
      )}
    </>
  );
}

function PromoterSheet({ p, stores, onClose, onSaved }) {
  const [f, setF] = useState({ name: p.name || '', phone: p.phone || '', storeId: p.store_id || '', shiftStart: p.shift_start || '10:00', pin: '', active: p.active !== false, targetType: p.target_type || 'units', targetValue: p.target_value ?? '', transferNote: '' });
  const [moves, setMoves] = useState([]);
  useEffect(() => { if (p.id) supabase.from('promoter_transfers').select('*').eq('promoter_id', p.id).order('created_at', { ascending: false }).then((r) => setMoves(r.data || [])); }, [p.id]);
  const sName = (id) => storeLabel(stores, id) || 'No store yet';
  const moving = Boolean(p.id) && (p.store_id || '') !== (f.storeId || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true); setErr('');
    try { await adminApi('savePromoter', { id: p.id, ...f }); onSaved(); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Sheet title={p.id ? p.name : 'New promoter'} eyebrow="Team" onClose={onClose} width={560}
      footer={<Btn kind="dark" onClick={save} disabled={busy || !f.name.trim() || f.phone.replace(/\D/g, '').length < 10 || (!p.id && f.pin.length !== 4)}>{busy ? 'Saving…' : 'Save'}</Btn>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="Name"><Input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Mobile" hint="They sign in with this number and their PIN, on any store tablet and on their phone at store.edtlife.com/promoter."><Input value={f.phone} onChange={set('phone')} inputMode="tel" /></Field>
        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Current store" hint="Changes by itself when they sign in at another store." style={{ flex: 1 }}><Select value={f.storeId} onChange={set('storeId')}><option value="">Set at first sign-in</option>{stores.map((s) => <option key={s.id} value={s.id}>{storeLabel(stores, s.id)}</option>)}</Select></Field>
          <Field label="Shift starts" style={{ width: 150 }}><Input type="time" value={f.shiftStart} onChange={set('shiftStart')} /></Field>
        </div>
        {moving && <Field label={`Moving from ${sName(p.store_id)} to ${sName(f.storeId)}`} hint="Saved in this promoter’s transfer history. Their sales and attendance stay with them."><Input value={f.transferNote} onChange={set('transferNote')} placeholder="Reason (optional)" /></Field>}
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
          <Field label="Default monthly target" hint="Used for any month that has no target of its own (set those below)." style={{ flex: 1 }}><Input type="number" min="0" value={f.targetValue} onChange={set('targetValue')} placeholder={f.targetType === 'value' ? 'e.g. 500000' : 'e.g. 40'} /></Field>
          <div style={{ paddingBottom: 22 }}><Segmented value={f.targetType} onChange={(v) => setF((x) => ({ ...x, targetType: v }))} options={[['units', 'Units'], ['value', '₹ value']]} /></div>
        </div>
        {p.id && <MonthTargets promoterId={p.id} />}
        <Field label={p.id ? 'New PIN (leave empty to keep)' : 'PIN'} hint="4 digits. They type it after their mobile number to sign in."><Input value={f.pin} onChange={(e) => setF((x) => ({ ...x, pin: e.target.value.replace(/\D/g, '').slice(0, 4) }))} inputMode="numeric" placeholder="••••" style={{ letterSpacing: '0.3em', width: 140 }} /></Field>
        {p.id && <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><div style={{ flex: 1 }}><Text size={15}>Active</Text><Data size={10}>Inactive promoters can’t sign in</Data></div><Toggle on={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active" /></div>}
        {moves.length > 0 && (
          <Field label="Store history">
            <div>{moves.map((m) => (
              <div key={m.id} style={{ display: 'flex', gap: 12, padding: '8px 0', borderTop: `1px solid ${C.line}`, alignItems: 'baseline' }}>
                <Data size={10} style={{ width: 90 }}>{new Date(m.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Data>
                <Text size={14} style={{ flex: 1 }}>{m.from_store_id || m.note !== 'Joined' ? `${sName(m.from_store_id)} → ${sName(m.to_store_id)}` : `Joined at ${sName(m.to_store_id)}`}</Text>
                <Data size={10}>{[m.note !== 'Joined' ? m.note : null, m.moved_by].filter(Boolean).join(' · ')}</Data>
              </div>
            ))}</div>
          </Field>
        )}
        {err && <Notice tone="error">{err}</Notice>}
        <Text size={12} color={C.clay}>Check-in selfies are private (only staff in this dashboard can see them) and deleted after 60 days; the times are kept.</Text>
      </div>
    </Sheet>
  );
}

// ---------- Sales: daily reports the promoters fill in at check-out ----------
const csvOut = (name, lines) => { const csv = lines.map((l) => l.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); el.download = name; el.click(); };
const dShort = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const th = { fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, fontWeight: 500, color: C.clay, textTransform: 'uppercase', padding: '0 0 8px', textAlign: 'left' };

function SalesView({ people, store, storeName }) {
  const [month, setMonth] = useState(istDay(new Date()).slice(0, 7));
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [onlyComp, setOnlyComp] = useState(false);
  useEffect(() => {
    setRows(null);
    const end = new Date(`${month}-01T12:00:00Z`); end.setUTCMonth(end.getUTCMonth() + 1);
    supabase.from('daily_reports').select('*').gte('day', `${month}-01`).lt('day', `${end.toISOString().slice(0, 7)}-01`).order('day', { ascending: false }).then((r) => { try { setRows(must(r)); } catch (e) { setErr(e.message); } });
  }, [month]);
  const pById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const list = (rows || []).filter((r) => store === 'all' || r.store_id === store);
  const perPerson = useMemo(() => {
    const m = new Map();
    for (const r of list) { const x = m.get(r.promoter_id) || { id: r.promoter_id, units: 0, value: 0, interactions: 0, days: 0 }; x.units += r.units; x.value += Number(r.value); x.interactions += r.interactions; x.days += 1; m.set(r.promoter_id, x); }
    for (const p of people) if (p.active && (store === 'all' || p.store_id === store) && !m.has(p.id)) m.set(p.id, { id: p.id, units: 0, value: 0, interactions: 0, days: 0 });
    return [...m.values()].sort((a, b) => b.units - a.units);
  }, [list, people, store]);
  const perProduct = useMemo(() => {
    const m = new Map();
    for (const r of list) for (const s of r.sales || []) { const x = m.get(s.productId) || { title: s.title, qty: 0, value: 0 }; x.qty += s.qty; x.value += s.qty * (s.price || 0); m.set(s.productId, x); }
    return [...m.values()].sort((a, b) => b.qty - a.qty);
  }, [list]);
  const tot = list.reduce((a, r) => ({ units: a.units + r.units, value: a.value + Number(r.value), interactions: a.interactions + r.interactions }), { units: 0, value: 0, interactions: 0 });
  const maxQty = Math.max(1, ...perProduct.map((p) => p.qty));
  // This month's target per promoter: the month's own target, else their default.
  const [mTargets, setMTargets] = useState([]);
  const [setting, setSetting] = useState(false);
  const loadTargets = () => supabase.from('promoter_targets').select('*').eq('month', month).then((r) => setMTargets(r.data || []));
  useEffect(() => { loadTargets(); }, [month]); // eslint-disable-line react-hooks/exhaustive-deps
  const targetOf = (id) => { const t = mTargets.find((x) => x.promoter_id === id); const p = pById.get(id); return t ? { type: t.target_type, value: Number(t.target_value) } : p?.target_value ? { type: p.target_type, value: Number(p.target_value) } : null; };
  const without = people.filter((p) => p.active && (store === 'all' || p.store_id === store) && !targetOf(p.id));
  const pct = (x) => { const t = targetOf(x.id); return t ? Math.round(((t.type === 'value' ? x.value : x.units) / t.value) * 100) : null; };
  const exportCsv = () => csvOut(`edt-promoter-sales-${month}.csv`, [['Date', 'Promoter', 'Store', 'Units', 'Value', 'People spoken to', 'Products', 'Competitor notes', 'Other notes'],
    ...list.map((r) => [r.day, pById.get(r.promoter_id)?.name || '', storeName(r.store_id), r.units, r.value, r.interactions, (r.sales || []).map((s) => `${s.title} x${s.qty}`).join('; '), r.competitor_notes, r.notes])]);
  const shown = onlyComp ? list.filter((r) => r.competitor_notes) : list;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 180 }} />
        <Text size={14} color={C.clay} style={{ flex: 1 }}>{`${tot.units} units · ${formatPrice(tot.value) || '₹0'} · ${tot.interactions} people spoken to`}</Text>
        <Btn kind="dark" h={40} icon={<TargetIcon size={15} />} onClick={() => setSetting(true)}>Set targets</Btn>
        <Btn kind="light" h={40} icon={<Download size={15} />} onClick={exportCsv} disabled={!list.length}>Sales CSV</Btn>
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      {setting && <TargetsSheet month={month} people={people.filter((p) => p.active)} storeName={storeName} onClose={() => setSetting(false)} onSaved={() => { setSetting(false); loadTargets(); }} />}
      {rows && without.length > 0 && <Notice>{`No target this month for ${without.map((p) => p.name).join(', ')}. Press Set targets to add ${without.length === 1 ? 'one' : 'them'}.`}</Notice>}
      {!rows && !err && <Data>Loading…</Data>}
      {rows && (
        <>
          <section>
            <Text size={20} style={{ marginBottom: 10 }}>Promoters against target</Text>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Promoter', 'Units', 'Value', 'People', 'Days reported', 'Target', 'Reached'].map((h, i) => <th key={h} style={{ ...th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
              <tbody>{perPerson.map((x) => { const p = pById.get(x.id); const pc = pct(x); return (
                <tr key={x.id} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td style={{ padding: '10px 0' }}><Text size={15} weight={500} lh={1.2}>{p?.name || 'Removed'}</Text><Data size={10}>{storeName(p?.store_id)}</Data></td>
                  {[x.units, formatPrice(x.value) || '₹0', x.interactions, x.days, targetOf(x.id) ? (targetOf(x.id).type === 'value' ? formatPrice(targetOf(x.id).value) : `${targetOf(x.id).value} units`) : '—'].map((v, i) => <td key={i} style={{ textAlign: 'right' }}><Data color={C.ch} size={13}>{v}</Data></td>)}
                  <td style={{ textAlign: 'right', width: 150 }}>{pc == null ? <Data size={11}>—</Data> : (
                    <div title={`${pc}% of target`} style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
                      <div style={{ width: 80, height: 8, background: C.star }}><div style={{ width: `${Math.min(100, pc)}%`, height: '100%', background: C.ch, borderRadius: '0 4px 4px 0' }} /></div>
                      <Data color={C.ch} size={12} style={{ width: 44 }}>{`${pc}%`}</Data>
                    </div>)}</td>
                </tr>); })}</tbody>
            </table>
          </section>
          <section>
            <Text size={20} style={{ marginBottom: 10 }}>Sold by product</Text>
            {perProduct.length ? perProduct.map((p) => (
              <div key={p.title} title={`${p.title}: ${p.qty} units, ${formatPrice(p.value)}`} style={{ display: 'grid', gridTemplateColumns: '220px 1fr 110px', gap: 12, alignItems: 'center', padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
                <Text size={14}>{p.title}</Text>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div style={{ height: 12, width: `${(p.qty / maxQty) * 100}%`, minWidth: 2, background: C.ch, borderRadius: '0 4px 4px 0' }} /><Data color={C.ch} size={12}>{p.qty}</Data></div>
                <Data size={12} style={{ textAlign: 'right' }}>{formatPrice(p.value)}</Data>
              </div>
            )) : <Text size={14} color={C.clay}>No sales reported in this month yet. Promoters fill this in on the tablet when they check out.</Text>}
          </section>
          <section>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
              <Text size={20} style={{ flex: 1 }}>Daily reports</Text>
              <Chip on={onlyComp} onClick={() => setOnlyComp((v) => !v)}>{`With competitor notes · ${list.filter((r) => r.competitor_notes).length}`}</Chip>
            </div>
            {shown.map((r) => (
              <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '120px 180px 1fr', gap: 16, padding: '12px 0', borderTop: `1px solid ${C.line}` }}>
                <Data size={11}>{dShort(r.day)}</Data>
                <div><Text size={14} weight={500} lh={1.2}>{pById.get(r.promoter_id)?.name || 'Removed'}</Text><Data size={10}>{storeName(r.store_id)}</Data></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <Data color={C.ch} size={12}>{`${r.units} units · ${formatPrice(r.value) || '₹0'} · ${r.interactions} people`}</Data>
                  {(r.sales || []).length > 0 && <Text size={13} color={C.clay}>{r.sales.map((s) => `${s.title} × ${s.qty}`).join(' · ')}</Text>}
                  {r.competitor_notes && <Text size={14} lh={1.4}><b style={{ fontWeight: 500 }}>Competitors: </b>{r.competitor_notes}</Text>}
                  {r.notes && <Text size={14} lh={1.4} color={C.clay}>{r.notes}</Text>}
                </div>
              </div>
            ))}
            {!shown.length && <Text size={14} color={C.clay}>Nothing here yet.</Text>}
          </section>
        </>
      )}
    </div>
  );
}

// Everyone's target for one month, in one place.
function TargetsSheet({ month: first, people, storeName, onClose, onSaved }) {
  const [month, setMonth] = useState(first);
  const [rows, setRows] = useState(null); // { [promoterId]: { type, value } }
  const [prev, setPrev] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const label = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const before = (() => { const d = new Date(`${month}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
  useEffect(() => {
    let dead = false; setRows(null);
    supabase.from('promoter_targets').select('*').in('month', [month, before]).then((r) => {
      if (dead) return;
      try {
        const all = must(r); const at = (id) => all.find((t) => t.promoter_id === id && t.month === month);
        setPrev(all.filter((t) => t.month === before));
        setRows(Object.fromEntries(people.map((p) => { const t = at(p.id); return [p.id, { type: t?.target_type || p.target_type || 'units', value: t ? String(Number(t.target_value)) : '', had: Boolean(t) }]; })));
      } catch (e) { setErr(e.message); }
    });
    return () => { dead = true; };
  }, [month]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (id, patch) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  const copy = () => setRows((r) => Object.fromEntries(Object.entries(r).map(([id, x]) => { const t = prev.find((y) => y.promoter_id === id); return [id, t && !x.value ? { ...x, type: t.target_type, value: String(Number(t.target_value)) } : x]; })));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const good = Object.entries(rows).filter(([, x]) => Number(x.value) > 0); const gone = Object.entries(rows).filter(([, x]) => x.had && !(Number(x.value) > 0)).map(([id]) => id);
      if (good.length) must(await supabase.from('promoter_targets').upsert(good.map(([id, x]) => ({ promoter_id: id, month, target_type: x.type, target_value: Number(x.value), updated_at: new Date().toISOString() }))));
      if (gone.length) must(await supabase.from('promoter_targets').delete().eq('month', month).in('promoter_id', gone));
      onSaved();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Sheet title="Set targets" eyebrow="Team" onClose={onClose} width={640} footer={<Btn kind="dark" onClick={save} disabled={busy || !rows}>{busy ? 'Saving…' : `Save for ${label(month)}`}</Btn>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <Field label="Month"><Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 190 }} /></Field>
          {prev.length > 0 && <Btn kind="light" h={44} onClick={copy}>{`Fill in from ${label(before)}`}</Btn>}
        </div>
        {!rows && !err && <Data>Loading…</Data>}
        {rows && people.map((p) => (
          <div key={p.id} style={{ display: 'flex', gap: 12, alignItems: 'center', borderTop: `1px solid ${C.line}`, paddingTop: 14, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 160px' }}><Text size={16} weight={500} lh={1.2}>{p.name}</Text><Data size={11}>{storeName(p.store_id)}</Data></div>
            <Input type="number" min="0" aria-label={`Target for ${p.name}`} value={rows[p.id].value} onChange={(e) => set(p.id, { value: e.target.value })} placeholder={p.target_value ? `Default ${Number(p.target_value)}` : rows[p.id].type === 'value' ? '₹' : 'Units'} style={{ width: 150 }} />
            <Segmented value={rows[p.id].type} onChange={(v) => set(p.id, { type: v })} options={[['units', 'Units'], ['value', '₹']]} />
          </div>
        ))}
        {rows && !people.length && <Text size={14} color={C.clay}>Add promoters first.</Text>}
        <Text size={13} color={C.clay} lh={1.45}>Promoters see their progress on the tablet and on their phone straight away. Leave a box empty for no target.</Text>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Sheet>
  );
}

// ---------- Time off: approve or reject leave and week-off requests ----------
function TimeOffView({ leaves, people, store, storeName, reload }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const pById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const list = leaves.filter((l) => store === 'all' || l.store_id === store);
  const decide = async (l, status) => {
    const note = status === 'rejected' ? window.prompt('Reason (the promoter sees this) — optional') : '';
    if (note === null) return;
    setBusy(l.id); setErr('');
    try {
      const { data: u } = await supabase.auth.getUser();
      must(await supabase.from('leave_requests').update({ status, decided_by: u?.user?.email || null, decided_at: new Date().toISOString(), decision_note: note || null }).eq('id', l.id));
      await reload();
    } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const range = (l) => (l.from_date === l.to_date ? dShort(l.from_date) : `${dShort(l.from_date)} – ${dShort(l.to_date)}`);
  const days = (l) => Math.round((Date.parse(l.to_date) - Date.parse(l.from_date)) / 864e5) + 1;
  const Row = ({ l }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderTop: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 200px' }}><Text size={15} weight={500} lh={1.2}>{pById.get(l.promoter_id)?.name || 'Removed'}</Text><Data size={10}>{storeName(l.store_id)}</Data></div>
      <div style={{ flex: '2 1 280px' }}>
        <Text size={15} lh={1.25}>{`${l.kind === 'weekoff' ? 'Week off' : `Leave · ${days(l)} day${days(l) === 1 ? '' : 's'}`} · ${range(l)}`}</Text>
        {(l.reason || l.decision_note) && <Data size={10}>{[l.reason, l.decision_note && `You: ${l.decision_note}`].filter(Boolean).join(' · ')}</Data>}
      </div>
      {l.status === 'pending' ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn kind="light" h={40} icon={<X size={15} />} disabled={busy === l.id} onClick={() => decide(l, 'rejected')}>Reject</Btn>
          <Btn kind="dark" h={40} icon={<Check size={15} />} disabled={busy === l.id} onClick={() => decide(l, 'approved')}>Approve</Btn>
        </div>
      ) : (
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, width: 190, justifyContent: 'flex-end' }}>
          <Dot color={l.status === 'approved' ? C.ok : C.or} /><Data color={C.ch} size={11}>{l.status === 'approved' ? 'Approved' : 'Rejected'}</Data>
          <button type="button" onClick={() => decide(l, l.status === 'approved' ? 'rejected' : 'approved')} style={{ background: 'none', border: 0, padding: 0, textDecoration: 'underline', cursor: 'pointer', color: C.clay, fontSize: 12 }}>Change</button>
        </span>
      )}
    </div>
  );
  const waiting = list.filter((l) => l.status === 'pending'); const decided = list.filter((l) => l.status !== 'pending');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {err && <Notice tone="error">{err}</Notice>}
      <section>
        <Text size={20} style={{ marginBottom: 10 }}>{`Waiting for you · ${waiting.length}`}</Text>
        {waiting.length ? waiting.map((l) => <Row key={l.id} l={l} />) : <Text size={14} color={C.clay}>Nothing to approve. Promoters ask for leave or their week off from the tablet, after their PIN.</Text>}
      </section>
      {decided.length > 0 && <section><Text size={20} style={{ marginBottom: 10 }}>Decided</Text>{decided.slice(0, 60).map((l) => <Row key={l.id} l={l} />)}</section>}
    </div>
  );
}

// Targets month by month (month + year picker). The promoter sees the target of the current month.
function MonthTargets({ promoterId }) {
  const now = istDay(new Date()).slice(0, 7);
  const [rows, setRows] = useState([]);
  const [month, setMonth] = useState(now);
  const [type, setType] = useState('units');
  const [value, setValue] = useState('');
  const [err, setErr] = useState('');
  const load = () => supabase.from('promoter_targets').select('*').eq('promoter_id', promoterId).order('month', { ascending: false }).then((r) => setRows(r.data || []));
  useEffect(() => { load(); }, [promoterId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = rows.find((r) => r.month === month); setValue(t ? String(Number(t.target_value)) : ''); if (t) setType(t.target_type); }, [month, rows]);
  const save = async () => {
    setErr('');
    try {
      if (!(Number(value) > 0)) throw new Error('Enter the target');
      must(await supabase.from('promoter_targets').upsert({ promoter_id: promoterId, month, target_type: type, target_value: Number(value), updated_at: new Date().toISOString() }));
      await load();
    } catch (e) { setErr(e.message); }
  };
  const remove = async (m) => { must(await supabase.from('promoter_targets').delete().eq('promoter_id', promoterId).eq('month', m)); load(); };
  const label = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  return (
    <Field label="Target for a month" hint="Pick the month and year, enter the target, press Set. Saved straight away.">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 170 }} />
        <Input type="number" min="0" value={value} onChange={(e) => setValue(e.target.value)} placeholder={type === 'value' ? '₹' : 'Units'} style={{ width: 120 }} />
        <Segmented value={type} onChange={setType} options={[['units', 'Units'], ['value', '₹']]} />
        <Btn kind="dark" h={44} onClick={save}>Set</Btn>
      </div>
      {err && <Text size={13} color={C.or} style={{ marginTop: 6 }}>{err}</Text>}
      <div style={{ marginTop: 8 }}>
        {rows.map((r) => (
          <div key={r.month} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '7px 0', borderTop: `1px solid ${C.line}` }}>
            <button type="button" onClick={() => setMonth(r.month)} style={{ flex: 1, textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer' }}><Text size={14}>{`${label(r.month)}${r.month === now ? ' · this month' : ''}`}</Text></button>
            <Data color={C.ch} size={12}>{r.target_type === 'value' ? formatPrice(r.target_value) : `${Number(r.target_value)} units`}</Data>
            <button type="button" onClick={() => remove(r.month)} title="Remove" style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4, display: 'flex' }}><X size={14} /></button>
          </div>
        ))}
      </div>
    </Field>
  );
}

// Every store move, newest first (also shown per promoter inside their sheet).
function Transfers({ people, store, storeName }) {
  const [rows, setRows] = useState([]);
  useEffect(() => { supabase.from('promoter_transfers').select('*').order('created_at', { ascending: false }).limit(200).then((r) => setRows(r.data || [])); }, [people]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const list = rows.filter((m) => m.note !== 'Joined' && (store === 'all' || m.from_store_id === store || m.to_store_id === store));
  if (!list.length) return null;
  return (
    <section style={{ marginTop: 28 }}>
      <Text size={20} style={{ marginBottom: 10 }}>{`Store transfers · ${list.length}`}</Text>
      {list.map((m) => (
        <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '120px 200px 1fr auto', gap: 16, padding: '10px 0', borderTop: `1px solid ${C.line}`, alignItems: 'baseline' }}>
          <Data size={11}>{new Date(m.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Data>
          <Text size={15} weight={500}>{name.get(m.promoter_id) || 'Removed'}</Text>
          <Text size={15}>{`${storeName(m.from_store_id)} → ${m.to_store_id ? storeName(m.to_store_id) : 'No store'}`}</Text>
          <Data size={10}>{[m.note, m.moved_by].filter(Boolean).join(' · ')}</Data>
        </div>
      ))}
    </section>
  );
}

// ---------- Sign-ins: who signed in, on which tablet or phone, and where ----------
const apart = (a, b) => { const R = Math.PI / 180; const x = (b.lng - a.lng) * R * Math.cos(((a.lat + b.lat) / 2) * R); const y = (b.lat - a.lat) * R; return Math.hypot(x, y) * 6371000; };
const far = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);
function LoginsView({ data, people, store, storeName, day, setDay }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    setRows(null); setErr('');
    const [a, b] = dayRange(day);
    supabase.from('promoter_logins').select('*').gte('created_at', a).lt('created_at', b).order('created_at', { ascending: false }).then((r) => { try { setRows(must(r)); } catch (e) { setErr(e.message); } });
  }, [day]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const list = (rows || []).filter((r) => store === 'all' || r.store_id === store);
  const tablets = (data.devices || []).filter((d) => d.role === 'tablet');
  // A phone away from every store: say which store it was nearest to, and how far.
  const nearest = (r) => (r.lat == null ? null : tablets.filter((t) => t.lat != null && t.store_id).map((t) => ({ t, m: apart(r, t) })).sort((x, y) => x.m - y.m)[0]);
  const unknown = tablets.filter((t) => t.lat == null && t.store_id);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Input type="date" value={day} max={istDay(new Date())} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ width: 170 }} />
        <Text size={14} color={C.clay}>{rows ? `${list.length} sign-in${list.length === 1 ? '' : 's'}` : ''}</Text>
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      <div>
        {list.map((r) => {
          const t = tablets.find((x) => x.id === r.device_id); const n = r.via === 'phone' && !r.store_id ? nearest(r) : null;
          return (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
              <Data color={C.ch} size={13} style={{ width: 80 }}>{hm(r.created_at)}</Data>
              <Text size={15} weight={500} lh={1.2} style={{ flex: '1 1 160px' }}>{name.get(r.promoter_id) || 'Removed'}</Text>
              <div style={{ flex: '1 1 180px' }}><Text size={14} lh={1.2}>{r.via === 'phone' ? 'Their phone' : t?.name || 'Tablet (removed)'}</Text><Data size={11}>{r.via === 'phone' ? 'Phone' : 'Store tablet'}</Data></div>
              <Text size={14} lh={1.3} style={{ flex: '1 1 200px' }}>{r.store_id ? storeName(r.store_id) : n ? `${far(n.m)} from ${storeName(n.t.store_id)}` : 'Store not known'}</Text>
              {r.lat != null
                ? <a href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 4, color: C.ch, width: 120 }}><MapPin size={14} /><Data color={C.ch} size={11}>{r.accuracy_m ? `Map · ±${r.accuracy_m} m` : 'Map'}</Data></a>
                : <Data size={11} style={{ width: 120 }}>No location</Data>}
            </div>
          );
        })}
        {rows && !list.length && <Text size={14} color={C.clay}>No sign-ins on this day.</Text>}
      </div>
      {unknown.length > 0 && <Text size={13} color={C.clay} lh={1.45}>{`Location not known yet for ${unknown.map((t) => t.name).join(', ')}. It’s saved the next time someone signs in on that tablet with location switched on. Until then, a phone at that store can’t be matched to it.`}</Text>}
    </div>
  );
}
