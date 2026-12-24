// Tells staff when a store screen goes offline during store hours. One message per
// outage; screens of the same store that drop together share one message.
import { db, check } from './server.js';
import { sendPush } from './push.js';
import { istDay } from './promoter.js';

const IST = 330 * 60000;
const QUIET_MIN = 12;       // no news from the screen for this long = offline
const AFTER_OPEN_MIN = 20;  // time to switch things on in the morning
export const hhmm = (t) => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };
const istMinutes = (now) => { const d = new Date(now + IST); return d.getUTCHours() * 60 + d.getUTCMinutes(); };

export function storeOpen(store, now) {
  const a = hhmm(store?.open_at) ?? 660; const b = hhmm(store?.close_at) ?? 1320; const m = istMinutes(now);
  // Past midnight (e.g. 18:00–01:00) counts too.
  return a <= b ? m >= a + AFTER_OPEN_MIN && m < b : m >= a + AFTER_OPEN_MIN || m < b;
}
export function isDown(d, now) {
  if (!d.last_seen) return false;
  if (Number(d.status?.sleeping) > now - 10 * 60000) return false; // its own off hours
  return now - Date.parse(d.last_seen) > QUIET_MIN * 60000;
}
const seen = (iso, now) => {
  const d = new Date(iso); const today = istDay(now) === istDay(Date.parse(iso));
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...(today ? {} : { day: 'numeric', month: 'short' }), hour: 'numeric', minute: '2-digit' });
};

export async function checkOffline(now = Date.now(), send = sendPush) {
  const sb = db();
  const [devs, stores, open] = await Promise.all([
    sb.from('devices').select('id, name, role, store_id, status, last_seen, alerts').eq('claimed', true),
    sb.from('stores').select('id, name, open_at, close_at'),
    sb.from('device_alerts').select('*').is('resolved_at', null),
  ]);
  const devices = check(devs, 'Devices'); const byStore = new Map(check(stores, 'Stores').map((s) => [s.id, s]));
  const alerts = new Map(check(open, 'Alerts').map((a) => [a.device_id, a]));
  const news = [];
  for (const d of devices) {
    const a = alerts.get(d.id); const down = isDown(d, now);
    if (a && (!down || !d.alerts)) { await sb.from('device_alerts').update({ resolved_at: new Date(now).toISOString() }).eq('id', a.id); continue; }
    if (!down || !d.alerts || !d.store_id || !storeOpen(byStore.get(d.store_id), now)) continue;
    if (!a) {
      const { data } = await sb.from('device_alerts').insert({ device_id: d.id, since: d.last_seen }).select('*').maybeSingle();
      if (data) news.push({ d, id: data.id });
    } else if (!a.notified_at) news.push({ d, id: a.id }); // nobody had notifications on yet
  }
  const groups = new Map();
  for (const n of news) groups.set(n.d.store_id, [...(groups.get(n.d.store_id) || []), n]);
  let sent = 0;
  for (const [sid, list] of groups) {
    const store = byStore.get(sid); const all = devices.filter((d) => d.store_id === sid && d.alerts);
    const title = list.length === 1 ? `${list[0].d.name} is offline` : `${list.length} screens are offline`;
    const body = list.length === 1 ? `${store?.name || 'Store'} · last seen ${seen(list[0].d.last_seen, now)}. Check that it’s on and has Wi-Fi.`
      : `${store?.name || 'Store'}: ${list.map((x) => x.d.name).join(', ')}.${list.length === all.length ? ' That’s every screen there, so check the Wi-Fi and power.' : ''}`;
    const n = await send('offline', { title, body, url: '/#devices', tag: `offline-${sid}` });
    if (n) { sent += n; await sb.from('device_alerts').update({ notified_at: new Date(now).toISOString() }).in('id', list.map((x) => x.id)); }
  }
  return { down: news.length, sent };
}
