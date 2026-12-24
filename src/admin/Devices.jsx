// D06/D07 · Stores & screens — pair devices, set up each tablet and TV.
import React, { useMemo, useRef, useState } from 'react';
import { Plus, Monitor, Tablet, Zap, RotateCw, Trash2, Download, X, Upload, BookOpen, Moon } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, MONO, Data, Text, Btn, Eyebrow, Toggle, Chip } from '../ui/kit.jsx';
import { withTvDefaults, withTabletDefaults } from '../lib/displayDefaults.js';
import { PageHead, Field, Input, Select, Sheet, Status, Notice, Segmented, Empty } from './dui.jsx';
import { adminApi, must, notifyDevices } from './api.js';
import { uploadImage } from './images.js';
import { storeNameOf, storeLine, chainsOf } from '../lib/stores.js';
import Updates from './Updates.jsx';
import SetupGuide from './SetupGuide.jsx';
import { isLight, effectCount, defaultOrder } from '../lib/lights.js';

const ptitle = (p) => p.title || p.sh_title || 'Untitled';

export default function Devices({ data, reload }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [storeOpen, setStoreOpen] = useState(null); // store row or {}
  const [guide, setGuide] = useState(false);
  const [flash, setFlash] = useState('');
  const say = (t) => { setFlash(t); setTimeout(() => setFlash(''), 3000); };

  const groups = useMemo(() => {
    const byStore = new Map(data.stores.map((s) => [s.id, { store: s, devices: [] }]));
    const none = { store: { id: null, name: 'No store' }, devices: [] };
    for (const d of data.devices) (byStore.get(d.store_id) || none).devices.push(d);
    // Chains first, each with its locations; then standalone stores; then screens with no store.
    const all = [...byStore.values()];
    const out = chainsOf(data.stores).map((c) => ({ chain: c, items: all.filter((g) => g.store.chain === c).sort((a, b) => a.store.name.localeCompare(b.store.name)) }));
    const alone = all.filter((g) => !g.store.chain);
    if (alone.length) out.push({ chain: null, items: alone });
    if (none.devices.length) out.push({ chain: null, none: true, items: [none] });
    return out;
  }, [data.devices, data.stores]);

  const renameChain = async (chain) => {
    const next = window.prompt('Chain name', chain)?.trim();
    if (!next || next === chain) return;
    try {
      for (const s of data.stores.filter((x) => x.chain === chain)) must(await supabase.from('stores').update({ chain: next, name: storeNameOf({ ...s, chain: next }) }).eq('id', s.id));
      await reload(['stores']); say(`Renamed to ${next}`);
    } catch (e) { say(e.message); }
  };
  const cmd = async (d, type, extra = {}) => {
    try { await adminApi('command', { deviceId: d.id, cmd: { ...extra, type } }); say(`Sent to ${d.name}`); } catch (e) { say(e.message); }
  };

  return (
    <>
      <PageHead eyebrow={`${data.devices.length} screens · ${data.stores.length} stores${chainsOf(data.stores).length ? ` · ${chainsOf(data.stores).length} chain${chainsOf(data.stores).length === 1 ? '' : 's'}` : ''}`} title="Stores & screens"
        actions={<><Btn kind="light" h={44} icon={<BookOpen size={16} />} onClick={() => setGuide(true)}>Setup guide</Btn><Btn kind="light" h={44} onClick={() => setStoreOpen({})}>Add store</Btn><Btn kind="dark" h={44} icon={<Plus size={16} />} onClick={() => setAdding(true)}>Add screen</Btn></>} />
      {flash && <Notice>{flash}</Notice>}
      {!data.stores.length && !data.devices.length && (
        <Empty title="Start with a store." action={<Btn kind="dark" h={44} onClick={() => setStoreOpen({})}>Add store</Btn>}>
          Add each EDT store, then pair its TVs and tablets. Install the app from store.edtlife.com/app.apk — each screen shows a 6-letter code.
        </Empty>
      )}
      {data.devices.length > 0 && <Updates data={data} reload={reload} />}
      {groups.map((g) => (
        <section key={g.chain || (g.none ? 'none' : 'alone')} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {(g.chain || (!g.none && groups.length > 1)) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, borderBottom: `2px solid ${C.ch}`, paddingBottom: 10, flexWrap: 'wrap' }}>
              <Text size={26} lh={1.1}>{g.chain || 'Standalone stores'}</Text>
              <Data size={11} style={{ flex: 1 }}>{g.chain ? `${g.items.length} location${g.items.length === 1 ? '' : 's'} · ${g.items.reduce((n, x) => n + x.devices.length, 0)} screens` : ''}</Data>
              {g.chain && <Btn kind="light" h={36} onClick={() => renameChain(g.chain)}>Rename</Btn>}
              {g.chain && <Btn kind="light" h={36} icon={<Plus size={14} />} onClick={() => setStoreOpen({ chain: g.chain })}>Add location</Btn>}
            </div>
          )}
          {g.items.map(({ store, devices }) => (
        <div key={store.id || 'none'}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Eyebrow>{storeLine(store)}</Eyebrow>
            {store.id && <button type="button" onClick={() => setStoreOpen(store)} style={{ ...MONO, background: 'transparent', border: 0, color: C.clay, fontSize: 11, textTransform: 'uppercase', cursor: 'pointer' }}>Edit store</button>}
          </div>
          {devices.length === 0 && <Text size={14} color={C.clay} style={{ padding: '12px 0' }}>No screens here yet.</Text>}
          {devices.map((d) => {
            const Icon = d.role === 'tablet' ? Tablet : Monitor;
            const linked = d.role === 'tablet' ? data.devices.find((x) => x.id === d.linked_tv_id) : null;
            const s = d.status || {};
            return (
              <div key={d.id} onClick={() => setEditing(d.id)} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 0', borderBottom: `1px solid ${C.line}`, cursor: 'pointer', flexWrap: 'wrap' }}>
                <Icon size={20} />
                <div style={{ flex: '1 1 200px', minWidth: 0 }}><Text size={16} weight={500} lh={1.2}>{d.name}</Text><Status ts={d.last_seen} status={d.status} /></div>
                <Text size={13} color={C.clay} style={{ flex: '1 1 200px' }}>{d.role === 'tablet' ? (linked ? `Controls ${linked.name}` : 'Not linked to a TV') : (s.loop ? `Loop · ${s.loop}` : withTvDefaults(d.config).mode)}</Text>
                <Data size={11}>{d.app_version || ''}</Data>
                <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                  <Btn kind="light" h={36} icon={<Zap size={14} />} title="Identify" onClick={() => cmd(d, 'identify')} />
                  <Btn kind="light" h={36} icon={<RotateCw size={14} />} title="Reload" onClick={() => cmd(d, 'reload')} />
                </div>
              </div>
            );
          })}
        </div>
          ))}
        </section>
      ))}
      {guide && <SetupGuide onClose={() => setGuide(false)} onAdd={() => { setGuide(false); setAdding(true); }} />}
      {adding && <AddDevice onGuide={() => { setAdding(false); setGuide(true); }} stores={data.stores} onClose={() => setAdding(false)} onDone={(dev) => { setAdding(false); reload(['devices']); say(`Paired ${dev.name}`); setEditing(dev.id); }} />}
      {storeOpen && <StoreSheet store={storeOpen} stores={data.stores} onClose={() => setStoreOpen(null)} reload={reload} />}
      {editing && data.devices.find((x) => x.id === editing) && (
        <DeviceSheet device={data.devices.find((x) => x.id === editing)} data={data} reload={reload} onClose={() => setEditing(null)} cmd={cmd} />
      )}
    </>
  );
}

