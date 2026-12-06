// Look & text — wallpapers and headlines for every store, with a live preview
// of the real tablet and TV screens.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, RotateCcw, Check } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Chip, Eyebrow, Img } from '../ui/kit.jsx';
import { WALLPAPERS, TEXTS, resolveAppearance } from '../lib/appearance.js';
import { withTabletDefaults } from '../lib/displayDefaults.js';
import { PageHead, Field, Input, TextArea, Notice } from './dui.jsx';
import { must, notifyDevices } from './api.js';
import { uploadImage } from './images.js';
import { Home, Attract } from '../device/tablet/TabletScreen.jsx';
import { Intro } from '../device/tablet/HairTest.jsx';
import { BoothIdle } from '../device/tv/TvScreen.jsx';

const blank = () => ({ wallpapers: {}, texts: {} });

export default function Look({ data, reload }) {
  const [scope, setScope] = useState('all'); // 'all' | store id
  const [deviceId, setDeviceId] = useState(null); // a tablet in that store, or null = whole store
  const [global, setGlobal] = useState(null);
  const [draft, setDraft] = useState(blank());
  const [saved, setSaved] = useState(blank());
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [screen, setScreen] = useState('home');

  useEffect(() => {
    supabase.from('app_settings').select('appearance').eq('id', 1).maybeSingle().then((r) => setGlobal(r.data?.appearance || {}));
  }, []);
  useEffect(() => {
    if (global === null) return;
    const src = deviceId ? (data.devices.find((d) => d.id === deviceId)?.config?.look || {})
      : scope === 'all' ? global : (data.stores.find((s) => s.id === scope)?.appearance || {});
    const v = { wallpapers: { ...(src.wallpapers || {}) }, texts: { ...(src.texts || {}) } };
    setDraft(v); setSaved(v);
  }, [scope, deviceId, global, data.stores, data.devices]);

  const store = data.stores.find((s) => s.id === scope);
  const device = data.devices.find((d) => d.id === deviceId);
  const tablets = data.devices.filter((d) => d.role === 'tablet' && d.store_id === scope);
  const inherited = useMemo(() => (deviceId ? resolveAppearance(global || {}, store?.appearance || {}, store?.name)
    : resolveAppearance(scope === 'all' ? {} : global || {}, {}, store?.name)), [scope, deviceId, global, store]);
  const look = useMemo(() => (deviceId ? resolveAppearance(global || {}, store?.appearance || {}, store?.name, draft)
    : resolveAppearance(scope === 'all' ? draft : global || {}, scope === 'all' ? {} : draft, store?.name)), [scope, deviceId, draft, global, store]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const setWall = (k, v) => setDraft((d) => ({ ...d, wallpapers: { ...d.wallpapers, [k]: v } }));
  const setText = (k, v) => setDraft((d) => ({ ...d, texts: { ...d.texts, [k]: v } }));
  const clearKey = (kind, k) => setDraft((d) => { const n = { ...d[kind] }; delete n[k]; return { ...d, [kind]: n }; });

  const upload = async (k, file) => {
    if (!file) return;
    setBusy(k);
    try { setWall(k, await uploadImage(file, `appearance/${deviceId || scope}`)); } catch (e) { setMsg({ text: e.message, tone: 'error' }); }
    setBusy('');
  };
  const save = async () => {
    const clean = { wallpapers: Object.fromEntries(Object.entries(draft.wallpapers).filter(([, v]) => v)), texts: Object.fromEntries(Object.entries(draft.texts).filter(([, v]) => v !== '')) };
    if (deviceId) { must(await supabase.from('devices').update({ config: { ...(device?.config || {}), look: clean } }).eq('id', deviceId)); await reload(['devices']); notifyDevices([deviceId]); }
    else if (scope === 'all') { must(await supabase.from('app_settings').update({ appearance: clean }).eq('id', 1)); setGlobal(clean); notifyDevices(); }
    else { must(await supabase.from('stores').update({ appearance: clean }).eq('id', scope)); await reload(['stores']); notifyDevices(); }
    setSaved(clean); setDraft(clean);
    setMsg({ text: `Published to ${deviceId ? device?.name : scope === 'all' ? 'every store' : store?.name}. Screens update within a minute.` });
    setTimeout(() => setMsg(null), 4000);
  };

  // Dashboard rows, shaped like the products the tablet gets.
  const sampleProducts = data.products.filter((p) => p.active).slice(0, 8).map((p) => ({
    ...p, title: p.title || p.sh_title || 'Product', image: (p.gallery || [])[0] || p.image_url || p.sh_image || null,
    cutout: p.cutout_url || null, price: Number(p.price ?? p.sh_price) || null, images: [], videoIds: [],
  }));
  const previewProps = {
    modules: withTabletDefaults(device?.config).modules, go: () => {}, tv: { name: 'Window TV' }, products: sampleProducts,
    library: data.media.filter((m) => m.kind === 'video'), store: store || { name: 'Your store' }, featured: null, look,
  };

  return (
    <>
      <PageHead eyebrow="Wallpapers & text on the tablets and TVs" title="Look & text"
        actions={<Btn kind="dark" h={44} onClick={save} disabled={!dirty} icon={dirty ? null : <Check size={16} />}>{dirty ? 'Publish' : 'Published'}</Btn>} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <Chip on={scope === 'all'} onClick={() => { setScope('all'); setDeviceId(null); }}>All stores</Chip>
        {data.stores.map((s) => <Chip key={s.id} on={scope === s.id} onClick={() => { setScope(s.id); setDeviceId(null); }}>{s.name}</Chip>)}
      </div>
      {scope !== 'all' && tablets.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: -12 }}>
          <Data size={10} style={{ marginRight: 4 }}>{`In ${store?.name}`}</Data>
          <Chip on={!deviceId} onClick={() => setDeviceId(null)}>Whole store</Chip>
          {tablets.map((d) => <Chip key={d.id} on={deviceId === d.id} onClick={() => setDeviceId(d.id)}>{d.name}</Chip>)}
        </div>
      )}
      <Text size={13} color={C.clay} style={{ marginTop: -12 }}>{deviceId ? `Only ${device?.name}. Empty fields use ${store?.name}’s look.` : scope === 'all' ? 'Defaults for every store.' : `Only ${store?.name}. Empty fields use “All stores”. Pick a tablet to give it its own home screen.`}</Text>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <div style={{ display: 'flex', gap: 36, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 26, minWidth: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Eyebrow>Wallpapers</Eyebrow>
            {WALLPAPERS.map((w) => (
              <Wallpaper key={w.key} w={w} value={draft.wallpapers[w.key]} fallback={inherited.wallpapers[w.key]} busy={busy === w.key}
                onFile={(f) => upload(w.key, f)} onReset={() => clearKey('wallpapers', w.key)} onFocus={() => setScreen(w.key === 'booth' ? 'booth' : w.key === 'hair' || w.key === 'suki' ? 'hair' : w.key)} />
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Eyebrow>Text</Eyebrow>
            {TEXTS.map((t) => {
              const P = t.multiline ? TextArea : Input;
              return (
                <Field key={t.key} label={t.label} hint={t.hint}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <P value={draft.texts[t.key] ?? ''} placeholder={(scope === 'all' ? t.def : inherited.texts[t.key]) || ''} rows={2}
                      onFocus={() => setScreen(t.key.startsWith('home') ? 'home' : t.key.startsWith('attract') ? 'attract' : t.key.startsWith('hair') || t.key.startsWith('suki') ? 'hair' : 'booth')}
                      onChange={(e) => setText(t.key, e.target.value)} style={t.multiline ? { minHeight: 64 } : undefined} />
                    {draft.texts[t.key] !== undefined && <Btn kind="light" h={44} icon={<RotateCcw size={14} />} title="Use default" onClick={() => clearKey('texts', t.key)} />}
                  </div>
                </Field>
              );
            })}
            <Text size={12} color={C.clay}>Press Enter in a headline for a new line. Empty = default (shown greyed).</Text>
          </div>
        </div>

        <div style={{ flex: '1 1 520px', position: 'sticky', top: 20, display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['home', 'Tablet · home'], ['attract', 'Tablet · attract'], ['hair', 'Tablet · hair test'], ['booth', 'TV · booth']].map(([k, l]) => <Chip key={k} on={screen === k} onClick={() => setScreen(k)}>{l}</Chip>)}
          </div>
          <Preview w={screen === 'booth' ? 1920 : 1280} h={screen === 'booth' ? 1080 : 800}>
            {screen === 'home' && <Home {...previewProps} />}
            {screen === 'attract' && <Attract videos={[]} productById={new Map()} featured={null} look={look} onTouch={() => {}} />}
            {screen === 'hair' && <Intro onStart={() => {}} go={() => {}} look={look} />}
            {screen === 'booth' && <BoothIdle portraits={[]} boothUrl="https://edt-offline.vercel.app/booth" now={0} look={look} />}
          </Preview>
          <Data size={10}>{`Live preview · ${screen === 'booth' ? '1920 × 1080 TV' : '1280 × 800 tablet'}${sampleProducts.length ? '' : ' · switch products on to see them'}`}</Data>
        </div>
      </div>
    </>
  );
}

function Wallpaper({ w, value, fallback, busy, onFile, onReset, onFocus }) {
  const ref = useRef(null);
  return (
    <div onMouseEnter={onFocus} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${C.line}` }}>
      <Img src={value || fallback} style={{ width: 120, height: 75, flex: 'none', opacity: value ? 1 : 0.55 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <Text size={15} lh={1.25}>{w.label}</Text>
        <Data size={10}>{value ? 'Custom' : 'Default'}</Data>
        <Text size={12} color={C.clay} lh={1.35}>{w.hint}</Text>
      </div>
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
      <Btn kind="light" h={40} icon={<Upload size={14} />} onClick={() => { onFocus(); ref.current?.click(); }} disabled={busy}>{busy ? 'Uploading…' : value ? 'Replace' : 'Upload'}</Btn>
      {value && <Btn kind="light" h={40} icon={<RotateCcw size={14} />} title="Use default" onClick={onReset} />}
    </div>
  );
}

// Scales a real device screen into the dashboard.
function Preview({ w, h, children }) {
  const box = useRef(null);
  const [s, setS] = useState(0.4);
  useEffect(() => {
    const fit = () => setS((box.current?.clientWidth || 520) / w);
    fit(); const ro = new ResizeObserver(fit); if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [w]);
  return (
    <div ref={box} style={{ width: '100%', aspectRatio: `${w}/${h}`, position: 'relative', overflow: 'hidden', background: C.ch, boxShadow: `0 0 0 1px ${C.line}`, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transform: `scale(${s})`, transformOrigin: '0 0' }}>
        <div style={{ position: 'absolute', inset: 0, background: C.wh }}>{children}</div>
      </div>
    </div>
  );
}
