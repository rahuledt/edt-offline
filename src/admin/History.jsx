// Change history — who changed what in the dashboard, and when.
// Rows come from change_log: database triggers record direct edits made by a
// signed-in person; the server records actions such as screen commands.
import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn } from '../ui/kit.jsx';
import { PageHead, Notice, Empty, Select, Input, ago } from './dui.jsx';
import { must } from './api.js';

const AREAS = {
  products: 'Products', offers: 'Offers', loops: 'Loops', media: 'Video library', stores: 'Stores', devices: 'Screens',
  app_settings: 'Look & text', staff: 'Staff list', promoters: 'Promoters', promoter_targets: 'Targets',
  promoter_transfers: 'Store moves', leave_requests: 'Leave',
};
const VERB = { insert: 'Added', update: 'Changed', delete: 'Deleted' };
const PAGE = 200;

const nice = (k) => k.replace(/_url$/, '').replace(/_id$/, '').replace(/[_.]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
const show = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (Array.isArray(v)) return v.length ? `${v.length} item${v.length === 1 ? '' : 's'}` : 'none';
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 120);
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  return s.length > 120 ? `${s.slice(0, 117)}…` : s;
};
const when = (ts) => new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function History() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [who, setWho] = useState('all');
  const [area, setArea] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let req = supabase.from('change_log').select('*').order('at', { ascending: false }).limit(limit);
    if (who !== 'all') req = req.eq('actor', who);
    if (area !== 'all') req = req.eq('table_name', area);
    req.then((r) => { try { setRows(must(r)); setErr(''); } catch (e) { setErr(e.message.includes('change_log') ? 'The change history isn’t switched on in the database yet.' : e.message); } });
  }, [who, area, limit]);

  const [people, setPeople] = useState([]);
  useEffect(() => {
    supabase.from('change_log').select('actor').order('at', { ascending: false }).limit(1000)
      .then((r) => setPeople([...new Set((r.data || []).map((x) => x.actor).filter(Boolean))].sort()));
  }, []);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows || [];
    return (rows || []).filter((r) => [r.actor, r.row_label, r.action, AREAS[r.table_name], JSON.stringify(r.changes || '')].join(' ').toLowerCase().includes(s));
  }, [rows, q]);

  return (
    <>
      <PageHead eyebrow="Dashboard" title="Change history" sub="Who changed what, and when. Edits on tablets and TVs by staff, and automatic Shopify updates, aren’t personal changes, so they aren’t listed here." />
      {err && <Notice tone="error">{err}</Notice>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 240 }}>
          <option value="all">Everyone</option>
          {people.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
        <Select value={area} onChange={(e) => setArea(e.target.value)} style={{ width: 200 }}>
          <option value="all">All areas</option>
          {Object.entries(AREAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Input placeholder="Search names, products, values…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
      </div>

      {rows && !shown.length && <Empty title="Nothing here yet">Changes made in the dashboard from now on show up here.</Empty>}
      {rows === null && !err && <Data>Loading…</Data>}

      <div style={{ display: 'flex', flexDirection: 'column', border: `1px solid ${C.line}` }}>
        {shown.map((r) => {
          const fields = r.changes && typeof r.changes === 'object' && r.action === 'update' ? Object.entries(r.changes) : [];
          const verb = VERB[r.action] || r.action;
          const isOpen = open === r.id;
          return (
            <div key={r.id} style={{ borderTop: `1px solid ${C.line}`, padding: '14px 18px', display: 'grid', gridTemplateColumns: '130px 220px 1fr', gap: 16, alignItems: 'start', background: isOpen ? '#FAFAF7' : 'transparent' }}>
              <div title={new Date(r.at).toLocaleString('en-IN')}><Text size={13}>{when(r.at)}</Text><Data size={10} color={C.clay}>{ago(r.at)}</Data></div>
              <Text size={13} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.actor}>{(r.actor || 'System').replace(/@edtlife\.com$/, '')}</Text>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <Text size={14}>
                  <b style={{ fontWeight: 600 }}>{verb}</b>{' '}
                  {r.row_label ? <>{r.row_label}</> : null}
                  <span style={{ color: C.clay }}>{` · ${AREAS[r.table_name] || r.table_name}`}</span>
                </Text>
                {fields.length > 0 && (
                  <>
                    {(isOpen ? fields : fields.slice(0, 3)).map(([k, v]) => (
                      <Data key={k} size={11} color={C.ch} style={{ textTransform: 'none' }}>
                        <span style={{ color: C.clay }}>{nice(k)}: </span>{show(v?.from)} → {show(v?.to)}
                      </Data>
                    ))}
                    {fields.length > 3 && <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: 0, color: C.clay, textDecoration: 'underline', cursor: 'pointer', fontSize: 12 }}>{isOpen ? 'Show less' : `${fields.length - 3} more change${fields.length - 3 === 1 ? '' : 's'}`}</button>}
                  </>
                )}
                {r.action !== 'update' && r.changes && typeof r.changes === 'object' && !Array.isArray(r.changes) && Object.keys(r.changes).length > 0 && (
                  <Data size={11} color={C.clay} style={{ textTransform: 'none' }}>{Object.entries(r.changes).map(([k, v]) => `${nice(k)}: ${show(v)}`).join(' · ')}</Data>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {rows && rows.length >= limit && <Btn kind="light" onClick={() => setLimit(limit + PAGE)}>Show older changes</Btn>}
    </>
  );
}
