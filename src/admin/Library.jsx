// D03/D04 · Video library — Instagram, website and uploads in one place.
// Select videos → add to a loop, tag a product, hide on tablets, remove.
import React, { useMemo, useRef, useState } from 'react';
import { Upload, Instagram, Globe, Link2, Check, Plus, Trash2, EyeOff, Eye, Tag as TagIcon, X, ExternalLink, Film, Store as StoreIcon } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, MONO, Data, Text, Btn, Chip, Eyebrow, Tag, Toggle } from '../ui/kit.jsx';
import { PageHead, Field, Input, Select, Sheet, Notice, Empty } from './dui.jsx';
import { libraryApi, must, notifyDevices } from './api.js';
import { canvasToWebp, extFor } from '../lib/webp.js';

const MAX_MB = 50;
const SOURCES = [['all', 'All', Film], ['instagram', 'Instagram', Instagram], ['website', 'Website', Globe], ['upload', 'Uploads', Upload]];
const ptitle = (p) => (p.title || p.sh_title || 'Untitled').replace(/\s+[-–|].*$/, '');
const catOf = (p) => (/suki|dryer|hair/i.test(`${ptitle(p)} ${p.handle || ''}`) ? 'beauty' : 'kitchen');
const slug = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'file';
const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

// Read duration/size and grab a poster frame from a local video file.
function probe(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.src = url; v.playsInline = true;
    const done = (out) => { URL.revokeObjectURL(url); resolve(out); };
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => {
      try {
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        canvasToWebp(c, 0.8).then((b) => done({ w: v.videoWidth, h: v.videoHeight, duration: v.duration, poster: b }), () => done({ w: v.videoWidth, h: v.videoHeight, duration: v.duration }));
      } catch { done({ w: v.videoWidth, h: v.videoHeight, duration: v.duration }); }
    };
    v.onerror = () => done({});
    setTimeout(() => done({}), 15000);
  });
}

export async function uploadVideo(file, productIds = []) {
  if (!file.type.startsWith('video/')) throw new Error(`${file.name}: only video files`);
  if (file.size > MAX_MB * 1e6) throw new Error(`${file.name} is ${Math.round(file.size / 1e6)} MB — the limit is ${MAX_MB} MB. Export it at 1080p (~8 Mbps).`);
  const meta = await probe(file);
  const base = `videos/${Date.now()}-${slug(file.name)}`;
  const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] || '.mp4').toLowerCase();
  const up = await supabase.storage.from('media').upload(`${base}${ext}`, file, { contentType: file.type, cacheControl: '31536000' });
  if (up.error) throw new Error(`${file.name}: ${up.error.message}`);
  let thumb = null;
  if (meta.poster) {
    const tp = `${base}.${extFor(meta.poster)}`;
    const t = await supabase.storage.from('media').upload(tp, meta.poster, { contentType: meta.poster.type, cacheControl: '31536000' });
    if (!t.error) thumb = supabase.storage.from('media').getPublicUrl(tp).data.publicUrl;
  }
  const url = supabase.storage.from('media').getPublicUrl(`${base}${ext}`).data.publicUrl;
  return must(await supabase.from('media').insert({
    name: file.name.replace(/\.[a-z0-9]+$/i, ''), kind: 'video', source: 'upload', url, storage_path: `${base}${ext}`, size: file.size,
    thumb_url: thumb, width: meta.w || null, height: meta.h || null, duration: meta.duration || null, product_ids: productIds,
  }).select('*').single());
}

