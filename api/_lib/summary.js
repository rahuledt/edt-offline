// One day in the stores: visits, interest, leads, team, sales and screens, per store.
import { db, check } from './server.js';
import { istDay, lateFor } from './promoter.js';
import { isDown } from './alerts.js';

const IST = 330 * 60000;
const range = (day) => { const a = Date.parse(`${day}T00:00:00Z`) - IST; return [new Date(a).toISOString(), new Date(a + 864e5).toISOString()]; };
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// The database answers at most 1000 rows at a time.
async function every(make) {
  const out = [];
  for (let from = 0; from < 50000; from += 1000) {
    const rows = check(await make().range(from, from + 999), 'Summary');
    out.push(...rows); if (rows.length < 1000) break;
  }
  return out;
}

export async function daySummary(day, now = Date.now()) {
  const sb = db(); const [a, b] = range(day); const [w] = range(addDays(day, -7));
  const [stores, devices, products, promoters, events, before, leads, hair, att, reports, leaves, alerts, errors, targets] = await Promise.all([
    sb.from('stores').select('id, name, city').order('name').then((r) => check(r, 'Stores')),
    sb.from('devices').select('id, name, role, store_id, status, last_seen, alerts').eq('claimed', true).order('name').then((r) => check(r, 'Devices')),
    sb.from('products').select('id, title, sh_title').then((r) => check(r, 'Products')),
    sb.from('promoters').select('id, name, store_id, shift_start, active, target_value, created_at').order('name').then((r) => check(r, 'Promoters')),
    every(() => sb.from('events').select('id, kind, store_id, product_id').gte('created_at', a).lt('created_at', b).order('id')),
    every(() => sb.from('events').select('id, store_id').eq('kind', 'session').gte('created_at', w).lt('created_at', a).order('id')),
    every(() => sb.from('leads').select('id, store_id, wa_status').gte('created_at', a).lt('created_at', b).order('id')),
    every(() => sb.from('hair_tests').select('id, store_id, consent').gte('created_at', a).lt('created_at', b).order('id')),
    every(() => sb.from('attendance').select('id, promoter_id, store_id, kind, created_at').gte('created_at', a).lt('created_at', b).order('created_at').order('id')),
    sb.from('daily_reports').select('promoter_id, store_id, units, value, interactions, competitor_notes').eq('day', day).then((r) => check(r, 'Reports')),
    sb.from('leave_requests').select('promoter_id, kind, status, from_date, to_date').neq('status', 'cancelled').then((r) => check(r, 'Leave')),
    sb.from('device_alerts').select('device_id, since, resolved_at').lt('since', b).or(`resolved_at.is.null,resolved_at.gte.${a}`).then((r) => check(r, 'Alerts')),
    every(() => sb.from('device_errors').select('id, device_id, kind').eq('kind', 'crash').gte('created_at', a).lt('created_at', b).order('id')),
    sb.from('promoter_targets').select('promoter_id').eq('month', day.slice(0, 7)).then((r) => check(r, 'Targets')),
  ]);
  const title = new Map(products.map((p) => [p.id, String(p.title || p.sh_title || '').replace(/\s+[-–|].*$/, '')]));
  const storeOfDevice = new Map(devices.map((d) => [d.id, d.store_id]));
  const isToday = day === istDay(now);

  const team = promoters.filter((p) => p.active && istDay(Date.parse(p.created_at)) <= day).map((p) => {
    const mine = att.filter((x) => x.promoter_id === p.id); const ins = mine.filter((x) => x.kind === 'in'); const outs = mine.filter((x) => x.kind === 'out');
    const rep = reports.find((r) => r.promoter_id === p.id); const off = leaves.find((l) => l.promoter_id === p.id && l.status === 'approved' && l.from_date <= day && l.to_date >= day);
    return {
      id: p.id, name: p.name, storeId: ins[0]?.store_id || rep?.store_id || p.store_id || null,
      in: ins[0]?.created_at || null, out: outs.at(-1)?.created_at || null, late: ins[0] ? lateFor(p, ins[0].created_at) : false,
      off: off?.kind || null, report: rep ? { units: rep.units, value: Number(rep.value), people: rep.interactions, competitor: rep.competitor_notes || '' } : null,
      noTarget: !p.target_value && !targets.some((t) => t.promoter_id === p.id),
    };
  });

  const block = (sid) => {
    const at = (r) => (sid === undefined ? true : (r.store_id || null) === sid);
    const ev = events.filter(at); const n = (k) => ev.filter((e) => e.kind === k).length;
    const per = new Map(); for (const e of ev) if (e.kind === 'product' && e.product_id) per.set(e.product_id, (per.get(e.product_id) || 0) + 1);
    const people = team.filter((t) => sid === undefined || t.storeId === sid);
    const screens = devices.filter((d) => sid === undefined || (d.store_id || null) === sid);
    return {
      visits: n('session'), visitsUsual: Math.round((before.filter(at).length / 7) * 10) / 10, opened: n('product'), videos: n('video_play'), compared: n('compare'),
      top: [...per].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([id, c]) => ({ title: title.get(id) || 'Product', n: c })),
      hairTests: hair.filter(at).length, leads: leads.filter(at).length + hair.filter((h) => at(h) && h.consent).length,
      units: people.reduce((s, t) => s + (t.report?.units || 0), 0), value: people.reduce((s, t) => s + (t.report?.value || 0), 0),
      team: people,
      screens: { total: screens.length, down: screens.filter((d) => isDown(d, now)).map((d) => ({ name: d.name, since: d.last_seen, alerts: d.alerts })) },
      outages: alerts.filter((x) => sid === undefined || (storeOfDevice.get(x.device_id) || null) === sid).length,
      crashes: errors.filter((x) => sid === undefined || (storeOfDevice.get(x.device_id) || null) === sid).length,
    };
  };
  const rows = stores.map((s) => ({ id: s.id, name: s.name, ...block(s.id) })).filter((s) => s.visits || s.team.length || s.screens.total || s.leads);
  return { day, isToday, total: block(undefined), stores: rows, pendingLeave: leaves.filter((l) => l.status === 'pending').length };
}

const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function summaryLine(s) {
  const t = s.total; const absent = t.team.filter((x) => !x.in && !x.off).length;
  return [many(t.visits, 'visit'), many(t.units, 'unit') + ' sold', many(t.leads, 'lead'),
    absent ? `${many(absent, 'promoter')} didn’t check in` : null,
    t.screens.down.filter((d) => d.alerts).length ? `${many(t.screens.down.filter((d) => d.alerts).length, 'screen')} offline` : null,
    s.pendingLeave ? `${many(s.pendingLeave, 'leave request')} waiting` : null].filter(Boolean).join(' · ');
}
