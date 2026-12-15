// EDT Offline — the promoter's phone page (store.edtlife.com/promoter).
// For stores without a tablet, or when the tablet is busy: the promoter signs in
// with their mobile number and the same 4-digit PIN they use on the tablet.
// POST { action, token?, ... }
//   login    { phone, pin }              → { token, me }
//   me       { month? }                  → their dashboard (sales, target, attendance, leave)
//   catalog                               → products, videos and offers to show customers
//   attend   { imageBase64, lat, lng }   → check in / out with a selfie (location required)
//   report   { sales, interactions, … }  → end-of-day report
//   leave    { kind, from, to, reason }  → week off / leave request (or { cancelId })
//   lead     { productId, name, phone }  → "send to customer": saves the lead, WhatsApps the link
import crypto from 'node:crypto';
import { db, handler, must, check, sha256, randomKey, loadCatalog, loadOffers, APP_ORIGIN, HttpError, goSig } from './_lib/server.js';
import { checkPin, dashboard, reportFor, leaveFor, lateFor } from './_lib/promoter.js';
import { sendProductLink, whatsappReady } from './_lib/whatsapp.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_DAYS = 30;
const KEY = () => sha256(`edt-promoter-session:${process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || 'dev'}`);
// A new PIN (or switching the promoter off) signs the phone out, because the PIN hash is part of the signature.
const sign = (p, exp) => crypto.createHmac('sha256', KEY()).update(`${p.id}:${exp}:${p.pin_hash}`).digest('hex').slice(0, 40);
const tokenFor = (p) => { const exp = Date.now() + SESSION_DAYS * 864e5; return `${p.id}.${exp}.${sign(p, exp)}`; };
const mobileOf = (v) => String(v || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');

async function session(token) {
  const [id, exp, sig] = String(token || '').split('.');
  must(UUID.test(id || '') && Number(exp) > Date.now(), 401, 'Please sign in again');
  const { data: p } = await db().from('promoters').select('*').eq('id', id).maybeSingle();
  must(p && p.active, 401, 'Please sign in again');
  const want = sign(p, exp);
  must(sig && sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want)), 401, 'Please sign in again');
  return p;
}

// The phone stands in for a device: same store as the promoter, no device id.
const asDevice = (p) => ({ id: null, store_id: p.store_id || null, role: 'phone' });

export default handler(async (req, body) => {
  must(req.method === 'POST', 405, 'POST only');
  const { action } = body;
  if (action === 'login') return login(body);
  const p = await session(body.token);
  const d = asDevice(p);
  switch (action) {
    case 'me': return dashboard(p, d, body.month);
    case 'catalog': return catalog(req, p);
    case 'attend': return attend(p, body);
    case 'report': return reportFor(p, d, body);
    case 'leave': return leaveFor(p, d, body);
    case 'lead': return lead(req, p, body);
    default: throw new HttpError(400, 'Unknown action');
  }
});

async function login({ phone, pin }) {
  const mobile = mobileOf(phone);
  must(/^\d{10}$/.test(mobile), 400, 'Enter your 10-digit mobile number');
  must(/^\d{4}$/.test(String(pin || '')), 400, 'Enter your 4-digit PIN');
  const rows = check(await db().from('promoters').select('*').eq('active', true).not('phone', 'is', null), 'Promoters');
  const found = rows.filter((r) => mobileOf(r.phone) === mobile);
  must(found.length > 0, 404, 'This number isn’t set up — ask your manager to add it in the dashboard');
  must(found.length === 1, 409, 'Two promoters share this number — ask your manager to fix it');
  const p = found[0];
  await checkPin(p, pin);
  return { token: tokenFor(p), me: await dashboard(p, asDevice(p), null) };
}

