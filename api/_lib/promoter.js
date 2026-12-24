// Promoter side of the store tablet: PIN check, own dashboard (sales, target,
// monthly attendance), end-of-day report, leave and week-off requests.
import { db, must, check, HttpError, pinHash } from './server.js';

const IST = 330 * 60000;
export { productList };
export const istDay = (t = Date.now()) => new Date(t + IST).toISOString().slice(0, 10);
const dayStartIso = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - IST).toISOString();
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const nextMonth = (m) => { const d = new Date(`${m}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const monday = (day) => { const d = new Date(`${day}T12:00:00Z`); const k = (d.getUTCDay() + 6) % 7; return addDays(day, -k); };

// PIN check with lockout (5 wrong tries → 10 minutes).
export async function authPromoter(d, promoterId, pin) {
  must(d.role === 'tablet' && d.claimed, 403, 'Only store tablets');
  const sb = db();
  const { data: p } = await sb.from('promoters').select('*').eq('id', String(promoterId || '')).maybeSingle();
  must(p && p.active, 404, 'Not found — ask your manager to add you');
  await checkPin(p, pin);
  return p;
}

// ---------- sign in with mobile number + PIN (tablet and phone) ----------
export const mobileOf = (v) => String(v || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
export async function findByMobile(phone, pin) {
  const mobile = mobileOf(phone);
  must(/^\d{10}$/.test(mobile), 400, 'Enter your 10-digit mobile number');
  must(/^\d{4}$/.test(String(pin || '')), 400, 'Enter your 4-digit PIN');
  const rows = check(await db().from('promoters').select('*').eq('active', true).not('phone', 'is', null), 'Promoters');
  const found = rows.filter((r) => mobileOf(r.phone) === mobile);
  must(found.length > 0, 404, 'This number isn’t set up — ask your manager to add it in the dashboard');
  must(found.length === 1, 409, 'Two promoters share this number — ask your manager to fix it');
  await checkPin(found[0], pin);
  return found[0];
}

// A location sent by a browser, cleaned up; {} when it's missing or nonsense.
export function geo({ lat, lng, accuracy } = {}) {
  const a = Number(lat); const b = Number(lng);
  if (lat == null || lng == null || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return {};
  const acc = Number(accuracy);
  return { lat: a, lng: b, accuracy_m: accuracy != null && Number.isFinite(acc) ? Math.min(100000, Math.round(acc)) : null };
}
export function metres(a, b) {
  const R = Math.PI / 180; const x = (b.lng - a.lng) * R * Math.cos(((a.lat + b.lat) / 2) * R); const y = (b.lat - a.lat) * R;
  return Math.round(Math.hypot(x, y) * 6371000);
}

// Where a tablet is: kept from its own location whenever a promoter uses it. This is
// also how the app knows where each store is.
export async function placeTablet(d, where) {
  if (where.lat == null || !d.id || (where.accuracy_m != null && where.accuracy_m > 500)) return;
  await db().from('devices').update({ ...where, located_at: new Date().toISOString() }).eq('id', d.id);
}

// The store a phone is standing in: the nearest one with a tablet whose location is known.
const NEAR_M = 300;
export async function storeNear(where) {
  if (where.lat == null || (where.accuracy_m != null && where.accuracy_m > 500)) return null;
  const { data } = await db().from('devices').select('store_id, lat, lng').eq('claimed', true).eq('role', 'tablet').not('store_id', 'is', null).not('lat', 'is', null);
  const best = (data || []).map((t) => ({ id: t.store_id, m: metres(where, t) })).sort((a, b) => a.m - b.m)[0];
  return best && best.m <= NEAR_M ? best.id : null;
}

// Signing in at another store moves the promoter there; nobody types transfers in.
export async function moveTo(p, storeId, how) {
  if (!storeId || p.store_id === storeId) return false;
  const sb = db(); const from = p.store_id || null;
  // Only the request that really changes the store writes the history line.
  let q = sb.from('promoters').update({ store_id: storeId }).eq('id', p.id);
  q = from ? q.eq('store_id', from) : q.is('store_id', null);
  const changed = check(await q.select('id'), 'Promoter');
  p.store_id = storeId;
  if (!changed.length) return false;
  check(await sb.from('promoter_transfers').insert({ promoter_id: p.id, from_store_id: from, to_store_id: storeId, note: how, moved_by: 'Automatic' }), 'Transfer');
  return true;
}

export async function logLogin(p, { storeId, deviceId, via, where }) {
  return check(await db().from('promoter_logins').insert({ promoter_id: p.id, store_id: storeId || null, device_id: deviceId || null, via, ...where }).select('id').single(), 'Login').id;
}

// Sign in on a store tablet.
export async function tabletLogin(d, body) {
  must(d.role === 'tablet' && d.claimed, 403, 'Only store tablets');
  const p = await findByMobile(body.phone, body.pin);
  const where = geo(body);
  const loginId = await logLogin(p, { storeId: d.store_id, deviceId: d.id, via: 'tablet', where });
  await placeTablet(d, where);
  const moved = await moveTo(p, d.store_id, `Signed in on ${d.name || 'a store tablet'}`);
  return { promoterId: p.id, loginId, moved, me: await dashboard(p, d, null) };
}
// The tablet found its location a moment after the sign-in: add it to that sign-in.
export async function tabletLoginPlace(d, body) {
  const p = await authPromoter(d, body.promoterId, body.pin);
  const where = geo(body);
  must(where.lat != null, 400, 'No location');
  await db().from('promoter_logins').update(where).eq('id', String(body.loginId || '')).eq('promoter_id', p.id).eq('device_id', d.id).is('lat', null);
  await placeTablet(d, where);
  return { ok: true };
}

// The PIN itself, with lockout (5 wrong tries → 10 minutes). Used by the tablet and the phone page.
export async function checkPin(p, pin) {
  const sb = db();
  if (p.locked_until && Date.parse(p.locked_until) > Date.now()) throw new HttpError(429, 'Too many wrong PINs — try again in 10 minutes');
  if (pinHash(p.id, String(pin || '')) !== p.pin_hash) {
    const fails = (p.failed_pins || 0) + 1;
    await sb.from('promoters').update({ failed_pins: fails >= 5 ? 0 : fails, locked_until: fails >= 5 ? new Date(Date.now() + 10 * 60000).toISOString() : null }).eq('id', p.id);
    throw new HttpError(403, fails >= 5 ? 'Too many wrong PINs — try again in 10 minutes' : 'Wrong PIN');
  }
  if (p.failed_pins) await sb.from('promoters').update({ failed_pins: 0, locked_until: null }).eq('id', p.id);
}

export const lateFor = (p, iso) => {
  if (!p.shift_start) return false;
  const t = new Date(Date.parse(iso) + IST);
  const [h, m] = p.shift_start.split(':').map(Number);
  return t.getUTCHours() * 60 + t.getUTCMinutes() > h * 60 + m + 10;
};

async function productList() {
  const rows = check(await db().from('products').select('id, title, sh_title, price, sh_price, image_url, sh_image, gallery, sh_images, sort').eq('active', true).order('sort'), 'Products');
  return rows.map((r) => ({
    id: r.id, title: String(r.title || r.sh_title || 'Product').replace(/\s+[-–|].*$/, ''),
    price: r.price != null ? Number(r.price) : r.sh_price != null ? Number(r.sh_price) : null,
    image: (Array.isArray(r.gallery) && r.gallery[0]) || r.image_url || r.sh_image || (r.sh_images || [])[0] || null,
  }));
}

// Everything the promoter's own dashboard shows.
export async function me(d, { promoterId, pin, month }) {
  const p = await authPromoter(d, promoterId, pin);
  return dashboard(p, d, month);
}

export async function dashboard(p, d, month) {
  const sb = db();
  const today = istDay();
  const m = MONTH.test(month || '') ? month : today.slice(0, 7);
  const mStart = `${m}-01`; const mEnd = `${nextMonth(m)}-01`;
  const { data: mt } = await sb.from('promoter_targets').select('target_type, target_value').eq('promoter_id', p.id).eq('month', m).maybeSingle();
  const target = mt ? { type: mt.target_type, value: Number(mt.target_value) } : p.target_value ? { type: p.target_type, value: Number(p.target_value) } : null;
  const [att, reports, leaves, products, store] = await Promise.all([
    sb.from('attendance').select('kind, created_at').eq('promoter_id', p.id).gte('created_at', dayStartIso(mStart)).lt('created_at', dayStartIso(mEnd)).order('created_at'),
    sb.from('daily_reports').select('day, sales, units, value, interactions, competitor_notes, notes').eq('promoter_id', p.id).order('day'),
    sb.from('leave_requests').select('id, kind, from_date, to_date, reason, status, decision_note, created_at').eq('promoter_id', p.id).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(60),
    productList(),
    p.store_id ? sb.from('stores').select('name').eq('id', p.store_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const attRows = check(att, 'Attendance'); const repRows = check(reports, 'Reports'); const leaveRows = check(leaves, 'Leave');

  // attendance by day
  const days = {};
  for (const a of attRows) {
    const k = istDay(Date.parse(a.created_at));
    const x = days[k] || (days[k] = { in: null, out: null, late: false, ms: 0, open: null });
    if (a.kind === 'in') { if (!x.in) { x.in = a.created_at; x.late = lateFor(p, a.created_at); } x.open = a.created_at; }
    else { x.out = a.created_at; if (x.open) { x.ms += Date.parse(a.created_at) - Date.parse(x.open); x.open = null; } }
  }
  const attendance = Object.entries(days).map(([day, x]) => ({ day, in: x.in, out: x.out, late: x.late, minutes: Math.round(x.ms / 60000) }));

  // sales
  const byMonth = new Map(); const total = { units: 0, value: 0, interactions: 0 };
  for (const r of repRows) {
    const k = r.day.slice(0, 7);
    const x = byMonth.get(k) || { month: k, units: 0, value: 0, interactions: 0, days: 0 };
    x.units += r.units; x.value += Number(r.value); x.interactions += r.interactions; x.days += 1;
    byMonth.set(k, x);
    total.units += r.units; total.value += Number(r.value); total.interactions += r.interactions;
  }
  const inMonth = repRows.filter((r) => r.day.startsWith(m));
  const byProduct = new Map();
  for (const r of inMonth) for (const s of r.sales || []) {
    const x = byProduct.get(s.productId) || { productId: s.productId, title: s.title, qty: 0, value: 0 };
    x.qty += s.qty; x.value += s.qty * (s.price || 0); byProduct.set(s.productId, x);
  }
  const todayAtt = days[today];
  const lastToday = attRows.filter((a) => istDay(Date.parse(a.created_at)) === today).pop();
  return {
    promoter: { id: p.id, name: p.name, store: store.data?.name || null, shiftStart: p.shift_start, target },
    today: { day: today, in: lastToday?.kind === 'in', firstIn: todayAtt?.in || null, lastOut: todayAtt?.out || null, report: repRows.find((r) => r.day === today) || null },
    month: {
      key: m, ...(byMonth.get(m) || { units: 0, value: 0, interactions: 0, days: 0 }),
      byProduct: [...byProduct.values()].sort((a, b) => b.qty - a.qty),
      reports: inMonth.map((r) => ({ day: r.day, units: r.units, value: Number(r.value), interactions: r.interactions })),
      attendance,
    },
    history: [...byMonth.values()].sort((a, b) => b.month.localeCompare(a.month)).slice(0, 24),
    total,
    leaves: leaveRows,
    products,
  };
}

// End-of-day report: units sold per product, people spoken to, competitor notes.
export async function report(d, body) {
  return reportFor(await authPromoter(d, body.promoterId, body.pin), d, body);
}
export async function reportFor(p, d, body) {
  const products = new Map((await productList()).map((x) => [x.id, x]));
  const sales = (Array.isArray(body.sales) ? body.sales : []).map((s) => {
    const pr = products.get(s?.productId); const qty = Math.floor(Number(s?.qty));
    return pr && qty > 0 && qty <= 500 ? { productId: pr.id, title: pr.title, qty, price: pr.price || 0 } : null;
  }).filter(Boolean);
  const interactions = Math.max(0, Math.min(5000, Math.floor(Number(body.interactions) || 0)));
  const row = {
    promoter_id: p.id, store_id: d.store_id || p.store_id, device_id: d.id, day: istDay(), sales,
    units: sales.reduce((n, s) => n + s.qty, 0), value: sales.reduce((n, s) => n + s.qty * s.price, 0), interactions,
    competitor_notes: String(body.competitor || '').trim().slice(0, 1500), notes: String(body.notes || '').trim().slice(0, 1500),
  };
  check(await db().from('daily_reports').upsert(row, { onConflict: 'promoter_id,day' }), 'Report');
  return dashboard(p, d, null);
}

// Leave (a date range) or week off (one day; one per Monday–Sunday week).
export async function leave(d, body) {
  return leaveFor(await authPromoter(d, body.promoterId, body.pin), d, body);
}
export async function leaveFor(p, d, body) {
  const sb = db();
  if (body.cancelId) {
    check(await sb.from('leave_requests').update({ status: 'cancelled' }).eq('id', String(body.cancelId)).eq('promoter_id', p.id).eq('status', 'pending'), 'Leave');
    return dashboard(p, d, null);
  }
  const kind = body.kind === 'weekoff' ? 'weekoff' : 'leave';
  const from = String(body.from || ''); const to = kind === 'weekoff' ? from : String(body.to || body.from || '');
  must(DAY.test(from) && DAY.test(to), 400, 'Pick the date');
  must(from >= istDay(), 400, 'Pick today or a later date');
  must(to >= from, 400, 'The last day must be after the first');
  must(to <= addDays(from, 30), 400, 'Up to 30 days at a time — ask your manager for longer');
  const { data: open } = await sb.from('leave_requests').select('id, kind, from_date, to_date').eq('promoter_id', p.id).in('status', ['pending', 'approved']).lte('from_date', kind === 'weekoff' ? addDays(monday(from), 6) : to).gte('to_date', kind === 'weekoff' ? monday(from) : from);
  if (kind === 'weekoff') must(!(open || []).some((r) => r.kind === 'weekoff'), 400, 'You already have a week off in that week');
  must(!(open || []).some((r) => r.from_date <= to && r.to_date >= from), 400, 'You already asked for time off on those dates');
  check(await sb.from('leave_requests').insert({ promoter_id: p.id, store_id: p.store_id || d.store_id, kind, from_date: from, to_date: to, reason: String(body.reason || '').trim().slice(0, 500) }), 'Leave');
  return dashboard(p, d, null);
}
