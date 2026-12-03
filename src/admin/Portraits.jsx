// Portraits made in the stores (kept 30 days).
import React, { useEffect, useState } from 'react';
import { Trash2, Download } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip } from '../ui/kit.jsx';
import { PageHead, Notice, Empty } from './dui.jsx';
import { must } from './api.js';

export default function Portraits({ data }) {
  const [store, setStore] = useState('all');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const load = () => {
    let q = supabase.from('portraits').select('id, url, storage_path, created_at, store_id, source').order('created_at', { ascending: false }).limit(120);
    if (store !== 'all') q = q.eq('store_id', store);
    q.then((r) => { try { setRows(must(r)); } catch (e) { setErr(e.message); } });
  };
  useEffect(load, [store]); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = async (p) => {
    if (!window.confirm('Delete this portrait? It disappears from the TV too.')) return;
    if (p.storage_path) await supabase.storage.from('portraits').remove([p.storage_path]);
    must(await supabase.from('portraits').delete().eq('id', p.id)); load();
  };
  return (
    <>
      <PageHead eyebrow="Kept for 30 days" title="Portraits" />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Chip on={store === 'all'} onClick={() => setStore('all')}>All stores</Chip>
        {data.stores.map((s) => <Chip key={s.id} on={store === s.id} onClick={() => setStore(s.id)}>{s.name}</Chip>)}
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      {rows && !rows.length && <Empty title="No portraits yet.">Portraits from the tablet booth and the phone booth show up here.</Empty>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
        {(rows || []).map((p) => (
          <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <img src={p.url} alt="" loading="lazy" style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', background: C.star }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1 }}><Text size={13} lh={1.2}>{data.stores.find((s) => s.id === p.store_id)?.name || '—'}</Text><Data size={10}>{`${p.source} · ${new Date(p.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}</Data></div>
              <a href={p.url} download target="_blank" rel="noreferrer"><Btn kind="ghost" h={32} icon={<Download size={14} />} title="Download" /></a>
              <Btn kind="ghost" h={32} icon={<Trash2 size={14} />} title="Delete" onClick={() => remove(p)} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
