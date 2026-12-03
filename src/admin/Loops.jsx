// D05 · Loops — curated (pick videos, in order) or assorted (pick products,
// newest tagged videos are mixed in automatically). Assign to screens.
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, ArrowUp, ArrowDown, X, Monitor, Tablet, Check } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Eyebrow, Tag, Toggle } from '../ui/kit.jsx';
import { PageHead, Field, Input, Sheet, Notice, Empty, Segmented } from './dui.jsx';
import { must, notifyDevices } from './api.js';

const ptitle = (p) => (p.title || p.sh_title || 'Untitled').replace(/\s+[-–|].*$/, '');
const catOf = (p) => (/suki|dryer|hair/i.test(`${ptitle(p)} ${p.handle || ''}`) ? 'beauty' : 'kitchen');
const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

function resolve(loop, videos) {
  if (loop.mode === 'assorted') {
    const lists = (loop.product_ids || []).map((pid) => videos.filter((v) => !v.hidden && (v.product_ids || []).includes(pid)).slice(0, loop.per_product || 3));
    const out = []; const longest = Math.max(0, ...lists.map((l) => l.length));
    for (let i = 0; i < longest; i++) for (const l of lists) if (l[i] && !out.includes(l[i])) out.push(l[i]);
    return out;
  }
  const byId = new Map(videos.map((v) => [v.id, v]));
  return (loop.video_ids || []).map((id) => byId.get(id)).filter(Boolean);
}

export default function Loops({ data, reload }) {
  const [openId, setOpenId] = useState(data.loops[0]?.id || null);
  const [creating, setCreating] = useState(false);
  const videos = data.media.filter((m) => m.kind === 'video');
  const loop = data.loops.find((l) => l.id === openId);

  const create = async (name, mode) => {
    const row = must(await supabase.from('loops').insert({ name: name || 'New loop', mode }).select('*').single());
    await reload(['loops']); setOpenId(row.id); setCreating(false);
  };

  return (
    <>
      <PageHead eyebrow={`${data.loops.length} loops`} title={loop ? loop.name : 'Loops'} actions={<Btn kind="dark" h={44} icon={<Plus size={16} />} onClick={() => setCreating(true)}>New loop</Btn>} />
      {!data.loops.length ? (
        <Empty title="No loops yet." action={<Btn kind="dark" h={44} onClick={() => setCreating(true)}>Create the first loop</Btn>}>
          A loop is what a TV plays, or what a tablet plays when nobody is using it. Curated: you pick the videos and their order. Assorted: you pick products and their newest tagged videos are mixed in.
        </Empty>
      ) : (
        <div style={{ display: 'flex', gap: 36, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '0 1 280px', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 220 }}>
            {data.loops.map((l) => {
              const on = l.id === openId;
              const used = data.devices.filter((d) => d.config?.loopId === l.id || d.config?.attractLoopId === l.id || (d.config?.schedule || []).some((s) => s.loopId === l.id)).length;
              return (
                <button key={l.id} type="button" onClick={() => setOpenId(l.id)} className="edt-press"
                  style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 14, textAlign: 'left', cursor: 'pointer', background: on ? C.star : C.wh, border: `1px solid ${on ? C.star : C.line}` }}>
                  <Text size={15} weight={500} lh={1.2}>{l.name}</Text>
                  <Data size={10}>{`${l.mode} · ${resolve(l, videos).length} videos · ${used} screen${used === 1 ? '' : 's'}`}</Data>
                </button>
              );
            })}
          </div>
          {loop && <Editor key={loop.id} loop={loop} data={data} videos={videos} reload={reload} onDeleted={() => setOpenId(data.loops.find((l) => l.id !== loop.id)?.id || null)} />}
        </div>
      )}
      {creating && <NewLoop onClose={() => setCreating(false)} onCreate={create} />}
    </>
  );
}

