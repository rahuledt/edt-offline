// D08 · Products — synced from edtworld.com (Shopify), with store overrides.
import React, { useMemo, useState } from 'react';
import { RefreshCw, Plus, Search, ArrowRight, ArrowRight as ArrowRightIcon, ArrowLeft, Star, X, Upload, RotateCcw, FileText, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Toggle, Tag, Img } from '../ui/kit.jsx';
import { formatPrice, sized } from '../lib/displayDefaults.js';
import { PageHead, Field, Input, TextArea, Select, Sheet, Notice, Empty } from './dui.jsx';
import { adminApi, must, notifyDevices } from './api.js';
import { uploadImage } from './images.js';
import { reportFromFile, removeReportFiles } from './reports.js';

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
      setMsg({ text: `Synced ${r.total} products from ${r.shop.replace(/^https?:\/\//, '')} — ${r.added} new (off until you switch them on), ${r.updated} updated.${r.reviews?.withRating != null ? ` Ratings found for ${r.reviews.withRating} of ${r.reviews.checked} products on tablets.` : ''}` });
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
            const overrides = ['title', 'tagline', 'price', 'image_url', 'description'].filter((k) => p[k] !== null && p[k] !== '').length + (p.bullets?.length ? 1 : 0) + ((p.gallery || []).length ? 1 : 0);
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '10px 0', borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
                <Img src={sized((p.gallery || [])[0] || p.image_url || p.sh_image, 160)} fit="contain" style={{ width: 56, height: 56, flex: 'none' }} />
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
  const shopify = (Array.isArray(p.sh_images) && p.sh_images.length ? p.sh_images : [p.sh_image]).filter(Boolean);
  const [gallery, setGallery] = useState((p.gallery || []).length ? p.gallery : (p.image_url ? [p.image_url, ...shopify.filter((u) => u !== p.image_url)] : shopify));
  const [custom, setCustom] = useState((p.gallery || []).length > 0 || Boolean(p.image_url));
  const edit = (g) => { setGallery(g); setCustom(true); };
  const [reports, setReports] = useState(Array.isArray(p.reports) ? p.reports : []);
  const [specs, setSpecs] = useState(Array.isArray(p.specs) && p.specs.length ? p.specs : []);
  const [compareLabel, setCompareLabel] = useState(p.compare_label || '');
  const [compareLabel2, setCompareLabel2] = useState(p.compare_label2 || '');
  const [compareImages, setCompareImages] = useState([p.compare_image || '', p.compare_image2 || '']);
  const [hidden, setHidden] = useState(p.hidden_reviews || []);
  const [cutout, setCutout] = useState(p.cutout_url || '');
  const [dropped, setDropped] = useState([]);
  const save = async () => {
    // Someone else (or Claude) may have changed this product since this page was opened.
    // Don't silently overwrite their changes with the older copy shown here.
    const WATCH = { specs: 'comparison', compare_label: 'comparison', compare_label2: 'comparison', compare_image: 'comparison pictures', compare_image2: 'comparison pictures', gallery: 'photos', cutout_url: 'cut-out', title: 'name', price: 'price', tagline: 'tagline', bullets: 'key points', reports: 'test reports' };
    const { data: now } = await supabase.from('products').select(Object.keys(WATCH).join(',')).eq('id', p.id).maybeSingle();
    if (now) {
      const changed = [...new Set(Object.keys(WATCH).filter((k) => JSON.stringify(now[k] ?? null) !== JSON.stringify(p[k] ?? null)).map((k) => WATCH[k]))];
      if (changed.length && !window.confirm(`This product’s ${changed.join(', ')} changed since you opened it. Saving now replaces those changes with what’s on this page.\n\nPress Cancel, then reload the dashboard to see the latest.`)) return;
    }
    must(await supabase.from('products').update({
      title: f.title.trim() || null, tagline: f.tagline.trim() || null, price: f.price === '' ? null : Number(f.price), image_url: null,
      gallery: custom ? gallery : [],
      specs: specs.map((r) => ({ label: (r.label || '').trim(), value: (r.value || '').trim(), alt: (r.alt || '').trim(), alt2: (r.alt2 || '').trim() })).filter((r) => r.label),
      compare_label: compareLabel.trim() || null,
      compare_label2: compareLabel2.trim() || null,
      compare_image: compareImages[0] || null,
      compare_image2: compareImages[1] || null,
      hidden_reviews: hidden,
      cutout_url: cutout || null,
      reports: reports.map((r) => ({ ...r, title: (r.title || '').trim() || 'Test report', lab: (r.lab || '').trim(), date: (r.date || '').trim() })),
      description: f.description.trim() || null, bullets: f.bullets.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6), sort: Number(f.sort) || 100,
      video_id: f.video_id || null, active: f.active,
    }).eq('id', p.id));
    for (const r of dropped) await removeReportFiles(r).catch(() => {});
    await reload(['products']); notifyDevices(); onClose();
  };
  const remove = async () => { if (window.confirm('Delete this product?')) { must(await supabase.from('products').delete().eq('id', p.id)); await reload(['products']); notifyDevices(); onClose(); } };
  return (
    <Sheet title={ptitle(p)} eyebrow={p.source === 'manual' ? 'Manual product' : 'From Shopify · empty fields use the website'} onClose={onClose}
      footer={<>{p.source === 'manual' && <Btn kind="light" onClick={remove}>Delete</Btn>}<Btn kind="dark" onClick={save}>Save</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><div style={{ flex: 1 }}><Text size={15}>Show on tablets</Text><Data size={10}>Products and Watch</Data></div><Toggle on={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active" /></div>
        <Gallery gallery={gallery} shopify={shopify} custom={custom} productId={p.id} onChange={edit} onReset={() => { setGallery(shopify); setCustom(false); }}
          preview={{ title: f.title || p.sh_title || 'Product', price: f.price === '' ? p.sh_price : Number(f.price), tagline: f.tagline }} />
        <Cutout url={cutout} productId={p.id} onChange={setCutout} />
        <Field label="Title" hint={p.sh_title ? `Website: ${p.sh_title}` : null}><Input value={f.title} onChange={set('title')} placeholder={p.sh_title || ''} /></Field>
        <Field label="Tagline" hint="One short line under the name, e.g. “The glass air fryer”"><Input value={f.tagline} onChange={set('tagline')} /></Field>
        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Price (₹)" hint={p.sh_price ? `Website: ${formatPrice(p.sh_price)}` : null} style={{ flex: 1 }}><Input type="number" value={f.price} onChange={set('price')} placeholder={p.sh_price ?? ''} /></Field>
          <Field label="Order" hint="Lower shows first" style={{ width: 120 }}><Input type="number" value={f.sort} onChange={set('sort')} /></Field>
        </div>
        <Field label="Key points" hint="One per line, 3–4 lines. Shown as numbered points on the tablet."><TextArea value={f.bullets} onChange={set('bullets')} rows={4} /></Field>
        <Field label="Description" hint="Leave empty to use the website’s"><TextArea value={f.description} onChange={set('description')} rows={5} placeholder={(p.sh_description || '').slice(0, 200)} /></Field>
        <Specs specs={specs} onChange={setSpecs} label={compareLabel} onLabel={setCompareLabel} label2={compareLabel2} onLabel2={setCompareLabel2} images={compareImages} onImages={setCompareImages} folder={`products/${p.id}/compare`} name={ptitle(p)} />
        <ReviewsField product={p} hidden={hidden} onChange={setHidden} />
        <Reports reports={reports} productId={p.id} onChange={setReports} onDrop={(r) => setDropped((d) => [...d, r])} />
        <ProductVideos product={p} videos={videos} reload={reload} />
        <Field label="Hero video on the TV" hint={`${tagged.length} videos are tagged with this product (Video library).`}>
          <Select value={f.video_id} onChange={set('video_id')}><option value="">First landscape tagged video</option>{tagged.map((v) => <option key={v.id} value={v.id}>{v.name || v.credit}</option>)}</Select>
        </Field>
      </div>
    </Sheet>
  );
}

// The product alone, no background: the tablet's product grid and home use it.
function Cutout({ url, productId, onChange }) {
  const ref = React.useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const add = async (file) => {
    if (!file) return;
    setErr(''); setBusy(true);
    try { onChange(await uploadImage(file, `products/${productId}/cutout`)); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', paddingBottom: 18, borderBottom: `1px solid ${C.line}` }}>
      <div style={{ width: 120, height: 120, flex: 'none', position: 'relative', background: C.wh, border: `1px solid ${C.line}` }}>
        {url ? <Img src={url} fit="contain" style={{ position: 'absolute', inset: 8, background: 'transparent' }} /> : <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><Data size={10}>None</Data></div>}
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div><Data size={10}>Cut-out</Data><Text size={12} color={C.clay}>The product alone on a see-through background (PNG or WebP). Shown on white in the tablet’s product list and home. Without one, the main photo is used.</Text></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input ref={ref} type="file" accept="image/png,image/webp" style={{ display: 'none' }} onChange={(e) => { add(e.target.files[0]); e.target.value = ''; }} />
          <Btn kind="light" h={38} icon={<Upload size={14} />} disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Uploading…' : url ? 'Replace' : 'Upload'}</Btn>
          {url && <Btn kind="light" h={38} icon={<X size={14} />} onClick={() => onChange('')}>Remove</Btn>}
        </div>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </div>
  );
}

// Product photos: order them, pick the first, add your own, drop any.
function Gallery({ gallery, shopify, custom, productId, onChange, onReset, preview }) {
  const ref = React.useRef(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const move = (i, d) => { const n = [...gallery]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const first = (i) => onChange([gallery[i], ...gallery.filter((_, k) => k !== i)]);
  const remove = (i) => onChange(gallery.filter((_, k) => k !== i));
  const unused = shopify.filter((u) => !gallery.includes(u));
  const add = async (files) => {
    const list = [...files]; setErr('');
    const urls = [];
    for (const [i, file] of list.entries()) {
      setBusy(`Uploading ${i + 1}/${list.length}…`);
      try { urls.push(await uploadImage(file, `products/${productId}`)); } catch (e) { setErr(e.message); }
    }
    setBusy(''); if (urls.length) onChange([...gallery, ...urls]);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 18, borderBottom: `1px solid ${C.line}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div><Data size={10}>Photos</Data><Text size={12} color={C.clay}>{custom ? 'Your order — the first photo is the main one everywhere.' : 'From the website. Reorder or upload to make your own.'}</Text></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input ref={ref} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          <Btn kind="light" h={38} icon={<Upload size={14} />} onClick={() => ref.current?.click()} disabled={Boolean(busy)}>{busy || 'Upload'}</Btn>
          {custom && <Btn kind="light" h={38} icon={<RotateCcw size={14} />} onClick={onReset} title="Use the website photos again">Website photos</Btn>}
        </div>
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 300px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 10 }}>
          {gallery.map((u, i) => (
            <div key={u} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ position: 'relative', aspectRatio: '1/1', background: C.star, outline: i === 0 ? `2px solid ${C.ch}` : `1px solid ${C.line}`, outlineOffset: -1 }}>
                <Img src={sized(u, 240)} fit="contain" style={{ position: 'absolute', inset: 6, background: 'transparent' }} />
                {i === 0 && <span style={{ position: 'absolute', left: 4, top: 4, background: C.ch, color: C.wh, fontSize: 10, padding: '2px 5px', fontFamily: "'IBM Plex Mono', monospace" }}>MAIN</span>}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <Btn kind="ghost" h={26} icon={<ArrowLeft size={13} />} title="Earlier" onClick={() => move(i, -1)} />
                {i !== 0 && <Btn kind="ghost" h={26} icon={<Star size={13} />} title="Make main photo" onClick={() => first(i)} />}
                <Btn kind="ghost" h={26} icon={<X size={13} />} title="Remove" onClick={() => remove(i)} />
                <Btn kind="ghost" h={26} icon={<ArrowRightIcon size={13} />} title="Later" onClick={() => move(i, 1)} />
              </div>
            </div>
          ))}
          {!gallery.length && <Text size={13} color={C.clay}>No photos — upload one.</Text>}
        </div>
        <div style={{ flex: '0 0 190px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Data size={10}>On the tablet</Data>
          <div style={{ width: 190, aspectRatio: '4/3', background: C.star, position: 'relative' }}><Img src={sized(gallery[0], 400)} fit="contain" style={{ position: 'absolute', inset: 8, background: 'transparent' }} /></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><Text size={14} weight={500} lh={1.2}>{preview.title.replace(/\s+[-–|].*$/, '')}</Text><Data color={C.ch} size={11}>{formatPrice(preview.price)}</Data></div>
          {preview.tagline && <Text size={12} color={C.clay} lh={1.3}>{preview.tagline}</Text>}
        </div>
      </div>
      {unused.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Data size={10}>Website photos not used · tap to add</Data>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {unused.map((u) => (
              <button key={u} type="button" onClick={() => onChange([...gallery, u])} style={{ width: 56, height: 56, padding: 0, border: `1px dashed ${C.dune}`, background: C.wh, cursor: 'pointer', position: 'relative' }}>
                <Img src={sized(u, 120)} fit="contain" style={{ position: 'absolute', inset: 3, background: 'transparent', opacity: 0.7 }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Test reports: lab certificates customers can read on the tablet.
function Reports({ reports, productId, onChange, onDrop }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const add = async (files) => {
    setErr('');
    const out = [];
    for (const f of [...files]) {
      try { setBusy(`${f.name} · starting…`); out.push(await reportFromFile(f, productId, (t) => setBusy(`${f.name} · ${t}`))); } catch (e) { setErr(e.message); }
    }
    setBusy(''); if (out.length) onChange([...reports, ...out]);
  };
  const upd = (i, k, v) => onChange(reports.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i, d) => { const n = [...reports]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const drop = (i) => { if (!window.confirm(`Remove “${reports[i].title}”?`)) return; onDrop(reports[i]); onChange(reports.filter((_, j) => j !== i)); };
  return (
    <Field label={`Test reports · ${reports.length}`} hint="Lab tests and certificates (PDF or photos). Customers open them on the tablet under Reports. Up to 20 pages per PDF.">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {reports.map((r, i) => (
          <div key={r.id} style={{ display: 'flex', gap: 12, padding: 10, border: `1px solid ${C.line}`, alignItems: 'flex-start' }}>
            <a href={r.pdf || r.pages?.[0]} target="_blank" rel="noreferrer" style={{ width: 64, height: 84, flex: 'none', background: C.star, position: 'relative', display: 'block' }}>
              <Img src={r.pages?.[0]} fit="cover" style={{ position: 'absolute', inset: 0 }} />
            </a>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Input value={r.title} onChange={(e) => upd(i, 'title', e.target.value)} placeholder="e.g. PFAS-free test" />
              <div style={{ display: 'flex', gap: 6 }}>
                <Input value={r.lab || ''} onChange={(e) => upd(i, 'lab', e.target.value)} placeholder="Lab (e.g. SGS)" style={{ flex: 1 }} />
                <Input value={r.date || ''} onChange={(e) => upd(i, 'date', e.target.value)} placeholder="Date (e.g. Mar 2026)" style={{ width: 150 }} />
              </div>
              <Data size={10}>{`${(r.pages || []).length} page${(r.pages || []).length === 1 ? '' : 's'}${r.totalPages > (r.pages || []).length ? ` shown of ${r.totalPages}` : ''}${r.pdf ? ' · PDF' : ''}`}</Data>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <button type="button" onClick={() => move(i, -1)} disabled={!i} style={iconBtn} title="Move up"><ArrowLeft size={14} style={{ transform: 'rotate(90deg)' }} /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === reports.length - 1} style={iconBtn} title="Move down"><ArrowLeft size={14} style={{ transform: 'rotate(-90deg)' }} /></button>
              <button type="button" onClick={() => drop(i)} style={iconBtn} title="Remove"><X size={14} /></button>
            </div>
          </div>
        ))}
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, border: `1px dashed ${C.dune}`, cursor: busy ? 'wait' : 'pointer', color: C.ch }}>
          <FileText size={16} /><Data color={C.ch} size={11}>{busy || 'Add test report (PDF or photo)'}</Data>
          <input type="file" accept="application/pdf,image/*" multiple disabled={Boolean(busy)} style={{ display: 'none' }} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        </label>
        {err && <Text size={13} color={C.or}>{err}</Text>}
      </div>
    </Field>
  );
}
const iconBtn = { width: 28, height: 28, display: 'grid', placeItems: 'center', background: C.wh, border: `1px solid ${C.line}`, cursor: 'pointer', padding: 0 };

// Compare: rows like "Bowl material — Borosilicate glass — Non-stick coated metal".
function Specs({ specs, onChange, label, onLabel, label2, onLabel2, images = ['', ''], onImages, folder, name }) {
  const upd = (i, k, v) => onChange(specs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = () => onChange([...specs, { label: '', value: '', alt: '', alt2: '' }]);
  const drop = (i) => onChange(specs.filter((_, j) => j !== i));
  const move = (i, d) => { const n = [...specs]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const cols = '1.3fr 1fr 1fr 1fr 92px';
  return (
    <Field label={`Compare · ${specs.length} rows`} hint="Shown on the tablet’s Compare screen. Write Yes or No to show a tick or a cross. Name up to two typical alternatives (e.g. Ceramic coated air fryer, Regular air fryer) and fill their columns. EDT products with the same row names also line up side by side.">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 6, alignItems: 'end' }}>
          <span /><span />
          {[0, 1].map((n) => (
            <div key={n} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <AltPicture url={images[n]} folder={folder} onChange={(u) => onImages(images.map((x, k) => (k === n ? u : x)))} />
              {n === 0
                ? <Input value={label} onChange={(e) => onLabel(e.target.value)} placeholder="Alternative 1, e.g. Ceramic coated" />
                : <Input value={label2} onChange={(e) => onLabel2(e.target.value)} placeholder="Alternative 2 (optional)" />}
            </div>
          ))}
          <span />
        </div>
        {specs.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 6 }}><Data size={9}>Row</Data><Data size={9}>{name}</Data><Data size={9}>{label || 'Alternative 1'}</Data><Data size={9}>{label2 || 'Alternative 2'}</Data><span /></div>}
        {specs.map((r, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: cols, gap: 6 }}>
            <Input value={r.label} onChange={(e) => upd(i, 'label', e.target.value)} placeholder="Bowl material" />
            <Input value={r.value} onChange={(e) => upd(i, 'value', e.target.value)} placeholder="Yes" />
            <Input value={r.alt || ''} onChange={(e) => upd(i, 'alt', e.target.value)} placeholder="No" />
            <Input value={r.alt2 || ''} onChange={(e) => upd(i, 'alt2', e.target.value)} placeholder={label2 ? 'No' : '—'} disabled={!label2 && !r.alt2} />
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" onClick={() => move(i, -1)} disabled={!i} style={iconBtn} title="Up"><ArrowLeft size={14} style={{ transform: 'rotate(90deg)' }} /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === specs.length - 1} style={iconBtn} title="Down"><ArrowLeft size={14} style={{ transform: 'rotate(-90deg)' }} /></button>
              <button type="button" onClick={() => drop(i)} style={iconBtn} title="Remove"><X size={14} /></button>
            </div>
          </div>
        ))}
        <Btn kind="light" h={40} icon={<Plus size={15} />} onClick={add} style={{ alignSelf: 'flex-start' }}>Add row</Btn>
      </div>
    </Field>
  );
}

// Reviews come from the website (Loox) when products sync. Hide any you don't want on the tablet.
function ReviewsField({ product: p, hidden, onChange }) {
  const list = Array.isArray(p.sh_reviews) ? p.sh_reviews : [];
  const shownByRule = (r) => (r.rating || 0) >= 4 && String(r.text || '').trim().length >= 12;
  if (!p.sh_rating && !list.length) return <Field label="Reviews" hint="None found on the website yet — they’re fetched with “Sync from website”."><span /></Field>;
  return (
    <Field label={`Reviews · ${p.sh_rating ? `${Number(p.sh_rating).toFixed(1)} ★ from ${p.sh_review_count || 0}` : 'no rating'}`} hint="From edtworld.com. The tablet shows the rating and these featured reviews (4★ and up). Tap to hide one.">
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 280, overflowY: 'auto', border: `1px solid ${C.line}` }}>
        {list.map((r) => {
          const off = hidden.includes(r.id) || !shownByRule(r);
          return (
            <button key={r.id} type="button" disabled={!shownByRule(r)} onClick={() => onChange(hidden.includes(r.id) ? hidden.filter((x) => x !== r.id) : [...hidden, r.id])}
              style={{ display: 'flex', gap: 10, alignItems: 'flex-start', textAlign: 'left', padding: '10px 12px', border: 0, borderBottom: `1px solid ${C.line}`, background: off ? C.star : C.wh, opacity: off ? 0.55 : 1, cursor: shownByRule(r) ? 'pointer' : 'not-allowed' }}>
              <Data color={C.ch} size={11} style={{ width: 30, flex: 'none' }}>{`${r.rating}★`}</Data>
              <div style={{ flex: 1, minWidth: 0 }}><Text size={13} lh={1.35}>{String(r.text || '').slice(0, 160)}</Text><Data size={9}>{`${r.author || ''}${!shownByRule(r) ? ' · not shown (under 4★ or too short)' : hidden.includes(r.id) ? ' · hidden' : ' · on the tablet'}`}</Data></div>
            </button>
          );
        })}
      </div>
    </Field>
  );
}

// This product's videos in one place: turn one off everywhere, take it off
// this product, or bring more in from the library. Changes save straight away.
function ProductVideos({ product: p, videos, reload }) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('');
  const mine = videos.filter((v) => (v.product_ids || []).includes(p.id));
  const others = videos.filter((v) => !(v.product_ids || []).includes(p.id));
  const apply = async (id, patch, note) => {
    setBusy(note);
    try { must(await supabase.from('media').update(patch).eq('id', id)); await reload(['media']); notifyDevices(); } finally { setBusy(''); }
  };
  const thumb = (v) => (v.thumb_url
    ? <img src={v.thumb_url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    : <video src={`${v.url}#t=0.6`} muted preload="metadata" playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />);
  return (
    <Field label={`Videos for this product · ${mine.length}`} hint="These play on this product on the tablet, in the Watch feed and in assorted loops. Changes here save straight away.">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 10 }}>
        {mine.map((v) => (
          <div key={v.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ position: 'relative', aspectRatio: '9/16', background: C.ch, overflow: 'hidden', opacity: v.hidden ? 0.45 : 1 }}>
              {thumb(v)}
              <button type="button" title={v.hidden ? 'Turn on' : 'Turn off everywhere'} onClick={() => apply(v.id, { hidden: !v.hidden }, v.hidden ? 'Turning on…' : 'Turning off…')}
                style={{ position: 'absolute', right: 4, bottom: 4, width: 26, height: 26, border: 0, cursor: 'pointer', background: v.hidden ? C.or : 'rgba(19,19,19,.65)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{v.hidden ? <EyeOff size={13} color={C.wh} /> : <Eye size={13} color={C.wh} />}</button>
              <button type="button" title="Take off this product" onClick={() => apply(v.id, { product_ids: (v.product_ids || []).filter((x) => x !== p.id) }, 'Removing…')}
                style={{ position: 'absolute', right: 4, top: 4, width: 24, height: 24, border: 0, cursor: 'pointer', background: 'rgba(255,255,255,.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={13} color={C.ch} /></button>
            </div>
            <Data size={9}>{v.hidden ? 'Off everywhere' : (v.source || '')}</Data>
          </div>
        ))}
        <button type="button" onClick={() => setAdding(!adding)} style={{ aspectRatio: '9/16', border: `1px dashed ${C.clay}`, background: 'transparent', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Plus size={18} color={C.ch} /><Data size={10}>{adding ? 'Done' : 'Add videos'}</Data>
        </button>
      </div>
      {busy && <Data size={10}>{busy}</Data>}
      {adding && (
        <div style={{ marginTop: 12, padding: 12, background: C.star, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Data size={10}>{`Tap a video to add it to ${ptitle(p)}. Untagged videos come first.`}</Data>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
            {[...others].sort((a, b) => (a.product_ids || []).length - (b.product_ids || []).length).map((v) => (
              <button key={v.id} type="button" title={v.name || ''} onClick={() => apply(v.id, { product_ids: [...(v.product_ids || []), p.id] }, 'Adding…')}
                style={{ position: 'relative', aspectRatio: '9/16', padding: 0, border: 0, background: C.ch, overflow: 'hidden', cursor: 'pointer', opacity: v.hidden ? 0.45 : 1 }}>
                {thumb(v)}
                {!(v.product_ids || []).length && <span style={{ position: 'absolute', left: 4, bottom: 4, background: C.or, padding: '1px 4px' }}><Data size={8} color={C.wh}>Untagged</Data></span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </Field>
  );
}

// Picture of a typical alternative on the Compare screen (transparent or white background).
function AltPicture({ url, folder, onChange }) {
  const ref = React.useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f) => { if (!f) return; setBusy(true); try { onChange(await uploadImage(f, folder)); } catch (e) { window.alert(e.message); } setBusy(false); };
  return (
    <div style={{ position: 'relative', height: 96, border: `1px dashed ${C.line}`, background: C.wh, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {url ? <img src={url} alt="" style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' }} />
        : <button type="button" onClick={() => ref.current?.click()} style={{ background: 'none', border: 0, cursor: 'pointer', color: C.clay, fontSize: 12 }}>{busy ? 'Uploading…' : '+ Picture'}</button>}
      {url && <div style={{ position: 'absolute', right: 4, top: 4, display: 'flex', gap: 4 }}>
        <button type="button" title="Replace" onClick={() => ref.current?.click()} style={iconBtn}><Upload size={13} /></button>
        <button type="button" title="Remove" onClick={() => onChange('')} style={iconBtn}><X size={13} /></button>
      </div>}
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
