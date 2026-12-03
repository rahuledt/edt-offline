// D09 · SUKI hair tests — results, attachment split, consented leads.
import React, { useEffect, useMemo, useState } from 'react';
import { Download, ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Eyebrow, Dot } from '../ui/kit.jsx';
import { LEVEL_WORD, SCALE_WORD, QUESTIONS } from '../lib/suki.js';
import { PageHead, Stat, Sheet, Notice, Empty } from './dui.jsx';
import { must } from './api.js';

const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days']];
const label = (qid, v) => QUESTIONS.find((q) => q.id === qid)?.options.find(([k]) => k === v)?.[1] || v || '—';

export default function HairTests({ data }) {
  const [days, setDays] = useState(7);
  const [store, setStore] = useState('all');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (days - 1));
    let q = supabase.from('hair_tests').select('id, created_at, store_id, answers, readings, routine, name, phone, consent, images_deleted').gte('created_at', since.toISOString()).order('created_at', { ascending: false }).limit(1000);
    if (store !== 'all') q = q.eq('store_id', store);
    q.then((r) => { try { setRows(must(r)); setErr(''); } catch (e) { setErr(e.message); } });
  }, [days, store]);

  const storeName = (id) => data.stores.find((s) => s.id === id)?.name || '—';
  const stats = useMemo(() => {
    const list = rows || [];
    const diff = list.filter((r) => r.routine?.attachment === 'Diffuser').length;
    return { n: list.length, leads: list.filter((r) => r.consent).length, diff, conc: list.length - diff };
  }, [rows]);

  const exportCsv = () => {
    const leads = (rows || []).filter((r) => r.consent);
    const head = ['Date', 'Store', 'Name', 'Mobile', 'Routine', 'Hair type', 'Length', 'Concern'];
    const lines = leads.map((r) => [new Date(r.created_at).toLocaleString('en-IN'), storeName(r.store_id), r.name || '', r.phone || '', r.routine?.title || '', label('type', r.answers?.type), label('length', r.answers?.length), label('concern', r.answers?.concern)]);
    const csv = [head, ...lines].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `suki-leads-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };

  return (
    <>
      <PageHead eyebrow={`Last ${days === 1 ? 'day' : `${days} days`} · ${store === 'all' ? 'all stores' : storeName(store)}`} title="Hair tests"
        actions={<Btn kind="light" h={44} icon={<Download size={16} />} onClick={exportCsv} disabled={!stats.leads}>Export leads</Btn>} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {RANGES.map(([d, l]) => <Chip key={d} on={days === d} onClick={() => setDays(d)}>{l}</Chip>)}
        <span style={{ width: 12 }} />
        <Chip on={store === 'all'} onClick={() => setStore('all')}>All stores</Chip>
        {data.stores.map((s) => <Chip key={s.id} on={store === s.id} onClick={() => setStore(s.id)}>{s.name}</Chip>)}
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Stat k="Tests" v={stats.n} />
        <Stat k="Left their number" v={stats.n ? `${Math.round((stats.leads / stats.n) * 100)}%` : '—'} sub={`${stats.leads} leads`} />
        <Stat k="Concentrator" v={stats.n ? `${Math.round((stats.conc / stats.n) * 100)}%` : '—'} sub={`${stats.conc} tests`} />
        <Stat k="Diffuser" v={stats.n ? `${Math.round((stats.diff / stats.n) * 100)}%` : '—'} sub={`${stats.diff} tests`} />
      </div>
      {rows && !rows.length ? (
        <Empty title="No tests in this period.">Switch on the SUKI hair test for a tablet (Stores &amp; screens), plug in the scope, and the results land here.</Empty>
      ) : (
        <div>
          {(rows || []).map((r) => (
            <div key={r.id} onClick={() => setOpen(r)} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: `1px solid ${C.line}`, cursor: 'pointer', flexWrap: 'wrap' }}>
              <Data color={C.ch} size={12} style={{ width: 110 }}>{new Date(r.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Data>
              <Text size={14} style={{ width: 120 }}>{storeName(r.store_id)}</Text>
              <Text size={14} weight={500} style={{ flex: '1 1 200px' }}>{r.routine?.title || '—'}</Text>
              <Data size={10} style={{ flex: '1 1 140px' }}>{[label('type', r.answers?.type), label('length', r.answers?.length)].join(' · ')}</Data>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, width: 160 }}>{r.consent ? <><Dot color={C.lime} /><Data color={C.ch} size={11}>{`Lead · ${r.name || r.phone}`}</Data></> : <Data size={11}>No follow-up</Data>}</span>
              <ArrowRight size={16} />
            </div>
          ))}
        </div>
      )}
      {open && <TestSheet r={open} storeName={storeName(open.store_id)} onClose={() => setOpen(null)} />}
    </>
  );
}

function TestSheet({ r, storeName, onClose }) {
  const rd = r.readings || {};
  return (
    <Sheet title={r.routine?.title || 'Hair test'} eyebrow={`${storeName} · ${new Date(r.created_at).toLocaleString('en-IN')}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {r.consent && <Notice>{`${r.name || 'Visitor'} · ${r.phone} — agreed to be contacted about SUKI.`}</Notice>}
        <div>
          <Eyebrow style={{ marginBottom: 6 }}>Answers</Eyebrow>
          {QUESTIONS.map((q) => <div key={q.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: `1px solid ${C.line}` }}><Text size={14} color={C.clay}>{q.title}</Text><Text size={14} weight={500}>{label(q.id, r.answers?.[q.id])}</Text></div>)}
        </div>
        <div>
          <Eyebrow style={{ marginBottom: 6 }}>Scope readings</Eyebrow>
          {rd.density ? [['Density', LEVEL_WORD[rd.density]], ['Fine strands', LEVEL_WORD[rd.fine]], ['Flaking', SCALE_WORD[rd.flaking]], ['Oil', SCALE_WORD[rd.oil]]].map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: `1px solid ${C.line}` }}><Text size={14} color={C.clay}>{k}</Text><Text size={14} weight={500}>{v}</Text></div>
          )) : <Text size={14} color={C.clay}>No readings (close-ups couldn’t be read).</Text>}
          {(rd.perZone || []).filter((z) => z.note).map((z) => <Text key={z.zone} size={13} color={C.clay} style={{ marginTop: 8 }}>{`${z.zone}: ${z.note}`}</Text>)}
          <Data size={10} style={{ display: 'block', marginTop: 8 }}>{r.images_deleted ? 'Close-ups deleted (24 h)' : 'Close-ups are deleted 24 h after the test'}</Data>
        </div>
        <div>
          <Eyebrow style={{ marginBottom: 6 }}>Routine</Eyebrow>
          {(r.routine?.steps || []).map((s, i) => <div key={s.k + s.v} style={{ display: 'flex', gap: 12, padding: '8px 0', borderBottom: `1px solid ${C.line}` }}><Data color={C.clay} size={11}>{String(i + 1).padStart(2, '0')}</Data><Text size={14}>{`${s.k}: ${s.v}`}</Text></div>)}
        </div>
      </div>
    </Sheet>
  );
}
