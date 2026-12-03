// Team — brand store promoters and their selfie check-ins (kept out of the
// main menu; open it from the bottom of the sidebar or /#team).
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Download, ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Toggle, Dot } from '../ui/kit.jsx';
import { PageHead, Field, Input, Select, Sheet, Notice, Empty, Segmented } from './dui.jsx';
import { adminApi, must } from './api.js';

const IST = 330 * 60000;
const istDay = (d) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const dayRange = (day) => { const start = new Date(`${day}T00:00:00Z`).getTime() - IST; return [new Date(start).toISOString(), new Date(start + 864e5).toISOString()]; };
const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');
const mins = (iso) => { const d = new Date(Date.parse(iso) + IST); return d.getUTCHours() * 60 + d.getUTCMinutes(); };

export default function Team({ data }) {
  const [view, setView] = useState('day');
  const [day, setDay] = useState(istDay(new Date()));
  const [store, setStore] = useState('all');
  const [people, setPeople] = useState(null);
  const [rows, setRows] = useState([]);
  const [urls, setUrls] = useState({});
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState(null);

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

  const storeName = (id) => data.stores.find((s) => s.id === id)?.name || '—';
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
    return { p, first, last, worked, late, inNow: list[list.length - 1]?.kind === 'in' };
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

  return (
    <>
      <PageHead eyebrow="Promoter attendance · selfie check-in on the store tablet" title="Team"
        actions={<><Btn kind="light" h={44} icon={<Download size={16} />} onClick={exportMonth}>Month CSV</Btn><Btn kind="dark" h={44} icon={<Plus size={16} />} onClick={() => setEdit({})}>Add promoter</Btn></>} />
      {err && <Notice tone="error">{err}</Notice>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <Segmented value={view} onChange={setView} options={[['day', 'Attendance'], ['people', 'Promoters']]} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Chip on={store === 'all'} onClick={() => setStore('all')}>All stores</Chip>
          {data.stores.map((s) => <Chip key={s.id} on={store === s.id} onClick={() => setStore(s.id)}>{s.name}</Chip>)}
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
              Add each brand store promoter with a 4-digit PIN. On the store tablet they hold the top-right corner for 3 seconds, tap their name, enter the PIN and take a selfie to check in or out.
            </Empty>
          ) : (
            <div>
              {summary.map(({ p, first, last, worked, late, inNow }) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 180px', minWidth: 0 }}><Text size={15} weight={500} lh={1.2}>{p.name}</Text><Data size={10}>{[storeName(p.store_id), p.shift_start ? `Shift ${p.shift_start}` : null].filter(Boolean).join(' · ')}</Data></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: 170 }}><Thumb r={first} /><div><Data size={10}>In</Data><Text size={14} lh={1.2}>{hm(first?.created_at)}</Text></div></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: 170 }}><Thumb r={last} /><div><Data size={10}>Out</Data><Text size={14} lh={1.2}>{hm(last?.created_at)}</Text></div></div>
                  <Data color={C.ch} size={12} style={{ width: 80 }}>{worked ? `${Math.floor(worked / 36e5)}h ${Math.round((worked % 36e5) / 6e4)}m` : '—'}</Data>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, width: 120 }}>
                    <Dot color={!first ? '#C9C2BA' : late ? C.or : C.ok} />
                    <Data color={C.ch} size={11}>{!first ? 'Absent' : inNow && isToday ? (late ? 'In · late' : 'In') : late ? 'Late' : 'Done'}</Data>
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {view === 'people' && (
        <div>
          {(people || []).filter((p) => store === 'all' || p.store_id === store).map((p) => (
            <div key={p.id} onClick={() => setEdit(p)} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: `1px solid ${C.line}`, cursor: 'pointer', opacity: p.active ? 1 : 0.5 }}>
              <div style={{ flex: 1 }}><Text size={15} weight={500} lh={1.2}>{p.name}</Text><Data size={10}>{[storeName(p.store_id), p.phone, p.shift_start ? `Shift ${p.shift_start}` : null, p.active ? null : 'Inactive'].filter(Boolean).join(' · ')}</Data></div>
              <ArrowRight size={16} />
            </div>
          ))}
        </div>
      )}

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
  const [f, setF] = useState({ name: p.name || '', phone: p.phone || '', storeId: p.store_id || stores[0]?.id || '', shiftStart: p.shift_start || '10:00', pin: '', active: p.active !== false });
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
      footer={<Btn kind="dark" onClick={save} disabled={busy || !f.name.trim() || (!p.id && f.pin.length !== 4)}>{busy ? 'Saving…' : 'Save'}</Btn>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="Name"><Input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Mobile"><Input value={f.phone} onChange={set('phone')} inputMode="tel" /></Field>
        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Store" style={{ flex: 1 }}><Select value={f.storeId} onChange={set('storeId')}><option value="">Any store</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Shift starts" style={{ width: 150 }}><Input type="time" value={f.shiftStart} onChange={set('shiftStart')} /></Field>
        </div>
        <Field label={p.id ? 'New PIN (leave empty to keep)' : 'PIN'} hint="4 digits. They type it on the tablet before the selfie."><Input value={f.pin} onChange={(e) => setF((x) => ({ ...x, pin: e.target.value.replace(/\D/g, '').slice(0, 4) }))} inputMode="numeric" placeholder="••••" style={{ letterSpacing: '0.3em', width: 140 }} /></Field>
        {p.id && <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><div style={{ flex: 1 }}><Text size={15}>Active</Text><Data size={10}>Inactive promoters don’t appear on the tablet</Data></div><Toggle on={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active" /></div>}
        {err && <Notice tone="error">{err}</Notice>}
        <Text size={12} color={C.clay}>Check-in selfies are private (only staff in this dashboard can see them) and deleted after 60 days; the times are kept.</Text>
      </div>
    </Sheet>
  );
}
