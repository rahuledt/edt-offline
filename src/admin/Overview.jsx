// D02 · Overview — what's live in every store, what needs attention, quick TV remote.
import React, { useEffect, useMemo, useState } from 'react';
import { Monitor, Tablet, SkipBack, Pause, Play, SkipForward, ArrowRight, Zap } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { C, Data, Text, Btn, Eyebrow } from '../ui/kit.jsx';
import { PageHead, Stat, Status, isOnline, isAsleep, ago } from './dui.jsx';
import { adminApi } from './api.js';
import Alerts from './Alerts.jsx';

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

export default function Overview({ data, go }) {
  const [counts, setCounts] = useState({ hair: '—', leads: '—', portraits: '—' });
  const [flash, setFlash] = useState('');
  const [errors, setErrors] = useState([]); // screens that broke and restarted in the last day
  useEffect(() => { supabase.from('device_errors').select('device_id, kind, message, build, created_at').in('kind', ['crash', 'boot']).gte('created_at', new Date(Date.now() - 864e5).toISOString()).order('created_at', { ascending: false }).limit(100).then((r) => setErrors(r.data || [])); }, []);
  const broke = data.devices.map((d) => ({ d, list: errors.filter((e) => e.device_id === d.id) })).filter((x) => x.list.length);
  useEffect(() => {
    const since = startOfDay();
    Promise.all([
      supabase.from('hair_tests').select('id', { count: 'exact', head: true }).gte('created_at', since),
      supabase.from('hair_tests').select('id', { count: 'exact', head: true }).gte('created_at', since).eq('consent', true),
      supabase.from('portraits').select('id', { count: 'exact', head: true }).gte('created_at', since),
    ]).then(([h, l, p]) => setCounts({ hair: h.count ?? 0, leads: l.count ?? 0, portraits: p.count ?? 0 }));
  }, []);

  const online = data.devices.filter((d) => isOnline(d.last_seen) && !d.status?.away && !isAsleep(d.status));
  const videos = data.media.filter((m) => m.kind === 'video');
  const untagged = videos.filter((m) => !(m.product_ids || []).length && !m.hidden);
  const offline = data.devices.filter((d) => !isAsleep(d.status) && (!isOnline(d.last_seen) || d.status?.away));
  const groups = useMemo(() => {
    const byStore = new Map(data.stores.map((s) => [s.id, { store: s, devices: [] }]));
    const none = { store: { id: null, name: 'No store yet' }, devices: [] };
    for (const d of data.devices) (byStore.get(d.store_id) || none).devices.push(d);
    return [...byStore.values(), none].filter((g) => g.devices.length);
  }, [data.devices, data.stores]);

  const cmd = async (d, type) => {
    try { await adminApi('command', { deviceId: d.id, cmd: { type } }); setFlash(`Sent to ${d.name}`); } catch (e) { setFlash(e.message); }
    setTimeout(() => setFlash(''), 2500);
  };
  const hello = new Date().getHours() < 12 ? 'Good morning.' : new Date().getHours() < 17 ? 'Good afternoon.' : 'Good evening.';

  return (
    <>
      <PageHead eyebrow={`${new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · ${data.stores.length} store${data.stores.length === 1 ? '' : 's'}`} title={hello}
        actions={<Btn kind="dark" h={44} onClick={() => go('summary')}>Yesterday’s summary</Btn>} />
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Stat k="Screens online" v={`${online.length} / ${data.devices.length}`} sub={offline.length ? `${offline[0].name} ${offline[0].status?.away ? 'app closed or screen off' : 'offline'} ${ago(offline[0].last_seen)}` : 'All good'} />
        <Stat k="Hair tests today" v={counts.hair} sub={`${counts.leads} left their number`} />
        <Stat k="Portraits today" v={counts.portraits} sub="Tablet + phone booth" />
        <Stat k="Video library" v={videos.length} sub={`${untagged.length} not tagged to a product`} />
      </div>

      <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 560px', minWidth: 0 }}>
          {data.devices.length === 0 ? (
            <div style={{ padding: 28, background: C.star, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
              <Text size={20}>No screens yet.</Text>
              <Text size={14} color={C.clay}>Install the EDT Offline app on a TV or tablet (store.edtlife.com/app.apk). It shows a 6-letter code — add it under Stores &amp; screens.</Text>
            </div>
          ) : groups.map(({ store, devices }) => (
            <div key={store.id || 'none'} style={{ marginBottom: 24 }}>
              <Eyebrow style={{ marginBottom: 6 }}>{store.name}</Eyebrow>
              {devices.map((d) => {
                const s = d.status || {};
                const Icon = d.role === 'tablet' ? Tablet : Monitor;
                return (
                  <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
                    <Icon size={18} />
                    <div style={{ flex: '1 1 180px', minWidth: 0 }}><Text size={15} weight={500} lh={1.2}>{d.name}</Text><Status ts={d.last_seen} status={d.status} /></div>
                    <Text size={13} color={C.clay} lh={1.3} style={{ flex: '1 1 160px' }}>{d.role === 'tv' ? (s.loop ? `${s.view === 'loop' ? 'Playing' : s.view} · ${s.loop}` : '—') : (s.view ? `On ${s.view}${s.product ? ` · ${s.product}` : ''}` : '—')}</Text>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {d.role === 'tv' && [['prev', SkipBack], ['pause', Pause], ['play', Play], ['next', SkipForward]].map(([t, I]) => <Btn key={t} kind="light" h={36} title={t} icon={<I size={14} />} onClick={() => cmd(d, t)} />)}
                      <Btn kind="light" h={36} title="Identify" icon={<Zap size={14} />} onClick={() => cmd(d, 'identify')} />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          {flash && <Data color={C.ch}>{flash}</Data>}
        </div>
        <div style={{ flex: '0 1 320px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Eyebrow>Needs attention</Eyebrow>
          {offline.slice(0, 3).map((d) => (
            <div key={d.id} style={{ padding: 16, border: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Status ts={d.last_seen} status={d.status} />
              <Text size={14} lh={1.4}>{`${d.name} stopped reporting. Check it's on and connected to Wi-Fi.`}</Text>
            </div>
          ))}
          {broke.map(({ d, list }) => (
            <div key={d.id} style={{ padding: 16, border: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Data color={C.ch} size={11}>{`${d.name} · restarted ${list.length === 1 ? 'once' : `${list.length} times`}`}</Data>
              <Text size={14} lh={1.4}>{`It hit an error ${ago(list[0].created_at)} and started again by itself.`}</Text>
              <Text size={12} color={C.clay} lh={1.4} style={{ overflowWrap: 'anywhere' }}>{list[0].message.slice(0, 160)}</Text>
            </div>
          ))}
          {untagged.length > 0 && (
            <div style={{ padding: 16, border: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Data color={C.ch} size={11}>{`${untagged.length} untagged video${untagged.length > 1 ? 's' : ''}`}</Data>
              <Text size={14} lh={1.4}>Tag videos with a product so they show on that product and in assorted loops.</Text>
              <Btn kind="light" h={38} icon={<ArrowRight size={14} />} onClick={() => go('library')}>Review</Btn>
            </div>
          )}
          {!offline.length && !untagged.length && !broke.length && <Text size={14} color={C.clay}>Nothing right now.</Text>}
          <Eyebrow style={{ marginTop: 12 }}>Notifications</Eyebrow>
          <Alerts />
        </div>
      </div>
    </>
  );
}