export default function Library({ data, reload, go }) {
  const [source, setSource] = useState('all');
  const [prod, setProd] = useState('all'); // product id | 'untagged' | 'hidden' | 'all'
  const [storeF, setStoreF] = useState('all'); // which store's screens
  const [sel, setSel] = useState(new Set());
  const [view, setView] = useState('grid'); // 'grid' | 'products'
  const [sheet, setSheet] = useState(null); // 'instagram' | 'website' | 'link' | 'loop' | 'tag' | { video }
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const fileRef = useRef(null);

  const productById = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);
  const loopsUsing = useMemo(() => { const m = new Map(); for (const l of data.loops) for (const id of l.video_ids || []) m.set(id, (m.get(id) || 0) + 1); return m; }, [data.loops]);
  const videos = data.media.filter((m) => m.kind === 'video');
  const tagged = useMemo(() => { const s = new Map(); for (const v of videos) for (const p of v.product_ids || []) s.set(p, (s.get(p) || 0) + 1); return s; }, [videos]);
  const count = (src) => videos.filter((v) => src === 'all' || (src === 'upload' ? ['upload', 'link'].includes(v.source) : v.source === src)).length;
  const shown = videos.filter((v) => (source === 'all' || (source === 'upload' ? ['upload', 'link'].includes(v.source) : v.source === source))
    && (prod === 'all' ? !v.hidden : prod === 'hidden' ? v.hidden : prod === 'untagged' ? !(v.product_ids || []).length : (v.product_ids || []).includes(prod))
    && (storeF === 'all' || !(v.store_ids || []).length || v.store_ids.includes(storeF)));
  const toggle = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const done = async (text) => { setMsg({ text }); setSel(new Set()); await reload(['media', 'loops']); notifyDevices(); setTimeout(() => setMsg(null), 4000); };

  const onFiles = async (files) => {
    const list = [...files]; const errs = [];
    for (const [i, f] of list.entries()) {
      setBusy(`Uploading ${i + 1}/${list.length} · ${f.name}`);
      try { await uploadVideo(f, prod !== 'all' && productById.has(prod) ? [prod] : []); } catch (e) { errs.push(e.message); }
    }
    setBusy('');
    if (errs.length) setMsg({ text: errs.join(' · '), tone: 'error' }); else await done(`Uploaded ${list.length} video${list.length > 1 ? 's' : ''}`);
    reload(['media']);
  };
  const setHidden = async (hidden, ids = [...sel]) => { must(await supabase.from('media').update({ hidden }).in('id', ids)); await done(hidden ? `Turned off everywhere: tablets, TVs, loops and products` : 'Turned back on'); };
  const removeSel = async () => {
    const rows = videos.filter((v) => sel.has(v.id));
    if (!window.confirm(`Remove ${rows.length} video${rows.length > 1 ? 's' : ''} from the library?`)) return;
    const paths = rows.flatMap((r) => [r.storage_path, r.storage_path?.replace(/\.[a-z0-9]+$/i, '.jpg'), r.storage_path?.replace(/\.[a-z0-9]+$/i, '.webp')]).filter(Boolean);
    if (paths.length) await supabase.storage.from('media').remove(paths);
    for (const l of data.loops) {
      const keep = (l.video_ids || []).filter((id) => !sel.has(id));
      if (keep.length !== (l.video_ids || []).length) must(await supabase.from('loops').update({ video_ids: keep }).eq('id', l.id));
    }
    must(await supabase.from('products').update({ video_id: null }).in('video_id', [...sel]));
    must(await supabase.from('media').delete().in('id', [...sel]));
    await done(`Removed ${rows.length}`);
  };

  const tile = (v) => {
            const on = sel.has(v.id);
            const tags = (v.product_ids || []).map((id) => productById.get(id)).filter(Boolean);
            const Icon = v.source === 'instagram' ? Instagram : v.source === 'website' ? Globe : v.source === 'link' ? Link2 : Upload;
            return (
              <div key={v.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, opacity: v.hidden ? 0.55 : 1 }}>
                <div onClick={() => setSheet({ video: v })} style={{ position: 'relative', aspectRatio: '9/16', overflow: 'hidden', background: C.ch, cursor: 'pointer', outline: on ? `2px solid ${C.ch}` : 'none', outlineOffset: 2 }}>
                  {v.thumb_url ? <img src={v.thumb_url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <video src={`${v.url}#t=0.6`} muted preload="metadata" playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  <button type="button" aria-label={on ? 'Deselect' : 'Select'} onClick={(e) => { e.stopPropagation(); toggle(v.id); }}
                    style={{ position: 'absolute', left: 8, top: 8, width: 26, height: 26, border: 0, cursor: 'pointer', background: on ? C.ch : 'rgba(255,255,255,.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{on && <Check size={16} color={C.wh} />}</button>
                  <span style={{ position: 'absolute', right: 8, top: 8 }}><Icon size={16} color={C.wh} /></span>
                  <span style={{ position: 'absolute', left: 8, bottom: 8 }}><Data color={C.wh} size={10}>{dur(v.duration)}</Data></span>
                  <button type="button" title={v.hidden ? 'Turned off everywhere. Click to turn on' : 'Turn off everywhere'} aria-label={v.hidden ? 'Turn on' : 'Turn off everywhere'} onClick={(e) => { e.stopPropagation(); setHidden(!v.hidden, [v.id]); }}
                    style={{ position: 'absolute', right: 6, bottom: 6, width: 28, height: 28, border: 0, cursor: 'pointer', background: v.hidden ? C.or : 'rgba(19,19,19,.65)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{v.hidden ? <EyeOff size={14} color={C.wh} /> : <Eye size={14} color={C.wh} />}</button>
                  {v.hidden && <span style={{ position: 'absolute', left: 0, right: 0, top: '45%', textAlign: 'center' }}><Data color={C.wh} size={10} style={{ background: 'rgba(19,19,19,.75)', padding: '3px 6px' }}>Off everywhere</Data></span>}
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', minHeight: 20 }}>
                  {tags.length ? tags.slice(0, 2).map((p) => <Tag key={p.id} cat={catOf(p)} h={18}>{ptitle(p).split(' ')[0]}</Tag>) : <Data size={10} color={C.or}>Untagged</Data>}
                </div>
                <Data size={10}>{[(v.store_ids || []).length ? `Only ${(v.store_ids || []).map((id) => data.stores.find((st) => st.id === id)?.name).filter(Boolean).join(', ')}` : null, v.credit, loopsUsing.get(v.id) ? `${loopsUsing.get(v.id)} loop${loopsUsing.get(v.id) > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ') || ' '}</Data>
              </div>
            );
  };
  // Group by product: one section per product (a video tagged with two products shows in both), then untagged.
  const groups = useMemo(() => {
    const out = [];
    for (const p of data.products) {
      const list = shown.filter((v) => (v.product_ids || []).includes(p.id));
      if (list.length) out.push([p.id, ptitle(p), list]);
    }
    const none = shown.filter((v) => !(v.product_ids || []).some((id) => productById.has(id)));
    if (none.length) out.push(['none', 'No product', none]);
    return out;
  }, [shown, data.products, productById]);

  return (
    <>
      <PageHead eyebrow={`${videos.length} videos · 3 sources`} title="Video library"
        actions={<>
          <Btn kind="light" h={44} icon={<Instagram size={16} />} onClick={() => setSheet('instagram')}>Instagram</Btn>
          <Btn kind="light" h={44} icon={<Globe size={16} />} onClick={() => setSheet('website')}>Website</Btn>
          <Btn kind="light" h={44} icon={<Link2 size={16} />} onClick={() => setSheet('link')}>Link</Btn>
          <Btn kind="dark" h={44} icon={<Upload size={16} />} onClick={() => fileRef.current?.click()}>Upload</Btn>
          <input ref={fileRef} type="file" multiple accept="video/*" style={{ display: 'none' }} onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
        </>} />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', borderBottom: `1px solid ${C.line}`, marginTop: -8 }}>
        <div style={{ display: 'flex', overflowX: 'auto' }}>
          {SOURCES.map(([id, l, Icon]) => (
            <button key={id} type="button" onClick={() => setSource(id)} style={{ ...MONO, display: 'flex', alignItems: 'center', gap: 8, padding: '0 0 12px', marginRight: 24, background: 'transparent', border: 0, borderBottom: `2px solid ${source === id ? C.ch : 'transparent'}`, color: source === id ? C.ch : C.clay, fontSize: 12, fontWeight: 500, textTransform: 'uppercase', cursor: 'pointer', whiteSpace: 'nowrap' }}>
              <Icon size={15} />{`${l} · ${count(id)}`}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Chip on={prod === 'all'} onClick={() => setProd('all')}>All products</Chip>
        {data.products.filter((p) => tagged.get(p.id) || p.active).slice(0, 14).map((p) => <Chip key={p.id} on={prod === p.id} onClick={() => setProd(p.id)}>{`${ptitle(p).slice(0, 18)} · ${tagged.get(p.id) || 0}`}</Chip>)}
        <Chip on={prod === 'untagged'} onClick={() => setProd('untagged')}>{`Untagged · ${videos.filter((v) => !(v.product_ids || []).length).length}`}</Chip>
        <Chip on={prod === 'hidden'} onClick={() => setProd('hidden')}>{`Turned off · ${videos.filter((v) => v.hidden).length}`}</Chip>
        <span style={{ flex: 1 }} />
        <Chip on={view === 'grid'} onClick={() => setView('grid')}>All in a grid</Chip>
        <Chip on={view === 'products'} onClick={() => setView('products')}>Group by product</Chip>
      </div>
      {data.stores.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: -12 }}>
          <Data size={10} style={{ marginRight: 4 }}>Shows in</Data>
          <Chip on={storeF === 'all'} onClick={() => setStoreF('all')}>Every store</Chip>
          {data.stores.map((st) => <Chip key={st.id} on={storeF === st.id} onClick={() => setStoreF(st.id)}>{st.name}</Chip>)}
        </div>
      )}
      {busy && <Notice>{busy}</Notice>}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {shown.length === 0 ? (
        <Empty title={videos.length ? 'Nothing matches these filters.' : 'Your library is empty.'}
          action={!videos.length && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Btn kind="dark" h={44} onClick={() => setSheet('website')}>Import from the website</Btn><Btn kind="light" h={44} onClick={() => setSheet('instagram')}>Import from Instagram</Btn></div>}>
          {!videos.length && 'Bring in product videos from edtworld.com, reels from Instagram, or upload films. Then tag each with its product.'}
        </Empty>
      ) : (
        <>
          {view === 'grid' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '18px 14px', paddingBottom: sel.size ? 90 : 0 }}>{shown.map(tile)}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 28, paddingBottom: sel.size ? 90 : 0 }}>
              {groups.map(([key, title, list]) => (
                <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, borderBottom: `1px solid ${C.line}`, paddingBottom: 8 }}>
                    <Text size={18} weight={500}>{title}</Text><Data size={11}>{`${list.length} video${list.length === 1 ? '' : 's'}`}</Data>
                    <span style={{ flex: 1 }} />
                    <button type="button" onClick={() => setSel((cur) => { const n = new Set(cur); const all = list.every((v) => n.has(v.id)); list.forEach((v) => (all ? n.delete(v.id) : n.add(v.id))); return n; })} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: C.clay, textDecoration: 'underline', fontSize: 12 }}>{list.every((v) => sel.has(v.id)) ? 'Clear' : 'Select all'}</button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '18px 14px' }}>{list.map(tile)}</div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {sel.size > 0 && (
        <div className="edt-in" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 20, zIndex: 30, background: C.ch, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', maxWidth: 'calc(100vw - 24px)', boxSizing: 'border-box' }}>
          <Data color={C.wh} size={12}>{`${sel.size} selected`}</Data>
          <span style={{ width: 1, height: 24, background: '#3A3A36' }} />
          <Btn kind="white" h={40} icon={<Plus size={14} />} onClick={() => setSheet('loop')}>Add to loop</Btn>
          <Btn kind="ondark" h={40} icon={<TagIcon size={14} />} onClick={() => setSheet('tag')}>Tag product</Btn>
          {data.stores.length > 0 && <Btn kind="ondark" h={40} icon={<StoreIcon size={14} />} onClick={() => setSheet('stores')}>Stores</Btn>}
          {prod === 'hidden' ? <Btn kind="ondark" h={40} icon={<Eye size={14} />} onClick={() => setHidden(false)}>Turn on</Btn> : <Btn kind="ondark" h={40} icon={<EyeOff size={14} />} onClick={() => setHidden(true)} title="Stops it on every tablet and TV, in loops and as a product video. It stays in the library">Turn off everywhere</Btn>}
          <Btn kind="ondark" h={40} icon={<Trash2 size={14} />} onClick={removeSel}>Remove</Btn>
          <button type="button" aria-label="Clear selection" onClick={() => setSel(new Set())} style={{ background: 'transparent', border: 0, cursor: 'pointer', padding: 4 }}><X size={18} color={C.dune} /></button>
        </div>
      )}

      {sheet === 'instagram' && <InstagramSheet products={data.products} onClose={() => setSheet(null)} onDone={done} />}
      {sheet === 'website' && <WebsiteSheet products={data.products} onClose={() => setSheet(null)} onDone={done} />}
      {sheet === 'link' && <LinkSheet products={data.products} onClose={() => setSheet(null)} onDone={done} />}
      {sheet === 'loop' && <AddToLoopSheet loops={data.loops} ids={[...sel]} onClose={() => setSheet(null)} onDone={done} go={go} />}
      {sheet === 'stores' && <StoresSheet stores={data.stores} rows={videos.filter((v) => sel.has(v.id))} onClose={() => setSheet(null)} onDone={done} />}
      {sheet === 'tag' && <TagSheet products={data.products} rows={videos.filter((v) => sel.has(v.id))} onClose={() => setSheet(null)} onDone={done} />}
      {sheet?.video && <VideoSheet video={sheet.video} products={data.products} stores={data.stores} onClose={() => setSheet(null)} onDone={done} />}
    </>
  );
}

// ---------- product picker ----------
function ProductPicker({ products, value, onChange }) {
  const list = products.filter((p) => p.active || value.includes(p.id));
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {(list.length ? list : products).map((p) => {
        const on = value.includes(p.id);
        return <Chip key={p.id} on={on} onClick={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])}>{ptitle(p).slice(0, 24)}</Chip>;
      })}
    </div>
  );
}

// ---------- D04 Instagram ----------
function InstagramSheet({ products, onClose, onDone }) {
  const [kind, setKind] = useState('own');
  const [state, setState] = useState({ loading: true });
  const [pick, setPick] = useState(new Map()); // id → true
  const [tagIds, setTagIds] = useState([]); // products for the reels being imported (none unless staff pick)
  const [ack, setAck] = useState(false);
  const [progress, setProgress] = useState('');
  const productById = new Map(products.map((p) => [p.id, p]));

  const load = async (k = kind) => {
    setState({ loading: true });
    try { const r = await libraryApi('instagram', { kind: k }); setState({ ...r, loading: false }); } catch (e) { setState({ error: e.message, loading: false }); }
  };
  React.useEffect(() => { load(kind); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = state.items || [];
  const fresh = all.filter((i) => !i.imported);
  // With hundreds of reels: filter by product and hide ones already in the library.
  const [hideIn, setHideIn] = useState(true);
  const items = all.filter((i) => !hideIn || !i.imported);
  const shownFresh = items.filter((i) => !i.imported);
  const allPicked = shownFresh.length > 0 && shownFresh.every((i) => pick.has(i.id));
  const toggleAll = () => setPick((m) => { const n = new Map(m); if (allPicked) shownFresh.forEach((i) => n.delete(i.id)); else shownFresh.forEach((i) => n.set(i.id, true)); return n; });
  const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' }) : '');
  const run = async () => {
    const list = items.filter((i) => pick.has(i.id));
    let ok = 0; const errs = [];
    for (const [n, it] of list.entries()) {
      setProgress(`Copying ${n + 1}/${list.length}…`);
      try { await libraryApi('importInstagram', { item: it, productIds: tagIds }); ok++; } catch (e) { errs.push(e.message); }
    }
    setProgress('');
    if (errs.length) setState((s) => ({ ...s, error: errs[0] }));
    await onDone(`Imported ${ok} reel${ok === 1 ? '' : 's'}`);
    if (!errs.length) onClose();
  };
  const needsAck = kind === 'tagged' && pick.size > 0;

  return (
    <Sheet title={state.connected === false ? 'Connect Instagram.' : state.loading || state.error ? 'Instagram' : `${all.length} reels · ${fresh.length} new.`} eyebrow="Import from Instagram" onClose={onClose} width={880}
      footer={state.connected !== false && <>
        <Data size={11} style={{ marginRight: 'auto' }}>{progress || `${pick.size} selected · copied into the library`}</Data>
        <Btn kind="light" onClick={onClose}>Cancel</Btn>
        <Btn kind="dark" onClick={run} disabled={!pick.size || Boolean(progress) || (needsAck && !ack)}>{`Import ${pick.size || ''}`}</Btn>
      </>}>
      {state.connected === false ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Text size={15} lh={1.5}>Instagram only shares reels with apps you connect through Meta. One-time setup, about 15 minutes. No Facebook Page needed:</Text>
          {['Sign in to developers.facebook.com with any Facebook account and create an app with the “Manage messaging & content on Instagram” use case, owned by EDT’s business portfolio.', 'Open Instagram → API setup with Unified login, add @edt.world as an Instagram Tester and accept the invite on instagram.com.', 'Click Generate token (with instagram_business_basic) and copy it — it’s shown once.', 'In Vercel → edt-offline → Settings → Environment Variables, add INSTAGRAM_ACCESS_TOKEN, then redeploy.'].map((t, i) => (
            <div key={t} style={{ display: 'flex', gap: 14 }}><Data color={C.or} size={12}>{String(i + 1).padStart(2, '0')}</Data><Text size={14} lh={1.5}>{t}</Text></div>
          ))}
          <Notice>Until then, use Upload or paste a link — reels you download from Instagram upload just like any other video.</Notice>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 6 }}><Chip on={kind === 'own'} onClick={() => setKind('own')}>Our posts</Chip><Chip on={kind === 'tagged'} onClick={() => setKind('tagged')}>Tagged @edt.world</Chip></div>
          {!state.loading && all.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <Data size={11}>{`${hideIn ? fresh.length : all.length} reels`}</Data>
              <span style={{ flex: 1 }} />
              <Chip on={hideIn} onClick={() => setHideIn((v) => !v)}>{`Hide ${all.length - fresh.length} already in library`}</Chip>
              <Btn kind="light" h={36} onClick={toggleAll} disabled={!shownFresh.length}>{allPicked ? 'Clear these' : `Select these ${shownFresh.length}`}</Btn>
            </div>
          )}
          {state.loading && <Data>Loading all reels… this can take a few seconds</Data>}
          {state.error && <Notice tone="error">{state.error}</Notice>}
          {!state.loading && !items.length && !state.error && <Text color={C.clay}>{all.length ? 'No reels match this filter.' : 'No reels here.'}</Text>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 12 }}>
            {items.map((it) => {
              const on = pick.has(it.id);
              return (
                <div key={it.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, opacity: it.imported ? 0.5 : 1 }}>
                  <button type="button" disabled={it.imported} onClick={() => setPick((m) => { const n = new Map(m); if (n.has(it.id)) n.delete(it.id); else n.set(it.id, true); return n; })}
                    style={{ position: 'relative', aspectRatio: '9/16', padding: 0, border: 0, overflow: 'hidden', cursor: it.imported ? 'default' : 'pointer', outline: on ? `2px solid ${C.ch}` : 'none', outlineOffset: 2, background: C.ch }}>
                    {it.thumb && <img src={it.thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    <span style={{ position: 'absolute', left: 8, top: 8, width: 22, height: 22, background: on ? C.ch : 'rgba(255,255,255,.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{(on || it.imported) && <Check size={14} color={on ? C.wh : C.ch} />}</span>
                  </button>
                  <Data size={10} color={C.ch}>{it.imported ? 'In library' : when(it.at)}</Data>
                  {it.caption && <Text size={11} color={C.clay} lh={1.3} style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{it.caption}</Text>}
                </div>
              );
            })}
          </div>
          {kind === 'tagged' && (
            <button type="button" onClick={() => setAck(!ack)} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: C.star, border: 0, padding: 14, textAlign: 'left', cursor: 'pointer' }}>
              <span style={{ width: 20, height: 20, flex: 'none', border: `1.5px solid ${C.ch}`, background: ack ? C.ch : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{ack && <Check size={14} color={C.wh} />}</span>
              <Text size={13} lh={1.45}>These reels belong to other people. I confirm each creator agreed to EDT showing it in our stores.</Text>
            </button>
          )}
          {pick.size > 0 && (
            <div style={{ position: 'sticky', bottom: -1, background: C.wh, borderTop: `1px solid ${C.line}`, padding: '14px 0 4px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Text size={14} weight={500}>{`Product for these ${pick.size} reel${pick.size === 1 ? '' : 's'}`}</Text>
              <ProductPicker products={products} value={tagIds} onChange={setTagIds} />
              <Data size={10}>{tagIds.length ? 'They’ll be tagged with only these products.' : 'No product picked: they come in untagged. Tag them later from the library.'}</Data>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

// ---------- website ----------
function WebsiteSheet({ products, onClose, onDone }) {
  const [state, setState] = useState({ loading: true });
  const [pick, setPick] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [tagIds, setTagIds] = useState([]);
  React.useEffect(() => { libraryApi('website').then((r) => { setState({ ...r, loading: false }); }).catch((e) => setState({ error: e.message, loading: false })); }, []);
  const items = state.items || [];
  const run = async () => {
    setBusy(true);
    try {
      const chosen = items.filter((i) => pick.has(i.externalId)).map((i) => ({ ...i, productIds: tagIds }));
      const r = await libraryApi('importWebsite', { items: chosen });
      await onDone(`Added ${r.added} website video${r.added === 1 ? '' : 's'}`); onClose();
    } catch (e) { setState((s) => ({ ...s, error: e.message })); }
    setBusy(false);
  };
  return (
    <Sheet title={state.loading ? 'Looking at edtworld.com…' : `${items.filter((i) => !i.imported).length} videos on the website.`} eyebrow="Import from the website" onClose={onClose} width={880}
      footer={<><Data size={11} style={{ marginRight: 'auto' }}>{`${pick.size} selected · they stay on Shopify’s CDN`}</Data><Btn kind="light" onClick={onClose}>Cancel</Btn><Btn kind="dark" onClick={run} disabled={!pick.size || busy}>{busy ? 'Adding…' : `Add ${pick.size}`}</Btn></>}>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {!state.loading && !items.length && <Text color={C.clay}>No product videos found. Run “Sync Shopify” under Products first.</Text>}
      {state.filesNote && <Notice>{state.filesNote}</Notice>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 14 }}>
        {items.map((it) => {
          const on = pick.has(it.externalId);
          return (
            <div key={it.externalId} style={{ display: 'flex', flexDirection: 'column', gap: 6, opacity: it.imported ? 0.5 : 1 }}>
              <button type="button" disabled={it.imported} onClick={() => setPick((s) => { const n = new Set(s); if (n.has(it.externalId)) n.delete(it.externalId); else n.add(it.externalId); return n; })}
                style={{ position: 'relative', aspectRatio: it.h > it.w ? '9/16' : '1/1', padding: 0, border: 0, overflow: 'hidden', cursor: 'pointer', outline: on ? `2px solid ${C.ch}` : 'none', outlineOffset: 2, background: C.star }}>
                {it.thumb && <img src={it.thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                <span style={{ position: 'absolute', left: 8, top: 8, width: 22, height: 22, background: on ? C.ch : 'rgba(255,255,255,.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{(on || it.imported) && <Check size={14} color={on ? C.wh : C.ch} />}</span>
                <span style={{ position: 'absolute', left: 8, bottom: 8, background: 'rgba(19,19,19,.7)', padding: '2px 4px' }}><Data color={C.wh} size={10}>{dur(it.duration)}</Data></span>
              </button>
              <Data size={10}>{it.imported ? 'In library' : it.products?.[0] || it.name}</Data>
            </div>
          );
        })}
      </div>
      {pick.size > 0 && (
        <div style={{ position: 'sticky', bottom: -1, background: C.wh, borderTop: `1px solid ${C.line}`, padding: '14px 0 4px', marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Text size={14} weight={500}>{`Product for these ${pick.size} video${pick.size === 1 ? '' : 's'}`}</Text>
          <ProductPicker products={products} value={tagIds} onChange={setTagIds} />
          <Data size={10}>{tagIds.length ? 'They’ll be tagged with only these products.' : 'No product picked: they come in untagged.'}</Data>
        </div>
      )}
    </Sheet>
  );
}

function LinkSheet({ products, onClose, onDone }) {
  const [url, setUrl] = useState(''); const [name, setName] = useState(''); const [ids, setIds] = useState([]); const [err, setErr] = useState('');
  const save = async () => { try { await libraryApi('addLink', { url, name, productIds: ids }); await onDone('Added'); onClose(); } catch (e) { setErr(e.message); } };
  return (
    <Sheet title="Add a video link" eyebrow="Library" onClose={onClose} width={560} footer={<><Btn kind="light" onClick={onClose}>Cancel</Btn><Btn kind="dark" onClick={save} disabled={!url}>Add</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="Direct video link" hint="A link that ends in .mp4 (e.g. from Shopify Files or Google Cloud). YouTube and Instagram page links won’t play — download and upload those."><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/video.mp4" autoFocus /></Field>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Products"><ProductPicker products={products} value={ids} onChange={setIds} /></Field>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Sheet>
  );
}

function AddToLoopSheet({ loops, ids, onClose, onDone, go }) {
  const [target, setTarget] = useState(loops.find((l) => l.mode === 'curated')?.id || 'new');
  const [name, setName] = useState('');
  const save = async () => {
    if (target === 'new') must(await supabase.from('loops').insert({ name: name.trim() || 'New loop', mode: 'curated', video_ids: ids }));
    else { const l = loops.find((x) => x.id === target); must(await supabase.from('loops').update({ video_ids: [...(l.video_ids || []), ...ids.filter((id) => !(l.video_ids || []).includes(id))], mode: 'curated' }).eq('id', l.id)); }
    await onDone(`Added ${ids.length} to the loop`); onClose();
  };
  return (
    <Sheet title="Add to a loop" eyebrow={`${ids.length} videos`} onClose={onClose} width={560} footer={<><Btn kind="light" onClick={() => { onClose(); go('loops'); }}>Open loops</Btn><Btn kind="dark" onClick={save}>Add</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {loops.filter((l) => l.mode === 'curated').map((l) => (
          <Chip key={l.id} on={target === l.id} onClick={() => setTarget(l.id)} style={{ justifyContent: 'space-between', height: 48 }}>{l.name}<span>{(l.video_ids || []).length}</span></Chip>
        ))}
        <Chip on={target === 'new'} onClick={() => setTarget('new')} style={{ height: 48 }}><Plus size={14} />New loop</Chip>
        {target === 'new' && <Field label="Loop name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="SUKI launch week" autoFocus /></Field>}
        <Text size={13} color={C.clay}>Assorted loops pick videos by product automatically — tag the videos instead.</Text>
      </div>
    </Sheet>
  );
}

function StorePicker({ stores, value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <Chip on={!value.length} onClick={() => onChange([])}>Every store</Chip>
      {stores.map((st) => { const on = value.includes(st.id); return <Chip key={st.id} on={on} onClick={() => onChange(on ? value.filter((x) => x !== st.id) : [...value, st.id])}>{st.name}</Chip>; })}
    </div>
  );
}

function StoresSheet({ stores, rows, onClose, onDone }) {
  const [ids, setIds] = useState(rows.length ? (rows[0].store_ids || []) : []);
  const save = async () => { must(await supabase.from('media').update({ store_ids: ids }).in('id', rows.map((r) => r.id))); await onDone(ids.length ? 'Limited to the chosen stores' : 'Shows in every store'); onClose(); };
  return (
    <Sheet title="Which stores show these?" eyebrow={`${rows.length} videos`} onClose={onClose} width={600} footer={<><Btn kind="light" onClick={onClose}>Cancel</Btn><Btn kind="dark" onClick={save}>Save</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <StorePicker stores={stores} value={ids} onChange={setIds} />
        <Text size={13} color={C.clay}>Videos limited to some stores only appear on those stores’ tablets and TVs — in Watch, on products and in loops. To pick exactly what one tablet or TV plays, give it its own loop (Loops → Plays on).</Text>
      </div>
    </Sheet>
  );
}

function TagSheet({ products, rows, onClose, onDone }) {
  const common = rows.length ? (rows[0].product_ids || []).filter((id) => rows.every((r) => (r.product_ids || []).includes(id))) : [];
  const [ids, setIds] = useState(common);
  const [mode, setMode] = useState('replace');
  const save = async () => {
    for (const r of rows) {
      const next = mode === 'add' ? [...new Set([...(r.product_ids || []), ...ids])] : ids;
      must(await supabase.from('media').update({ product_ids: next }).eq('id', r.id));
    }
    await onDone('Tagged'); onClose();
  };
  return (
    <Sheet title="Tag with products" eyebrow={`${rows.length} videos`} onClose={onClose} width={640} footer={<><Btn kind="light" onClick={onClose}>Cancel</Btn><Btn kind="dark" onClick={save}>{mode === 'replace' && !ids.length ? 'Remove all tags' : 'Save'}</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', gap: 6 }}><Chip on={mode === 'replace'} onClick={() => setMode('replace')}>Set these products</Chip><Chip on={mode === 'add'} onClick={() => setMode('add')}>Add to existing tags</Chip></div>
        <ProductPicker products={products} value={ids} onChange={setIds} />
        <Text size={13} color={C.clay}>Tagged videos show on that product on the tablet, in the Watch feed, and in assorted loops. To remove all product tags, choose “Set these products”, pick none, and save.</Text>
      </div>
    </Sheet>
  );
}

function VideoSheet({ video: v, products, stores, onClose, onDone }) {
  const [name, setName] = useState(v.name || '');
  const [storeIds, setStoreIds] = useState(v.store_ids || []);
  const [ids, setIds] = useState(v.product_ids || []);
  const [hidden, setHidden] = useState(Boolean(v.hidden));
  const save = async () => { must(await supabase.from('media').update({ name, product_ids: ids, hidden, store_ids: storeIds }).eq('id', v.id)); await onDone('Saved'); onClose(); };
  return (
    <Sheet title={v.name || 'Video'} eyebrow={`${v.source} · ${v.credit || ''}`} onClose={onClose} width={820} footer={<><Btn kind="dark" onClick={save}>Save</Btn></>}>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        <video src={v.url} poster={v.thumb_url || undefined} controls playsInline style={{ width: 260, maxWidth: '100%', aspectRatio: (v.height > v.width || v.source === 'instagram') ? '9/16' : '16/9', background: C.ch, objectFit: 'contain' }} />
        <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Products"><ProductPicker products={products} value={ids} onChange={setIds} /></Field>
          {stores.length > 0 && <Field label="Shows in"><StorePicker stores={stores} value={storeIds} onChange={setStoreIds} /></Field>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><div style={{ flex: 1 }}><Text size={15}>Turn off everywhere</Text><Data size={10}>Stops it on every tablet and TV, in loops and on products. Stays in the library</Data></div><Toggle on={hidden} onChange={setHidden} label="Off everywhere" /></div>
          {v.caption && <Text size={13} color={C.clay} lh={1.5}>{v.caption}</Text>}
          {v.permalink && <a href={v.permalink} target="_blank" rel="noreferrer" style={{ ...MONO, fontSize: 11, color: C.ch, textTransform: 'uppercase', display: 'inline-flex', gap: 6, alignItems: 'center' }}><ExternalLink size={13} />Open on Instagram</a>}
        </div>
      </div>
    </Sheet>
  );
}
