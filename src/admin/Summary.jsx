// Daily summary — one day in the stores, the page behind the morning notification.
import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import { C, Data, Text, Btn, Dot } from '../ui/kit.jsx';
import { PageHead, Stat, Input, Notice, ago } from './dui.jsx';
import { formatPrice } from '../lib/displayDefaults.js';
import { adminApi } from './api.js';
import Alerts from './Alerts.jsx';

const IST = 330 * 60000;
const istDay = (t) => new Date(t + IST).toISOString().slice(0, 10);
const add = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const long = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '');
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export default function Summary({ go }) {
  const today = istDay(Date.now());
  const [day, setDay] = useState(add(today, -1));
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let dead = false; setS(null); setErr('');
    adminApi('summary', { day }).then((r) => { if (!dead) setS(r); }).catch((e) => { if (!dead) setErr(e.message); });
    return () => { dead = true; };
  }, [day]);
  const t = s?.total;
  const todo = !s ? [] : [
    ...t.screens.down.filter((d) => d.alerts).map((d) => ({ k: d.name, text: `${d.name} is offline (last seen ${ago(d.since)})`, to: 'devices', label: 'Screens' })),
    ...t.team.filter((p) => !p.in && !p.off).map((p) => ({ k: `a${p.id}`, text: `${p.name} didn’t check in`, to: 'team', label: 'Team' })),
    ...t.team.filter((p) => p.in && !p.report).map((p) => ({ k: `r${p.id}`, text: `${p.name} checked in but sent no sales report`, to: 'team', label: 'Team' })),
    ...(s.pendingLeave ? [{ k: 'leave', text: `${many(s.pendingLeave, 'leave request')} waiting for your answer`, to: 'team', label: 'Team' }] : []),
    ...(t.team.some((p) => p.noTarget) ? [{ k: 'target', text: `No target this month for ${t.team.filter((p) => p.noTarget).map((p) => p.name).join(', ')}`, to: 'team', label: 'Set targets' }] : []),
    ...(t.crashes ? [{ k: 'crash', text: `${many(t.crashes, 'restart')} after a screen error`, to: 'devices', label: 'Screens' }] : []),
  ];
  return (
    <>
      <PageHead eyebrow={s?.isToday ? 'Today so far' : 'Daily summary'} title={long(day)}
        actions={<>
          <Btn kind="light" h={44} icon={<ChevronLeft size={16} />} title="Previous day" onClick={() => setDay(add(day, -1))} />
          <Input type="date" aria-label="Day" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ width: 170 }} />
          <Btn kind="light" h={44} icon={<ChevronRight size={16} />} title="Next day" disabled={day >= today} onClick={() => setDay(add(day, 1))} />
        </>} />
      {err && <Notice tone="error">{err}</Notice>}
      {!s && !err && <Data>Loading…</Data>}
      {s && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Stat k="Visits on tablets" v={t.visits} sub={`Usually ${t.visitsUsual} a day (last 7 days)`} />
            <Stat k="Products opened" v={t.opened} sub={t.top[0] ? `Most: ${t.top[0].title}` : 'None'} />
            <Stat k="Sold by promoters" v={t.units} sub={t.value ? formatPrice(t.value) : 'No sales reported'} />
            <Stat k="Numbers left" v={t.leads} sub={many(t.hairTests, 'hair test')} />
          </div>
          <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 min(540px, 100%)', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 28 }}>
              {s.stores.map((x) => (
                <section key={x.id}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, borderBottom: `2px solid ${C.ch}`, paddingBottom: 8, flexWrap: 'wrap' }}>
                    <Text size={22} lh={1.15} style={{ flex: 1 }}>{x.name}</Text>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Dot color={x.screens.down.length ? C.or : C.ok} size={8} /><Data size={11}>{x.screens.total ? (x.screens.down.length ? `${x.screens.down.length} of ${x.screens.total} screens offline now` : `All ${many(x.screens.total, 'screen')} on`) : 'No screens'}</Data></span>
                  </div>
                  <Text size={15} lh={1.5} style={{ padding: '12px 0' }}>
                    {`${many(x.visits, 'visit')} (usually ${x.visitsUsual}), ${many(x.opened, 'product')} opened, ${many(x.videos, 'video')} played, ${many(x.leads, 'number')} left.`}
                    {x.top.length ? ` Most opened: ${x.top.map((p) => `${p.title} (${p.n})`).join(', ')}.` : ''}
                  </Text>
                  {x.team.map((p) => (
                    <div key={p.id} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, padding: '10px 0', borderTop: `1px solid ${C.line}`, alignItems: 'baseline' }}>
                      <Text size={15} weight={500}>{p.name}</Text>
                      <Text size={14} color={!p.in && !p.off ? C.or : C.ch}>{p.in ? `${hm(p.in)} – ${p.out ? hm(p.out) : 'no check-out'}${p.late ? ' · late' : ''}` : p.off ? (p.off === 'weekoff' ? 'Week off' : 'On leave') : 'Didn’t check in'}</Text>
                      <Text size={14} color={p.report ? C.ch : C.clay}>{p.report ? `${many(p.report.units, 'unit')} · ${formatPrice(p.report.value) || '₹0'} · ${p.report.people} people` : 'No report'}</Text>
                      {p.report?.competitor && <Text size={13} color={C.clay} lh={1.4} style={{ gridColumn: '1 / -1' }}>{`Competitors: ${p.report.competitor}`}</Text>}
                    </div>
                  ))}
                  {!x.team.length && <Text size={14} color={C.clay} style={{ borderTop: `1px solid ${C.line}`, paddingTop: 10 }}>No promoters here.</Text>}
                </section>
              ))}
              {!s.stores.length && <Text size={15} color={C.clay}>Nothing happened on this day.</Text>}
            </div>
            <div style={{ flex: '1 1 300px', maxWidth: 420, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Text size={18}>To look at</Text>
              {todo.map((x) => (
                <button key={x.k} type="button" onClick={() => go(x.to)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: `1px solid ${C.line}`, background: C.wh, cursor: 'pointer', textAlign: 'left' }}>
                  <Text size={14} lh={1.4} style={{ flex: 1 }}>{x.text}</Text><Data size={11}>{x.label}</Data><ArrowRight size={14} />
                </button>
              ))}
              {!todo.length && <Text size={14} color={C.clay}>All good.</Text>}
              <Text size={18} style={{ marginTop: 12 }}>Notifications</Text>
              <Alerts />
            </div>
          </div>
        </>
      )}
    </>
  );
}