// A store is a location of a chain (Broadway → Bandra) or stands alone.
const NEW_CHAIN = '+new';
function StoreSheet({ store, stores, onClose, reload }) {
  const chains = chainsOf(stores);
  const [kind, setKind] = useState(store.id && !store.chain ? 'alone' : 'chain');
  const [pick, setPick] = useState(store.chain || (chains.length ? chains[0] : NEW_CHAIN));
  const [newChain, setNewChain] = useState('');
  const [area, setArea] = useState(store.area || '');
  const [city, setCity] = useState(store.city || '');
  const [openAt, setOpenAt] = useState(store.open_at || '11:00');
  const [closeAt, setCloseAt] = useState(store.close_at || '22:00');
  const [name, setName] = useState(store.chain ? '' : store.name || '');
  const [err, setErr] = useState('');
  const typed = newChain.trim();
  const chain = kind === 'alone' ? '' : pick === NEW_CHAIN ? (chains.find((c) => c.toLowerCase() === typed.toLowerCase()) || typed) : pick;
  const full = storeNameOf({ chain, area, city, name });
  const twin = stores.find((s) => s.id !== store.id && s.name.toLowerCase() === full.toLowerCase());
  const ok = kind === 'alone' ? name.trim() : chain && (area.trim() || city.trim());
  const save = async () => {
    setErr('');
    if (twin) { setErr(`There is already a store called ${twin.name}. Add the area or mall to tell them apart.`); return; }
    const row = { name: full, chain: chain || null, area: chain ? area.trim() || null : null, city: city.trim() || null, open_at: openAt || '11:00', close_at: closeAt || '22:00' };
    try {
      if (store.id) must(await supabase.from('stores').update(row).eq('id', store.id));
      else must(await supabase.from('stores').insert(row));
      await reload(['stores']); onClose();
    } catch (e) { setErr(e.message); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${store.name}? Its screens stay paired, just without a store.`)) return;
    must(await supabase.from('stores').delete().eq('id', store.id)); await reload(['stores', 'devices']); onClose();
  };
  return (
    <Sheet title={store.id ? store.name : 'New store'} eyebrow="Store" onClose={onClose} width={520}
      footer={<>{store.id && <Btn kind="light" onClick={remove}>Delete</Btn>}<Btn kind="dark" onClick={save} disabled={!ok}>Save</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Segmented value={kind} onChange={setKind} options={[['chain', 'Part of a chain'], ['alone', 'Standalone store']]} />
        {kind === 'chain' ? (
          <>
            <Field label="Chain">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {chains.map((c) => <Chip key={c} on={pick === c} onClick={() => setPick(c)}>{c}</Chip>)}
                <Chip on={pick === NEW_CHAIN} onClick={() => setPick(NEW_CHAIN)}>+ New chain</Chip>
              </div>
            </Field>
            {pick === NEW_CHAIN && <Field label="New chain’s name"><Input value={newChain} onChange={(e) => setNewChain(e.target.value)} placeholder="Croma" autoFocus /></Field>}
            <Field label="Location" hint="The area or mall. Leave it empty if the chain has one store in the city."><Input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Juhu" /></Field>
          </>
        ) : <Field label="Store name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="EDT Studio" /></Field>}
        <Field label="City"><Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai" /></Field>
        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Opens at" style={{ flex: 1 }}><Input type="time" value={openAt} onChange={(e) => setOpenAt(e.target.value)} /></Field>
          <Field label="Closes at" style={{ flex: 1 }}><Input type="time" value={closeAt} onChange={(e) => setCloseAt(e.target.value)} /></Field>
        </div>
        <Text size={13} color={C.clay} lh={1.4}>You’re told about offline screens only between these times.</Text>
        {ok && kind === 'chain' && <Text size={14} color={C.clay}>{'Shown everywhere as '}<b style={{ fontWeight: 500, color: C.ch }}>{full}</b></Text>}
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Sheet>
  );
}

function AddDevice({ stores, onClose, onDone, onGuide }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('tablet');
  const [storeId, setStoreId] = useState(stores[0]?.id || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setErr('');
    try { const r = await adminApi('claim', { pairCode: code, name, role, storeId: storeId || null }); onDone(r.device); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Sheet title="Pair a screen" eyebrow="Add screen" onClose={onClose} width={560}
      footer={<><Btn kind="light" onClick={onClose}>Cancel</Btn><Btn kind="dark" onClick={submit} disabled={busy || code.replace(/\W/g, '').length < 6}>{busy ? 'Pairing…' : 'Pair'}</Btn></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Text size={14} color={C.clay}>Open EDT Offline on the TV or tablet. Type the 6-letter code it shows.</Text>
        <button type="button" onClick={onGuide} style={{ alignSelf: 'flex-start', border: 0, background: 'none', padding: 0, textDecoration: 'underline', cursor: 'pointer' }}><Data size={11} color={C.ch}>New tablet? See the setup guide first</Data></button>
        <Field label="Code on the screen"><Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="K7F 92Q" autoFocus style={{ ...MONO, fontSize: 24, height: 56, letterSpacing: '0.15em' }} /></Field>
        <Field label="This screen is a"><Segmented value={role} onChange={setRole} options={[['tablet', 'Tablet'], ['tv', 'TV']]} /></Field>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={role === 'tv' ? 'Window TV' : 'Counter tablet'} /></Field>
        <Field label="Store"><Select value={storeId} onChange={(e) => setStoreId(e.target.value)}><option value="">No store</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Sheet>
  );
}

// The tablet has no internet and staff need its settings: it shows a number, this gives the code.
function OfflineUnlock({ d }) {
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const get = async () => { setErr(''); setCode(''); try { setCode((await adminApi('offlineCode', { deviceId: d.id, number })).code); } catch (e) { setErr(e.message); } };
  return (
    <Section title="Unlock without internet">
      <Text size={14} color={C.clay} lh={1.45}>If the Wi-Fi is down, the password can’t be checked. On the tablet: hold the top-right corner, type the password, press Unlock, then “No internet? Unlock with a code”. Staff read you the number it shows.</Text>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <Field label="Number on the tablet" style={{ width: 200 }}><Input value={number} onChange={(e) => { setNumber(e.target.value.replace(/\D/g, '').slice(0, 6)); setCode(''); }} inputMode="numeric" placeholder="000000" style={{ ...MONO, fontSize: 20, letterSpacing: '0.12em' }} /></Field>
        <Btn kind="dark" h={44} disabled={number.length !== 6} onClick={get}>Get the code</Btn>
        {code && <div><Data size={10}>Tell them</Data><div style={{ ...MONO, fontSize: 32, lineHeight: 1.1, letterSpacing: '0.1em' }}>{`${code.slice(0, 3)} ${code.slice(3)}`}</div></div>}
      </div>
      {code && <Text size={13} color={C.clay}>Works once, only on this tablet. It’s noted in Change history.</Text>}
      {err && <Notice tone="error">{err}</Notice>}
    </Section>
  );
}

const Section = ({ title, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 22, marginBottom: 22, borderBottom: `1px solid ${C.line}` }}>
    <Eyebrow>{title}</Eyebrow>{children}
  </div>
);
const SwitchRow = ({ label, sub, on, onChange }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 0' }}>
    <div style={{ flex: 1 }}><Text size={15} lh={1.25}>{label}</Text>{sub && <Data size={10}>{sub}</Data>}</div>
    <Toggle on={on} onChange={onChange} label={label} />
  </div>
);

// First app build that can switch the tablet's screen off and wake it.
const SLEEP_APP = 36;
const LIGHT_COLOURS = [['#FFFFFF', 'White'], ['#FFB46B', 'Warm white'], ['#FF0000', 'Red'], ['#FF5A00', 'Orange'], ['#FFD000', 'Yellow'], ['#D9F23A', 'Lime'], ['#00FF00', 'Green'], ['#00FFFF', 'Cyan'], ['#0000FF', 'Blue'], ['#8A2BE2', 'Purple'], ['#FF2D95', 'Pink']];

// Bluetooth LED strips under the products: find them from the tablet, say which product each one sits under.
// The picture at the top of the one-product screen, for this tablet only.
function SinglePicture({ url, folder, onChange }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f) => { if (!f) return; setBusy(true); try { onChange(await uploadImage(f, folder)); } catch (e) { window.alert(e.message); } setBusy(false); };
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <div style={{ width: 120, height: 120, flex: 'none', border: `1px dashed ${C.line}`, background: C.wh, display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
        {url ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Data size={10}>Cut-out</Data>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Btn kind="light" h={40} icon={<Upload size={15} />} onClick={() => ref.current?.click()} disabled={busy}>{busy ? 'Uploading…' : url ? 'Replace picture' : 'Upload picture'}</Btn>
        {url && <Btn kind="light" h={36} icon={<X size={14} />} onClick={() => onChange('')}>Use the cut-out</Btn>}
      </div>
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function LightsSection({ d, cfg, set, products, cmd }) {
  const [found, setFound] = useState(() => (d.status?.ble?.found || []).filter((f) => isLight(f.name)));
  const [looking, setLooking] = useState(false);
  const [note, setNote] = useState('');
  const [nearby, setNearby] = useState([]);
  const [tried, setTried] = useState('');
  const lights = cfg.lights || [];
  const rows = [...lights, ...found.filter((f) => !lights.some((l) => l.address === f.address)).map((f) => ({ address: f.address, name: f.name, productId: '' }))];
  const find = async () => {
    setLooking(true); setNote('');
    await cmd(d, 'scanLights');
    await new Promise((r) => { setTimeout(r, 18000); });
    try {
      const { data: row } = await supabase.from('devices').select('status').eq('id', d.id).single();
      const b = row?.status?.ble;
      const got = (b?.found || []).filter((f) => isLight(f.name));
      const fresh = got.filter((f) => !lights.some((l) => l.address === f.address) && !found.some((x) => x.address === f.address));
      setFound((cur) => [...cur, ...got.filter((f) => !cur.some((x) => x.address === f.address))]);
      const others = (b?.found || []).filter((f) => !isLight(f.name)).map((f) => f.name).filter(Boolean);
      setNearby((b?.found || []).filter((f) => !isLight(f.name) && !lights.some((l) => l.address === f.address)).sort((x, y) => (y.rssi || -999) - (x.rssi || -999)));
      setNote(!b ? 'The tablet didn’t answer. Open the EDT Offline app on it (version 1.0.16 or newer) and try again.'
        : b.allowed === false ? 'On the tablet, tap Allow when it asks about nearby devices, then try again.'
          : b.on === false ? 'Bluetooth is off on the tablet. Turn it on and try again.'
            : fresh.length ? `Found ${fresh.length} new light${fresh.length === 1 ? '' : 's'}: listed above. Pick a product for each, then press Save.`
              : `No new lights found.${lights.length ? ' Lights already in the list don’t show up again.' : ''} Make sure the new strip is plugged in and switched on, and close the Magic Lantern app on every phone (a strip connected to a phone stays hidden).${others.length ? ` Other Bluetooth devices nearby: ${[...new Set(others)].slice(0, 8).join(', ')}.` : ''}`);
    } catch (e) { setNote(e.message); }
    setLooking(false);
  };
  // Every change keeps the light in the list, in its place.
  const patch = (row, change) => {
    const next = { address: row.address, name: row.name, productId: row.productId || '', mode: row.mode || 'color', color: row.color || '#FFFFFF', effect: row.effect || 1, speed: row.speed ?? 50, order: row.order || defaultOrder(row.name), ...change };
    set({ lights: lights.some((l) => l.address === row.address) ? lights.map((l) => (l.address === row.address ? next : l)) : [...lights, next] });
    return next;
  };
  const assign = (row, productId) => patch(row, { productId });
  // Change the look and show it on the strip straight away.
  const sendLater = useRef(null);
  const look = (row, change) => { const next = patch(row, change); clearTimeout(sendLater.current); sendLater.current = setTimeout(() => cmd(d, 'lightLook', { light: next }), 250); };
  const slider = (label, value, key) => (
    <label style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) 2fr 56px', gap: 12, alignItems: 'center' }}>
      <Text size={13}>{label}</Text>
      <input type="range" min={0} max={100} step={5} value={value} onChange={(e) => set({ [key]: Number(e.target.value) })} style={{ width: '100%', accentColor: C.ch }} />
      <Data size={12} color={C.ch} style={{ textAlign: 'right' }}>{value === 0 ? 'Off' : `${value}%`}</Data>
    </label>
  );
  const levels = (list, value, key) => (
    <Select value={value} onChange={(e) => set({ [key]: Number(e.target.value) })}>{list.map((v) => <option key={v} value={v}>{v === 0 ? 'Off' : `${v}%`}</option>)}</Select>
  );
  return (
    <Section title="Lights under the products">
      {rows.length > 0 && <Data size={11}>{`${lights.filter((l) => l.productId).length} of ${rows.length} light${rows.length === 1 ? '' : 's'} in use`}</Data>}
      <Text size={13} color={C.clay}>Bluetooth LED strips. When a product is opened on this tablet, its light goes bright; the others stay dim. One strip is one light, so each product needs its own strip. Colour and effect changes show on the strip straight away; press Save to keep them.</Text>
      {rows.map((r) => (
        <div key={r.address} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 150px', minWidth: 0 }}><Text size={15} lh={1.25}>{r.name || 'Light'}</Text><Data size={10}>{r.address.slice(-5)}</Data></div>
          <Btn kind="light" h={40} icon={<Zap size={14} />} onClick={() => cmd(d, 'flashLight', { light: { address: r.address, name: r.name } })}>Flash</Btn>
          <Select style={{ flex: '1 1 180px' }} value={r.productId || ''} onChange={(e) => assign(r, e.target.value)}>
            <option value="">Not used</option>{products.map((p) => <option key={p.id} value={p.id}>{ptitle(p)}</option>)}
          </Select>
          <div style={{ flex: '1 1 100%', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingBottom: 12, borderBottom: `1px solid ${C.line}` }}>
            {effectCount(r.name) > 0 && <Segmented value={r.mode || 'color'} onChange={(v) => look(r, { mode: v })} options={[['color', 'One colour'], ['effect', 'Moving effect']]} />}
            {(r.mode || 'color') === 'color' || !effectCount(r.name) ? (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {LIGHT_COLOURS.map(([hex, label]) => (
                  <button key={hex} type="button" title={label} aria-label={label} onClick={() => look(r, { mode: 'color', color: hex })}
                    style={{ width: 30, height: 30, borderRadius: '50%', background: hex, cursor: 'pointer', border: `1px solid ${C.line}`, outline: (r.color || '#FFFFFF').toUpperCase() === hex ? `2px solid ${C.ch}` : 'none', outlineOffset: 2 }} />
                ))}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 6 }}><Data size={10}>Any colour</Data>
                  <input type="color" value={r.color || '#FFFFFF'} onChange={(e) => look(r, { mode: 'color', color: e.target.value.toUpperCase() })} style={{ width: 40, height: 30, padding: 0, border: `1px solid ${C.line}`, background: 'none', cursor: 'pointer' }} />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 6 }} title="If the strip shows a different colour from the one you tap, try another order"><Data size={10}>Wrong colour? Order</Data>
                  <Select style={{ width: 92 }} value={r.order || defaultOrder(r.name)} onChange={(e) => look(r, { order: e.target.value })}>{['RGB', 'BGR', 'GRB', 'GBR', 'RBG', 'BRG'].map((o) => <option key={o} value={o}>{o}</option>)}</Select>
                </label>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Btn kind="light" h={36} onClick={() => look(r, { effect: Math.max(1, (r.effect || 1) - 1) })}>−</Btn>
                <Data size={12}>{`Effect ${r.effect || 1} of ${effectCount(r.name)}`}</Data>
                <Btn kind="light" h={36} onClick={() => look(r, { effect: Math.min(effectCount(r.name), (r.effect || 1) + 1) })}>+</Btn>
                <Input type="number" min={1} max={effectCount(r.name)} value={r.effect || 1} style={{ width: 84 }} onChange={(e) => look(r, { effect: Math.max(1, Math.min(effectCount(r.name), Number(e.target.value) || 1)) })} />
                <Select style={{ width: 120 }} value={r.speed ?? 50} onChange={(e) => look(r, { speed: Number(e.target.value) })}>{[[15, 'Slow'], [50, 'Medium'], [90, 'Fast']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
              </div>
            )}
          </div>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Btn kind={rows.length ? 'dark' : 'light'} h={40} icon={looking ? null : <Plus size={14} />} disabled={looking} onClick={find}>{looking ? 'Looking… about 20 seconds' : rows.length ? 'Add more lights' : 'Find lights'}</Btn>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 16, background: C.star }}>
        <Text size={14} weight={500}>Brightness</Text>
        {slider('All lights, when no product is open', cfg.lightDefault ?? cfg.lightIdle ?? 10, 'lightDefault')}
        {slider('The product that’s open', cfg.lightActive ?? 100, 'lightActive')}
        {slider('All other lights, while a product is open', cfg.lightIdle ?? 10, 'lightIdle')}
        <Data size={10}>Press Save to send the new levels to the tablet.</Data>
      </div>
      {note && <Text size={13} color={C.clay}>{note}</Text>}
      {nearby.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontSize: 13, color: C.clay }}>{`A light with an unusual name? See the ${nearby.length} other nearby Bluetooth devices`}</summary>
          <Text size={12} color={C.clay} style={{ margin: '8px 0' }}>Closest first. Lights from apps like Lotus Lamp X sometimes don’t send a name. Tap “Try as a light” and watch the strips for up to 15 seconds. Only add it if one blinks, then pick its product and press Save.</Text>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {nearby.slice(0, 20).map((f) => (
              <div key={f.address} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Data size={11} style={{ width: 150 }}>{f.address}</Data>
                <Text size={13} style={{ flex: 1 }}>{f.name || 'No name'}</Text>
                <Data size={10} style={{ width: 70 }}>{f.rssi > -60 ? 'very close' : f.rssi > -75 ? 'close' : 'far'}</Data>
                {tried === f.address ? (
                  <>
                    <Data size={10}>Did a strip blink?</Data>
                    <Btn kind="dark" h={32} onClick={() => { patch({ address: f.address, name: `MELK-${f.name || 'light'}`, productId: '' }, {}); setNearby((n) => n.filter((x) => x.address !== f.address)); setTried(''); }}>Yes, add it</Btn>
                    <Btn kind="light" h={32} onClick={() => { setNearby((n) => n.filter((x) => x.address !== f.address)); setTried(''); }}>No</Btn>
                  </>
                ) : <Btn kind="light" h={32} onClick={() => { setTried(f.address); cmd(d, 'flashLight', { light: { address: f.address, name: `MELK-${f.name || 'light'}` } }); }}>Try as a light</Btn>}
              </div>
            ))}
          </div>
        </details>
      )}
    </Section>
  );
}

function DeviceSheet({ device: d, data, reload, onClose, cmd }) {
  const isTv = d.role === 'tv';
  const [name, setName] = useState(d.name || '');
  const [storeId, setStoreId] = useState(d.store_id || '');
  const [linked, setLinked] = useState(d.linked_tv_id || '');
  const [cfg, setCfg] = useState(isTv ? withTvDefaults(d.config) : withTabletDefaults(d.config));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [alerts, setAlerts] = useState(d.alerts !== false);
  const set = (patch) => setCfg((c) => ({ ...c, ...patch }));
  const tvs = data.devices.filter((x) => x.role === 'tv');
  const loops = data.loops;
  const products = data.products.filter((p) => p.active);

  const save = async () => {
    setBusy(true); setErr('');
    try {
      must(await supabase.from('devices').update({ name: name.trim() || d.name, store_id: storeId || null, linked_tv_id: isTv ? null : (linked || null), config: cfg, alerts }).eq('id', d.id));
      await notifyDevices([d.id]); await reload(['devices']); onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${d.name}? It will show a new pairing code.`)) return;
    try { await adminApi('deleteDevice', { deviceId: d.id }); await reload(['devices']); onClose(); } catch (e) { setErr(e.message); }
  };
  const rotate = async () => { if (window.confirm('Make a new phone-booth QR? The old one stops working.')) { await adminApi('rotateBoothKey', { deviceId: d.id }); reload(['devices']); } };
  const loopSelect = (value, onChange) => (
    <Select value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">All videos (assorted)</option>{loops.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
    </Select>
  );

  return (
    <Sheet title={d.name} eyebrow={`${isTv ? 'TV' : 'Tablet'} · ${data.stores.find((s) => s.id === d.store_id)?.name || 'No store'}`} onClose={onClose}
      footer={<><Btn kind="light" icon={<Trash2 size={14} />} onClick={remove}>Remove</Btn><Btn kind="dark" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Btn></>}>
      <Section title="Device">
        <SwitchRow label="Tell me when this screen goes offline" sub="During the store’s opening hours" on={alerts} onChange={setAlerts} />
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Field label="Name" style={{ flex: '1 1 220px' }}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Store" style={{ flex: '1 1 220px' }}><Select value={storeId} onChange={(e) => setStoreId(e.target.value)}><option value="">No store</option>{data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <Status ts={d.last_seen} status={d.status} /><Data size={11}>{`App ${d.app_version || '—'}`}</Data>{d.status?.owner != null && <Data size={11} color={d.status.owner ? undefined : C.clay}>{d.status.owner ? 'Silent updates: on' : 'Updates need taps on the tablet'}</Data>}{d.status?.kiosk != null && <Data size={11}>{d.status.kiosk ? 'Kiosk lock: on' : 'Kiosk lock: off'}</Data>}<Data size={11}>{`ID ${d.id.slice(0, 8)}`}</Data>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn kind="light" h={40} icon={<Zap size={14} />} onClick={() => cmd(d, 'identify')}>Identify</Btn>
          <Btn kind="light" h={40} icon={<RotateCw size={14} />} onClick={() => cmd(d, 'reload')}>Reload</Btn>
          <Btn kind="light" h={40} icon={<Download size={14} />} onClick={() => cmd(d, 'updateApp')} title="Downloads the newest app build; staff tap Update on the screen">Update app</Btn>
          <Btn kind="light" h={40} onClick={() => cmd(d, 'appSettings')} title="Opens the app’s settings on the screen: kiosk lock, auto-start">App settings</Btn>
          {d.role === 'tablet' && d.status?.kiosk != null && <Btn kind="light" h={40} onClick={() => cmd(d, d.status.kiosk ? 'kioskOff' : 'kioskOn')} title="Locks the tablet to the EDT app, or gives back the normal tablet">{d.status.kiosk ? 'Turn kiosk lock off' : 'Turn kiosk lock on'}</Btn>}
          {d.status?.owner && <Btn kind="light" h={40} onClick={() => { if (window.confirm(`Release ${d.name || 'this screen'}? Silent updates and the kiosk lock stop until it is set up again with the laptop and cable.`)) cmd(d, 'releaseDevice'); }} title="Gives up device owner. Only needed to remove the app or hand the tablet back">Release device</Btn>}
        </div>
      </Section>

      {!isTv && (
        <>
          <Section title="Modules">
            {[['products', 'Products', 'Prices, details, videos'], ['watch', 'Watch', 'Customer videos feed'], ['hair', 'SUKI hair test', 'Needs the scope plugged in'], ['booth', 'Anime portrait', 'Uses the tablet camera'], ['heat', 'SUKI heat test', 'Needs the thermal camera plugged in']].map(([k, l, s]) => (
              <SwitchRow key={k} label={l} sub={s} on={cfg.modules[k]} onChange={(v) => set({ modules: { ...cfg.modules, [k]: v } })} />
            ))}
          </Section>
          <Section title="Home screen">
            <SwitchRow label="Welcome screen" sub={cfg.welcome === false ? 'Off — the tablet opens straight on the screen below, and goes back to it when idle' : 'Wallpaper and video loop first; a touch opens the screen below'} on={cfg.welcome !== false} onChange={(v) => set({ welcome: v })} />
            {cfg.welcome !== false && (
              <Field label="Welcome screen style" hint="Products and Offer use the products’ cut-outs and the running price offer.">
                <Select value={cfg.welcomeStyle || 'video'} onChange={(e) => set({ welcomeStyle: e.target.value })}>
                  <option value="video">Video loop</option>
                  <option value="videoCard">Video loop + product card</option>
                  <option value="still">Still picture (Look &amp; text → Attract wallpaper)</option>
                  <option value="products">Product slideshow</option>
                  <option value="offer">Offer poster with countdown</option>
                  <option value="reels">Reels: customers’ vertical videos, full screen</option>
                </Select>
              </Field>
            )}
            {cfg.welcome !== false && ['video', 'videoCard', undefined, null, ''].includes(cfg.welcomeStyle) && (
              <Field label="Loop to play" hint="Make and edit loops on the Loops page. “All videos” mixes every video in the library.">{loopSelect(cfg.attractLoopId, (v) => set({ attractLoopId: v }))}</Field>
            )}
            {cfg.welcome !== false && cfg.welcomeStyle === 'reels' && (
              <Field label="Reels of these products" hint={`Plays every vertical video in the library tagged with the products picked here. None picked = every product. ${(cfg.reelProductIds || []).length ? '' : 'Showing all products now.'}`}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Chip on={!(cfg.reelProductIds || []).length} onClick={() => set({ reelProductIds: [] })}>All products</Chip>
                  {products.map((p) => { const on = (cfg.reelProductIds || []).includes(p.id); return <Chip key={p.id} on={on} onClick={() => set({ reelProductIds: on ? cfg.reelProductIds.filter((x) => x !== p.id) : [...(cfg.reelProductIds || []), p.id] })}>{ptitle(p)}</Chip>; })}
                </div>
              </Field>
            )}
            <Field label="Screen brightness" hint="Brightness of the whole tablet screen while the EDT app is open (app 1.0.32 or newer). “Tablet’s own” leaves it to the tablet’s brightness setting.">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <Chip on={cfg.screenBrightness == null} onClick={() => set({ screenBrightness: null })}>Tablet’s own</Chip>
                <input type="range" min={10} max={100} step={5} value={cfg.screenBrightness ?? 100} onChange={(e) => set({ screenBrightness: Number(e.target.value) })} style={{ flex: 1, accentColor: C.ch, opacity: cfg.screenBrightness == null ? 0.45 : 1 }} />
                <Data size={12} color={C.ch} style={{ width: 44, textAlign: 'right' }}>{cfg.screenBrightness == null ? '—' : `${cfg.screenBrightness}%`}</Data>
              </div>
            </Field>
            <Field label="Screen orientation" hint="How the tablet is mounted. Vertical gives every screen its upright layout; the app holds the screen that way (app 1.0.31 or newer).">
              <Segmented value={cfg.orientation || 'auto'} onChange={(v) => set({ orientation: v })} options={[['auto', 'Follow the tablet'], ['landscape', 'Horizontal'], ['portrait', 'Vertical']]} />
            </Field>
            <Field label={cfg.welcome === false ? 'The tablet opens on' : 'A touch on the welcome screen opens'} hint="Pick one module to make this a dedicated tablet (e.g. a SUKI hair-test station). Visitors can still go back to the menu.">
              <Select value={cfg.startScreen || 'menu'} onChange={(e) => set({ startScreen: e.target.value })}>
                <option value="menu">The menu (all modules)</option>
                <option value="single">One product, full screen (pick it below)</option>
                <option value="suki">SUKI Care home (hair test, heat test, SUKI, compare, videos)</option>
                {[['products', 'Products'], ['watch', 'Watch'], ['hair', 'SUKI hair test'], ['booth', 'Anime portrait'], ['heat', 'SUKI heat test']].filter(([k]) => cfg.modules[k]).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            {cfg.startScreen === 'single' && <>
              <Field label="The product on this tablet" hint="It fills the screen with its price, offer, videos, compare and test reports. The other EDT products show in a strip at the bottom.">
                <Select value={cfg.singleProductId || ''} onChange={(e) => set({ singleProductId: e.target.value })}>
                  <option value="">Pick a product…</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{ptitle(p)}</option>)}
                </Select>
              </Field>
              <Field label="Picture at the top" hint="Only for this tablet. Empty = the product’s cut-out on white. Use a tall picture for an upright tablet, a wide one for a sideways tablet.">
                <SinglePicture url={cfg.singlePicture || ''} folder={`appearance/${d.id}/single`} onChange={(u) => set({ singlePicture: u })} />
              </Field>
            </>}
            <Text size={13} color={C.clay}>This tablet’s own wallpapers and headlines: Look &amp; text → pick this tablet.</Text>
          </Section>
          <OfflineUnlock d={d} />
          <Section title="Screen on & off">
            <SwitchRow label="Turn the screen off outside store hours" sub="Every day, by the tablet’s own clock. Lights under the products go off too" on={cfg.sleep.on} onChange={(v) => set({ sleep: { ...cfg.sleep, on: v } })} />
            {cfg.sleep.on && <>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Field label="Turns on at" style={{ width: 150 }}><Input type="time" value={cfg.sleep.wake} onChange={(e) => set({ sleep: { ...cfg.sleep, wake: e.target.value } })} /></Field>
                <Field label="Turns off at" style={{ width: 150 }}><Input type="time" value={cfg.sleep.off} onChange={(e) => set({ sleep: { ...cfg.sleep, off: e.target.value } })} /></Field>
              </div>
              <Text size={13} color={C.clay} lh={1.45}>After the off time it waits until nobody has touched it for 5 minutes. The power button wakes it early; it goes off again 5 minutes after the last touch. Keep the tablet switched on and charging: this turns off the screen, not the tablet.</Text>
            </>}
            {(Number(String(d.app_version || '').split('.')[2]) || 0) < SLEEP_APP && <Notice tone="error">{`Update the app on this tablet first (1.0.${SLEEP_APP} or newer). Until then the screen only goes black.`}</Notice>}
            {d.status?.owner === false && <Notice>This tablet isn’t device owner, so it goes black and then switches off after its own screen timeout (tablet Settings → Display). See Setup guide, step 5.</Notice>}
            <div><Btn kind="light" h={40} icon={<Moon size={14} />} onClick={() => { if (window.confirm(`Turn ${d.name} off for one minute? It should come back by itself.`)) cmd(d, 'sleepTest'); }}>Test: off for 1 minute</Btn></div>
          </Section>
          <LightsSection d={d} cfg={cfg} set={set} products={products} cmd={cmd} />
          <Section title="Attract loop & TV">
            <Field label="Linked TV"><Select value={linked} onChange={(e) => setLinked(e.target.value)}><option value="">No TV</option>{tvs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
            <SwitchRow label="Opening a product plays it on the TV" on={cfg.sendToTv} onChange={(v) => set({ sendToTv: v })} />
            <SwitchRow label="Show hair-test routines on the TV" sub="Routine only — never names or photos" on={cfg.hairOnTv} onChange={(v) => set({ hairOnTv: v })} />
            <Field label={cfg.welcome === false ? 'Back to the start screen after' : 'Back to the welcome screen after'}><Select value={cfg.idleSeconds} onChange={(e) => set({ idleSeconds: Number(e.target.value) })}>{[30, 60, 90, 120, 180].map((s) => <option key={s} value={s}>{`${s} s without a touch`}</option>)}</Select></Field>
          </Section>
          <Section title="Products on this tablet">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Chip on={!cfg.productIds.length} onClick={() => set({ productIds: [] })}>All active</Chip>
              {products.map((p) => {
                const on = cfg.productIds.includes(p.id);
                return <Chip key={p.id} on={on} onClick={() => set({ productIds: on ? cfg.productIds.filter((x) => x !== p.id) : [...cfg.productIds, p.id] })}>{ptitle(p).slice(0, 28)}</Chip>;
              })}
            </div>
          </Section>
        </>
      )}

      {isTv && (
        <>
          <Section title="What it shows">
            <Segmented value={cfg.mode} onChange={(v) => set({ mode: v })} options={[['loop', 'Video loop'], ['booth', 'Anime booth'], ['standby', 'Standby']]} />
            {cfg.mode === 'loop' && (
              <Field label="Style" hint="What the TV shows between products opened on the tablet. Products and Offer use the products’ cut-outs and the running price offer.">
                <Select value={cfg.idleStyle || 'videoCard'} onChange={(e) => set({ idleStyle: e.target.value })}>
                  <option value="videoCard">Video loop + product card</option>
                  <option value="video">Video loop only</option>
                  <option value="still">Still picture (Look &amp; text → Attract wallpaper)</option>
                  <option value="products">Product slideshow</option>
                  <option value="offer">Offer poster with countdown</option>
                </Select>
              </Field>
            )}
            <Field label="Default loop">{loopSelect(cfg.loopId, (v) => set({ loopId: v }))}</Field>
          </Section>
          <Section title="Schedule · by time of day">
            {cfg.schedule.map((s, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Field label="From" style={{ width: 140 }}><Input type="time" value={s.from} onChange={(e) => set({ schedule: cfg.schedule.map((x, k) => (k === i ? { ...x, from: e.target.value } : x)) })} /></Field>
                <Field label="To" style={{ width: 140 }}><Input type="time" value={s.to} onChange={(e) => set({ schedule: cfg.schedule.map((x, k) => (k === i ? { ...x, to: e.target.value } : x)) })} /></Field>
                <Field label="Play" style={{ flex: '1 1 200px' }}>{loopSelect(s.loopId, (v) => set({ schedule: cfg.schedule.map((x, k) => (k === i ? { ...x, loopId: v } : x)) }))}</Field>
                <Btn kind="light" h={44} icon={<X size={14} />} title="Remove" onClick={() => set({ schedule: cfg.schedule.filter((_, k) => k !== i) })} />
              </div>
            ))}
            <div><Btn kind="light" h={40} icon={<Plus size={14} />} onClick={() => set({ schedule: [...cfg.schedule, { from: '10:00', to: '13:00', loopId: null }] })}>Add time slot</Btn></div>
            <Text size={13} color={C.clay}>Outside these slots the default loop plays.</Text>
            <SwitchRow label="Standby outside store hours" on={cfg.standby.on} onChange={(v) => set({ standby: { ...cfg.standby, on: v } })} />
            {cfg.standby.on && (
              <div style={{ display: 'flex', gap: 8 }}>
                <Field label="Standby from" style={{ width: 140 }}><Input type="time" value={cfg.standby.from} onChange={(e) => set({ standby: { ...cfg.standby, from: e.target.value } })} /></Field>
                <Field label="Until" style={{ width: 140 }}><Input type="time" value={cfg.standby.to} onChange={(e) => set({ standby: { ...cfg.standby, to: e.target.value } })} /></Field>
              </div>
            )}
          </Section>
          <Section title="Takeovers · in priority order">
            {[['portrait', 'Anime portraits', 'Full screen for 14 s'], ['hair', 'Hair-test routine', '22 s, no names'], ['product', 'Product opened on the tablet', `Up to ${cfg.productSeconds} s`], ['videos', 'Customer videos', 'When someone taps Play on TV']].map(([k, l, s]) => (
              <SwitchRow key={k} label={l} sub={s} on={cfg.takeovers[k]} onChange={(v) => set({ takeovers: { ...cfg.takeovers, [k]: v } })} />
            ))}
            <Text size={13} color={C.clay}>A takeover interrupts the loop; the loop then resumes where it was.</Text>
          </Section>
          <Section title="Sound & look">
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Data size={10}>Volume</Data>
              <input type="range" min="0" max="1" step="0.05" value={cfg.volume} onChange={(e) => set({ volume: Number(e.target.value) })} style={{ flex: 1, accentColor: C.ch }} />
              <Data color={C.ch} size={11}>{`${Math.round(cfg.volume * 100)}%`}</Data>
            </div>
            <SwitchRow label="Muted" on={cfg.muted} onChange={(v) => set({ muted: v })} />
            <SwitchRow label="EDT badge in the corner" on={cfg.badge} onChange={(v) => set({ badge: v })} />
            <SwitchRow label="Phone-booth QR on the booth screen" on={cfg.boothQr} onChange={(v) => set({ boothQr: v })} />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Btn kind="light" h={40} onClick={rotate}>New booth QR</Btn>
              <a href={`/booth?tv=${d.id}&k=${d.booth_key}`} target="_blank" rel="noreferrer" style={{ ...MONO, fontSize: 11, color: C.clay, textTransform: 'uppercase' }}>Open phone booth link</a>
            </div>
          </Section>
        </>
      )}
      {err && <Notice tone="error">{err}</Notice>}
    </Sheet>
  );
}