async function catalog(req, p) {
  const sb = db();
  const [{ products, library }, offers, store] = await Promise.all([
    loadCatalog({ storeId: p.store_id || null }),
    loadOffers(p.store_id || null),
    p.store_id ? sb.from('stores').select('id, name, city').eq('id', p.store_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    products, library, offers,
    store: store.data || null,
    shopUrl: (process.env.SHOPIFY_STORE_URL || 'https://edtworld.com').replace(/\/+$/, ''),
    whatsapp: whatsappReady(),
  };
}

// Check in / out from the phone. Unlike the tablet, the location is required,
// so the manager can see where the selfie was taken.
async function attend(p, { imageBase64, mime, lat, lng, accuracy }) {
  const sb = db();
  must(typeof imageBase64 === 'string' && imageBase64.length > 1000 && imageBase64.length < 2_500_000, 400, 'Take a photo to check in');
  const a = Number(lat); const b = Number(lng);
  must(lat != null && lng != null && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180, 400, 'Turn on location for this page to check in from your phone');
  const IST = 330 * 60000;
  const d0 = new Date(Date.now() + IST); d0.setUTCHours(0, 0, 0, 0);
  const dayStart = new Date(d0.getTime() - IST).toISOString();
  const { data: lastRow } = await sb.from('attendance').select('kind').eq('promoter_id', p.id).gte('created_at', dayStart).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const kind = lastRow?.kind === 'in' ? 'out' : 'in';
  const ext = /webp/.test(mime || '') ? 'webp' : 'jpg';
  const path = `${new Date().toISOString().slice(0, 10)}/${p.id}/${kind}-phone-${Date.now()}-${randomKey(3)}.${ext}`;
  const up = await sb.storage.from('attendance').upload(path, Buffer.from(imageBase64, 'base64'), { contentType: ext === 'webp' ? 'image/webp' : 'image/jpeg' });
  if (up.error) throw new HttpError(500, `Photo: ${up.error.message}`);
  const acc = Number(accuracy);
  const row = check(await sb.from('attendance').insert({
    promoter_id: p.id, store_id: p.store_id || null, device_id: null, kind, photo_path: path,
    lat: a, lng: b, accuracy_m: Number.isFinite(acc) ? Math.min(100000, Math.round(acc)) : null,
  }).select('created_at').single(), 'Attendance');
  return { ok: true, kind, at: row.created_at, late: kind === 'in' && lateFor(p, row.created_at), me: await dashboard(p, asDevice(p), null) };
}

// "Send to customer": the same signed product link the tablet's QR uses, with the
// promoter (not a tablet) as the source.
async function lead(req, p, { productId, name, phone, offersOk, qrOnly }) {
  must(UUID.test(productId || ''), 400, 'Product required');
  must(p.store_id, 400, 'You are not set up for a store yet — ask your manager');
  const sb = db();
  const { data: prod } = await sb.from('products').select('id, title, sh_title').eq('id', productId).maybeSingle();
  must(prod, 404, 'Product not found');
  const s = p.store_id; const dv = p.id.slice(0, 8);
  const url = `${APP_ORIGIN(req)}/go?s=${s}&p=${prod.id}&d=${dv}&k=${goSig(s, prod.id, dv)}`;
  if (qrOnly) return { url };
  const mobile = mobileOf(phone);
  must(/^[6-9]\d{9}$/.test(mobile), 400, 'Enter a 10-digit mobile number');
  const who = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  must(who.length >= 2, 400, 'Enter the customer’s name');
  const { count } = await sb.from('leads').select('id', { count: 'exact', head: true }).eq('source', 'promoter').eq('link', url).gte('created_at', new Date(Date.now() - 36e5).toISOString());
  must((count || 0) < 60, 429, 'Too many in the last hour — try again later');
  const { data: again } = await sb.from('leads').select('id, wa_status').eq('source', 'promoter').eq('phone', mobile).eq('product_id', prod.id).gte('created_at', new Date(Date.now() - 3 * 6e4).toISOString()).limit(1);
  if (again?.length) return { url, whatsapp: again[0].wa_status === 'sent' ? 'sent' : 'failed' };
  const ins = await sb.from('leads').insert({ store_id: s, device_id: null, product_id: prod.id, source: 'promoter', name: who, phone: mobile, consent: Boolean(offersOk), link: url, wa_status: 'pending' }).select('id').single();
  if (ins.error) throw new HttpError(500, ins.error.message);
  const title = prod.title || prod.sh_title || 'product';
  const r = await sendProductLink({ phone: mobile, name: who, productTitle: title, url });
  await sb.from('leads').update({ wa_status: r.status, wa_message_id: r.id || null, wa_error: r.error || null }).eq('id', ins.data.id);
  if (process.env.LEADS_WEBHOOK_URL) {
    fetch(process.env.LEADS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'promoter', promoter: p.name, product: title, name: who, phone: mobile, consent: Boolean(offersOk), link: url }) }).catch(() => {});
  }
  return { url, whatsapp: r.status };
}
