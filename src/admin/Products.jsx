// D08 · Products — synced from edtworld.com (Shopify), with store overrides.
import React, { useMemo, useState } from 'react';
import { RefreshCw, Plus, Search, ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Toggle, Tag, Img } from '../ui/kit.jsx';
import { formatPrice, sized } from '../lib/displayDefaults.js';
import { PageHead, Field, Input, TextArea, Select, Sheet, Notice, Empty } from './dui.jsx';
import { adminApi, must, notifyDevices } from './api.js';

const ptitle = (p) => p.title || p.sh_title || 'Untitled';
const catOf = (p) => (/suki|dryer|hair/i.test(`${ptitle(p)} ${p.handle || ''}`) ? 'beauty' : 'kitchen');

export default function Products({ data, reload }) {
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('active');
  const [editing, setEditing] = useState(null);
  const videos = data.media.filter((m) => m.kind === 'video');
  const vcount = useMemo(() => { const m = new Map(); for (const v of videos) for (const id of v.product_ids || []) m.set(id, (m.get(id) || 0) + 1); return m; }, [videos]);

  const list = data.products
    .filter((p) => (filter === 'all' || (filter === 'active' ? p.active : !p.active)) && ptitle(p).toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (b.active - a.active) || ((a.sort ?? 100) - (b.sort ?? 100)));

  const sync = async () => {
    setSyncing(true); setMsg(null);
    try {
      const r = await adminApi('shopifySync');
      setMsg({ text: `Synced ${r.total} products from ${r.shop.replace(/^https?:\/\//, '')} — ${r.added} new (off until you switch them on), ${r.updated} updated.` });
      reload(['products']); notifyDevices();
    } catch (e) { setMsg({ text: e.message, tone: 'error' }); }
    setSyncing(false);
  };
  const toggle = async (p, active) => { must(await supabase.from('products').update({ active }).eq('id', p.id)); reload(['products']); notifyDevices(); };
  const addManual = async () => { const row = must(await supabase.from('products').insert({ source: 'manual', title: 'New product', active: false }).select('*').single()); await reload(['products']); setEditing(row.id); };
  const active = data.products.filter((p) => p.active).length;

  return (
    <>
      <PageHead eyebrow="Shopify + store overrides" title="Products"
        actions={<><Btn kind="light" h={44} icon={<Plus size={16} />} onClick={addManual}>Add product</Btn><Btn kind="dark" h={44} icon={<RefreshCw size={16} style={syncing ? { animation: 'edt-spin 1s linear infinite' } : undefined} />} onClick={sync} disabled={syncing}>{syncing ? 'Syncing…' : 'Sync Shopify'}</Btn></>} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <Chip on={filter === 'active'} onClick={() => setFilter('active')}>{`On tablets · ${active}`}</Chip>
          <Chip on={filter === 'off'} onClick={() => setFilter('off')}>{`Off · ${data.products.length - active}`}</Chip>
          <Chip on={filter === 'all'} onClick={() => setFilter('all')}>All</Chip>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: `1px solid ${C.line}`, padding: '0 12px', height: 40 }}>
          <Search size={15} color={C.clay} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" style={{ border: 0, outline: 'none', fontSize: 14, width: 160 }} />
        </div>
      </div>
      {!data.products.length ? (
        <Empty title="No products yet." action={<Btn kind="dark" h={44} onClick={sync}>Sync from edtworld.com</Btn>}>Pull every product (titles, prices, photos) from the Shopify store. New products stay off until you switch them on.</Empty>
      ) : (
        <div>
          {list.map((p) => {
            const overrides = ['title', 'tagline', 'price', 'image_url', 'description'].filter((k) => p[k] !== null && p[k] !== '').length + (p.bullets?.length ? 1 : 0);
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '10px 0', borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
                <Img src={sized(p.image_url || p.sh_image, 160)} fit="contain" style={{ width: 56, height: 56, flex: 'none' }} />
                <div onClick={() => setEditing(p.id)} style={{ flex: '1 1 220px', minWidth: 0, cursor: 'pointer' }}>
                  <Text size={15} weight={500} lh={1.2}>{ptitle(p)}</Text>
                  <Data size={10}>{[p.source === 'manual' ? 'Manual' : 'Shopify', overrides ? `${overrides} override${overrides > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ')}</Data>
                </div>
                <Tag cat={catOf(p)} h={20}>{catOf(p)}</Tag>
                <Data color={C.ch} size={12} style={{ width: 90 }}>{formatPrice(p.price ?? p.sh_price)}</Data>
                <Data size={11} style={{ width: 80 }}>{`${vcount.get(p.id) || 0} videos`}</Data>
                <Toggle on={p.active} onChange={(v) => toggle(p, v)} label="On tablets" />
                <Btn kind="ghost" h={36} icon={<ArrowRight size={16} />} title="Edit" onClick={() => setEditing(p.id)} />
              </div>
            );
          })}
        </div>
      )}
      {editing && data.products.find((p) => p.id === editing) && <ProductSheet product={data.products.find((p) => p.id === editing)} videos={videos} onClose={() => setEditing(null)} reload={reload} />}
    </>
  );
}

function ProductSheet({ product: p, videos, onClose, reload }) {
  const [f, setF] = useState({ title: p.title || '', tagline: p.tagline || '', price: p.price ?? '', image_url: p.image_url || '', description: p.description || '', bullets: (p.bullets || []).join('\n'), sort: p.sort ?? 100, video_id: p.video_id || '', active: p.active });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const tagged = videos.filter((v) => (v.product_ids || []).includes(p.id));
  const save = async () => {
    must(await supabase.from('products').update({
      title: f.title.trim() || null, tagline: f.tagline.trim() || null, price: f.price === '' ? null : Number(f.price), image_url: f.image_url.trim() || null,
      description: f.description.trim() || null, bullets: f.bullets.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6), sort: Number(f.sort) || 100,
      video_id: f.video_id || null, active: f.active,
    }).eq('id', p.id));
    await reload(['products']); notifyDevices(); onClose();
  };
  const remove = async () => { if (window.confirm('Delete this product?')) { must(await supabase.from('products').delete().eq('id', p.id)); await reload(['products']); notifyDevices(); onClose(); } };
  return (
    <Sheet title={ptitle(p)} eyebrow={p.source === 'manual' ? 'Manual product' : 'From Shopify · empty fields use the website'} onClose={onClose}
      footer={<>{p.source === 'manual' && <Btn kind="light" onClick={remove}>Delete</Btn>}<Btn kind="dark" onClick={save}>Save</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><div style={{ flex: 1 }}><Text size={15}>Show on tablets</Text><Data size={10}>Products and Watch</Data></div><Toggle on={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active" /></div>
        <Field label="Title" hint={p.sh_title ? `Website: ${p.sh_title}` : null}><Input value={f.title} onChange={set('title')} placeholder={p.sh_title || ''} /></Field>
        <Field label="Tagline" hint="One short line under the name, e.g. “The glass air fryer”"><Input value={f.tagline} onChange={set('tagline')} /></Field>
        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Price (₹)" hint={p.sh_price ? `Website: ${formatPrice(p.sh_price)}` : null} style={{ flex: 1 }}><Input type="number" value={f.price} onChange={set('price')} placeholder={p.sh_price ?? ''} /></Field>
          <Field label="Order" hint="Lower shows first" style={{ width: 120 }}><Input type="number" value={f.sort} onChange={set('sort')} /></Field>
        </div>
        <Field label="Key points" hint="One per line, 3–4 lines. Shown as numbered points on the tablet."><TextArea value={f.bullets} onChange={set('bullets')} rows={4} /></Field>
        <Field label="Description" hint="Leave empty to use the website’s"><TextArea value={f.description} onChange={set('description')} rows={5} placeholder={(p.sh_description || '').slice(0, 200)} /></Field>
        <Field label="Image link" hint="Leave empty to use the website photo"><Input value={f.image_url} onChange={set('image_url')} placeholder={p.sh_image || ''} /></Field>
        <Field label="Hero video on the TV" hint={`${tagged.length} videos are tagged with this product (Video library).`}>
          <Select value={f.video_id} onChange={set('video_id')}><option value="">First landscape tagged video</option>{tagged.map((v) => <option key={v.id} value={v.id}>{v.name || v.credit}</option>)}</Select>
        </Field>
      </div>
    </Sheet>
  );
}