function NewLoop({ onClose, onCreate }) {
  const [name, setName] = useState(''); const [mode, setMode] = useState('curated');
  return (
    <Sheet title="New loop" eyebrow="Loops" onClose={onClose} width={560} footer={<Btn kind="dark" onClick={() => onCreate(name.trim(), mode)}>Create</Btn>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="SUKI launch week" autoFocus /></Field>
        <Segmented value={mode} onChange={setMode} options={[['curated', 'Curated · pick videos'], ['assorted', 'Assorted · pick products']]} />
        <Text size={13} color={C.clay}>{mode === 'curated' ? 'You choose each video and the order they play in.' : 'Pick products; their newest tagged videos are mixed in automatically, so new imports join on their own.'}</Text>
      </div>
    </Sheet>
  );
}

function Editor({ loop, data, videos, reload, onDeleted }) {
  const [name, setName] = useState(loop.name);
  const [mode, setMode] = useState(loop.mode);
  const [ids, setIds] = useState(loop.video_ids || []);
  const [pids, setPids] = useState(loop.product_ids || []);
  const [per, setPer] = useState(loop.per_product || 3);
  const [starts, setStarts] = useState(loop.starts_on || '');
  const [ends, setEnds] = useState(loop.ends_on || '');
  const [picking, setPicking] = useState(false);
  const [msg, setMsg] = useState('');
  const byId = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);
  const productById = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);
  const draft = { ...loop, mode, video_ids: ids, product_ids: pids, per_product: per };
  const list = resolve(draft, videos);
  const total = list.reduce((s, v) => s + (Number(v.duration) || 0), 0);
  const dirty = name !== loop.name || mode !== loop.mode || JSON.stringify(ids) !== JSON.stringify(loop.video_ids || []) || JSON.stringify(pids) !== JSON.stringify(loop.product_ids || []) || per !== loop.per_product || (starts || null) !== (loop.starts_on || null) || (ends || null) !== (loop.ends_on || null);

  const assigned = (d) => (d.role === 'tv' ? d.config?.loopId === loop.id : d.config?.attractLoopId === loop.id);
  const assign = async (d, on) => {
    const key = d.role === 'tv' ? 'loopId' : 'attractLoopId';
    must(await supabase.from('devices').update({ config: { ...(d.config || {}), [key]: on ? loop.id : null } }).eq('id', d.id));
    await notifyDevices([d.id]); reload(['devices']);
  };
  const save = async () => {
    must(await supabase.from('loops').update({ name: name.trim() || loop.name, mode, video_ids: ids, product_ids: pids, per_product: per, starts_on: starts || null, ends_on: ends || null }).eq('id', loop.id));
    await reload(['loops']); notifyDevices(); setMsg('Published to every screen using this loop'); setTimeout(() => setMsg(''), 3000);
  };
  const remove = async () => {
    if (!window.confirm(`Delete “${loop.name}”? Screens using it go back to all videos.`)) return;
    for (const d of data.devices.filter(assigned)) await assign(d, false);
    must(await supabase.from('loops').delete().eq('id', loop.id)); await reload(['loops']); notifyDevices(); onDeleted();
  };
  const move = (i, d) => setIds((x) => { const n = [...x]; const j = i + d; if (j < 0 || j >= n.length) return x; [n[i], n[j]] = [n[j], n[i]]; return n; });

  return (
    <div style={{ flex: '1 1 640px', display: 'flex', gap: 32, flexWrap: 'wrap', minWidth: 0 }}>
      <div style={{ flex: '1 1 380px', display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Segmented value={mode} onChange={setMode} options={[['curated', 'Curated · pick videos'], ['assorted', 'Assorted · pick products']]} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text size={15}>{`${list.length} videos${total ? ` · ${dur(total)}` : ''}`}</Text>
          {mode === 'curated' && <Btn kind="light" h={40} icon={<Plus size={14} />} onClick={() => setPicking(true)}>Add videos</Btn>}
        </div>
        {mode === 'assorted' && (
          <>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {data.products.filter((p) => p.active || pids.includes(p.id)).map((p) => {
                const on = pids.includes(p.id); const n = videos.filter((v) => (v.product_ids || []).includes(p.id) && !v.hidden).length;
                return <Chip key={p.id} on={on} onClick={() => setPids(on ? pids.filter((x) => x !== p.id) : [...pids, p.id])}>{`${ptitle(p).slice(0, 20)} · ${n}`}</Chip>;
              })}
            </div>
            <Field label="Videos per product"><Input type="number" min={1} max={50} value={per} onChange={(e) => setPer(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} style={{ width: 120 }} /></Field>
          </>
        )}
        <div>
          {list.length === 0 && <Text size={14} color={C.clay}>{mode === 'curated' ? 'Add videos from the library.' : 'Pick products that have tagged videos.'}</Text>}
          {list.map((v, i) => {
            const p = productById.get((v.product_ids || [])[0]);
            return (
              <div key={`${v.id}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: `1px solid ${C.line}` }}>
                <Data size={11}>{String(i + 1).padStart(2, '0')}</Data>
                <div style={{ width: 40, height: 56, background: C.ch, flex: 'none', overflow: 'hidden' }}>{v.thumb_url ? <img src={v.thumb_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <video src={`${v.url}#t=0.6`} muted preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</div>
                <div style={{ flex: 1, minWidth: 0 }}><Text size={14} weight={500} lh={1.2} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.credit || v.name}</Text><Data size={10}>{[v.source, dur(v.duration)].filter(Boolean).join(' · ')}</Data></div>
                {p && <Tag cat={catOf(p)} h={18}>{ptitle(p).split(' ')[0]}</Tag>}
                {mode === 'curated' && (
                  <div style={{ display: 'flex' }}>
                    <Btn kind="ghost" h={32} icon={<ArrowUp size={14} />} title="Up" onClick={() => move(i, -1)} />
                    <Btn kind="ghost" h={32} icon={<ArrowDown size={14} />} title="Down" onClick={() => move(i, 1)} />
                    <Btn kind="ghost" h={32} icon={<X size={14} />} title="Remove" onClick={() => setIds(ids.filter((_, k) => k !== i))} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ flex: '0 1 320px', display: 'flex', flexDirection: 'column', gap: 14, minWidth: 260 }}>
        <Eyebrow>Plays on</Eyebrow>
        {data.devices.length === 0 && <Text size={14} color={C.clay}>Pair screens under Stores &amp; screens.</Text>}
        {data.devices.map((d) => (
          <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${C.line}` }}>
            {d.role === 'tv' ? <Monitor size={16} /> : <Tablet size={16} />}
            <div style={{ flex: 1 }}><Text size={14} lh={1.2}>{d.name}</Text><Data size={10}>{`${data.stores.find((s) => s.id === d.store_id)?.name || 'No store'}${d.role === 'tablet' ? ' · attract' : ''}`}</Data></div>
            <Toggle on={assigned(d)} onChange={(v) => assign(d, v)} label={d.name} />
          </div>
        ))}
        <Eyebrow style={{ marginTop: 8 }}>Dates · optional</Eyebrow>
        <div style={{ display: 'flex', gap: 8 }}>
          <Field label="From" style={{ flex: 1 }}><Input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} /></Field>
          <Field label="Until" style={{ flex: 1 }}><Input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} /></Field>
        </div>
        <Text size={12} color={C.clay}>Time-of-day slots are set per TV, under Stores &amp; screens.</Text>
        {msg && <Notice>{msg}</Notice>}
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <Btn kind="light" h={44} onClick={remove}>Delete</Btn>
          <Btn kind="dark" h={44} style={{ flex: 1 }} onClick={save} disabled={!dirty} icon={dirty ? null : <Check size={14} />}>{dirty ? 'Publish' : 'Published'}</Btn>
        </div>
      </div>
      {picking && <PickVideos videos={videos} have={ids} products={data.products} onClose={() => setPicking(false)} onAdd={(add) => { setIds([...ids, ...add.filter((id) => !ids.includes(id))]); setPicking(false); }} />}
    </div>
  );
}

function PickVideos({ videos, have, products, onClose, onAdd }) {
  const [pick, setPick] = useState([]);
  const [prod, setProd] = useState('all');
  const list = videos.filter((v) => !v.hidden && !have.includes(v.id) && (prod === 'all' || (v.product_ids || []).includes(prod)));
  useEffect(() => setPick([]), [prod]);
  return (
    <Sheet title="Add videos" eyebrow="Loop" onClose={onClose} width={900} footer={<><Data size={11} style={{ marginRight: 'auto' }}>{`${pick.length} selected · added in this order`}</Data><Btn kind="dark" onClick={() => onAdd(pick)} disabled={!pick.length}>{`Add ${pick.length || ''}`}</Btn></>}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        <Chip on={prod === 'all'} onClick={() => setProd('all')}>All</Chip>
        {products.filter((p) => videos.some((v) => (v.product_ids || []).includes(p.id))).map((p) => <Chip key={p.id} on={prod === p.id} onClick={() => setProd(p.id)}>{ptitle(p).slice(0, 18)}</Chip>)}
      </div>
      {!list.length && <Text color={C.clay}>Every video here is already in the loop.</Text>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10 }}>
        {list.map((v) => {
          const n = pick.indexOf(v.id) + 1;
          return (
            <button key={v.id} type="button" onClick={() => setPick(n ? pick.filter((x) => x !== v.id) : [...pick, v.id])}
              style={{ position: 'relative', aspectRatio: '9/16', padding: 0, border: 0, overflow: 'hidden', cursor: 'pointer', background: C.ch, outline: n ? `2px solid ${C.ch}` : 'none', outlineOffset: 2 }}>
              {v.thumb_url ? <img src={v.thumb_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <video src={`${v.url}#t=0.6`} muted preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
              <span style={{ position: 'absolute', left: 6, top: 6, minWidth: 22, height: 22, background: n ? C.ch : 'rgba(255,255,255,.9)', color: C.wh, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>{n || ''}</span>
              <span style={{ position: 'absolute', left: 6, bottom: 6 }}><Data color={C.wh} size={10}>{dur(v.duration)}</Data></span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

