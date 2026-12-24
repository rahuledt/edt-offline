// Shared server helpers for the EDT Offline API (Vercel functions).
// Files in api/_lib are not exposed as endpoints.
import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

export const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

let client = null;
export function db() {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new HttpError(500, 'Server not set up: add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel');
  client ||= createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const randomKey = (bytes = 16) => crypto.randomBytes(bytes).toString('hex');
// Promoter PINs are stored only as a hash tied to the promoter.
export const pinHash = (promoterId, pin) => sha256(`edt-promoter:${promoterId}:${pin}`);

export function secretMatches(secret, hash) {
  if (!secret || !hash) return false;
  const a = Buffer.from(sha256(secret)); const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Short, easy-to-type pairing code (no 0/O/1/I/L).
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function pairCode() {
  const bytes = crypto.randomBytes(6);
  return Array.from(bytes, (b) => ALPHA[b % ALPHA.length]).join('');
}
export const normalizeCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Every device listens on its own private-by-obscurity channel.
export const channelFor = (device) => `edtdev-${device.id}-${device.channel_key}`;

// Push messages to devices through Supabase Realtime (HTTP broadcast).
export async function broadcast(messages) {
  if (!messages.length) return;
  const headers = { apikey: SERVICE_KEY, 'Content-Type': 'application/json' };
  if (SERVICE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  try {
    const r = await fetch(`${SUPABASE_URL}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages: messages.map((m) => ({ topic: m.topic, event: m.event, payload: m.payload || {}, private: false })) }),
    });
    if (!r.ok) console.warn('broadcast failed', r.status, await r.text());
  } catch (e) {
    console.warn('broadcast error', e.message);
  }
}

export const toDevice = (device, event, payload = {}) => ({ topic: channelFor(device), event, payload });

// Wrap a handler: JSON in/out, errors → { error }.
export function handler(fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
      const out = await fn(req, body || {}, res);
      if (!res.headersSent) res.status(200).json(out ?? { ok: true });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) res.status(status).json({ error: e.message || 'Server error' });
    }
  };
}

export function must(cond, status, message) { if (!cond) throw new HttpError(status, message); }

export function check(result, what = 'Database') {
  if (result.error) throw new HttpError(500, `${what}: ${result.error.message}`);
  return result.data;
}

// ---------- authenticated device ----------
export async function loadDevice(id, secret) {
  must(typeof id === 'string' && id.length > 10, 400, 'Missing device id');
  const { data, error } = await db().from('devices').select('*').eq('id', id).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  must(data, 404, 'Unknown device');
  must(secretMatches(secret, data.secret_hash), 403, 'Bad device secret');
  return data;
}

// ---------- products, videos and loops as devices see them ----------
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
export const categoryOf = (title = '') => (/suki|dryer|hair/i.test(title) ? 'beauty' : 'kitchen');

export function effectiveProduct(p, mediaById, videoIdsByProduct) {
  const video = p.video_id ? mediaById.get(p.video_id) : null;
  // Dashboard gallery (ordered, first = main) wins; otherwise the Shopify photos.
  const gallery = Array.isArray(p.gallery) ? p.gallery.filter(Boolean) : [];
  const images = gallery.length ? gallery : (Array.isArray(p.sh_images) ? p.sh_images : []);
  const image = gallery[0] || p.image_url || p.sh_image || images[0] || null;
  const title = p.title || p.sh_title || 'Untitled';
  return {
    id: p.id,
    handle: p.handle,
    title,
    category: categoryOf(`${title} ${p.handle || ''}`),
    tagline: p.tagline || '',
    price: num(p.price) ?? num(p.sh_price),
    compareAt: num(p.sh_compare_at),
    image,
    // The product alone on a see-through background (dashboard → Products → Cut-out).
    cutout: p.cutout_url || null,
    images: [image, ...images.filter((u) => u !== image)].filter(Boolean).slice(0, 12),
    description: p.description || p.sh_description || '',
    bullets: Array.isArray(p.bullets) ? p.bullets.filter(Boolean) : [],
    video: video ? { id: video.id, url: video.url, name: video.name } : null,
    videoIds: videoIdsByProduct.get(p.id) || [],
    // Stars only once a product has a few reviews (2 reviews can't speak for a product).
    rating: (p.sh_review_count || 0) >= 5 ? num(p.sh_rating) : null, reviewCount: p.sh_review_count || 0,
    reviews: (Array.isArray(p.sh_reviews) ? p.sh_reviews : [])
      .filter((r) => r && !(p.hidden_reviews || []).includes(r.id) && (r.rating || 0) >= 4 && String(r.text || '').trim().length >= 12)
      .slice(0, 12),
    specs: (Array.isArray(p.specs) ? p.specs : []).filter((r) => r && r.label).map((r) => ({ label: String(r.label), value: String(r.value || ''), alt: String(r.alt || ''), alt2: String(r.alt2 || '') })),
    compareLabel: p.compare_label || '',
    compareLabel2: p.compare_label2 || '',
    compareImage: p.compare_image || null,
    compareImage2: p.compare_image2 || null,
    reports: (Array.isArray(p.reports) ? p.reports : []).filter((r) => r && Array.isArray(r.pages) && r.pages.length)
      .map((r) => ({ id: r.id, title: r.title || 'Test report', lab: r.lab || '', date: r.date || '', pages: r.pages.slice(0, 20), pdf: r.pdf || null })),
    sort: p.sort,
  };
}

export const libraryItem = (m) => ({
  id: m.id, url: m.url, thumb: m.thumb_url || null, name: m.name, source: m.source || 'upload',
  credit: m.credit || null, caption: (m.caption || '').slice(0, 220), productIds: m.product_ids || [],
  w: m.width || null, h: m.height || null, duration: m.duration ? Number(m.duration) : null,
});

// Turn a loop into the ordered list of video ids it plays.
export function resolveLoop(loop, library) {
  const byId = new Map(library.map((v) => [v.id, v]));
  let ids = [];
  if (loop.mode === 'assorted') {
    const lists = (loop.product_ids || []).map((pid) => library.filter((v) => v.productIds.includes(pid)).slice(0, loop.per_product || 3));
    const longest = Math.max(0, ...lists.map((l) => l.length));
    for (let i = 0; i < longest; i++) for (const l of lists) if (l[i] && !ids.includes(l[i].id)) ids.push(l[i].id);
  } else {
    ids = (loop.video_ids || []).filter((id) => byId.has(id));
  }
  return { id: loop.id, name: loop.name, mode: loop.mode, videoIds: ids, productIds: loop.product_ids || [], startsOn: loop.starts_on, endsOn: loop.ends_on };
}

export async function loadCatalog({ onlyActive = true, storeId = null } = {}) {
  const sb = db();
  let q = sb.from('products').select('*').order('sort').order('created_at');
  if (onlyActive) q = q.eq('active', true);
  const [products, media, loops] = await Promise.all([
    q,
    sb.from('media').select('*').order('created_at', { ascending: false }),
    sb.from('loops').select('*').order('created_at'),
  ]);
  const mediaRows = check(media, 'Media');
  // A video turned off in the library is off everywhere, including as a product's hero video.
  const mediaById = new Map(mediaRows.filter((m) => !m.hidden).map((m) => [m.id, m]));
  // A video limited to some stores only reaches screens in those stores.
  const inStore = (m) => !(m.store_ids || []).length || (storeId && m.store_ids.includes(storeId));
  const library = mediaRows.filter((m) => m.kind === 'video' && !m.hidden && inStore(m)).map(libraryItem);
  const videoIdsByProduct = new Map();
  for (const v of library) for (const pid of v.productIds) videoIdsByProduct.set(pid, [...(videoIdsByProduct.get(pid) || []), v.id]);
  return {
    products: check(products, 'Products').map((p) => effectiveProduct(p, mediaById, videoIdsByProduct)),
    media: mediaRows,
    library,
    loops: check(loops, 'Loops').map((l) => resolveLoop(l, library)),
  };
}

// ---------- dashboard staff ----------
export const STAFF_DOMAIN = 'edtlife.com';
export async function staffEmail(req) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  must(token, 401, 'Not signed in');
  const { data, error } = await db().auth.getUser(token);
  must(!error && data?.user?.email, 401, 'Session expired — sign in again');
  const email = data.user.email.toLowerCase();
  // Anyone at the company signing in with Google, or anyone on the staff list.
  const providers = data.user.app_metadata?.providers || [data.user.app_metadata?.provider];
  if (email.endsWith(`@${STAFF_DOMAIN}`) && providers.includes('google')) return email;
  const { data: staff } = await db().from('staff').select('email').ilike('email', email).maybeSingle();
  must(staff, 403, `${email} is not on the staff list`);
  return email;
}

// Staff password on store screens (staff panel, kiosk settings). Only a salted hash is
// kept here; set STAFF_PASSWORD in Vercel to change it without a code change.
const STAFF_SALT = 'ed58d56a95b3b80c257f0c883a3fedf3';
const STAFF_HASH = 'a4430ebff18b407a20c9d6791021b6a76db6395e73d1e21f0c10faecd09e1d6a';
export function staffPasswordOk(given) {
  const v = String(given || '').slice(0, 64);
  const want = process.env.STAFF_PASSWORD ? crypto.scryptSync(process.env.STAFF_PASSWORD, STAFF_SALT, 32) : Buffer.from(STAFF_HASH, 'hex');
  return crypto.timingSafeEqual(crypto.scryptSync(v, STAFF_SALT, 32), want);
}

export async function contentRev() {
  const { data, error } = await db().rpc('content_rev');
  if (error) throw new HttpError(500, error.message);
  return data;
}

export const publicUrl = (bucket, path) => db().storage.from(bucket).getPublicUrl(path).data.publicUrl;

// Upload a portrait (base64 JPEG/PNG) and tell the TV.
export async function storePortrait({ tv, imageBase64, mime = 'image/jpeg', source }) {
  must(typeof imageBase64 === 'string' && imageBase64.length > 1000, 400, 'Missing image');
  must(imageBase64.length < 6_000_000, 413, 'Image too large');
  const ext = mime.includes('webp') ? 'webp' : mime.includes('png') ? 'png' : 'jpg';
  mime = ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'image/jpeg';
  const path = `${tv.id}/${new Date().toISOString().slice(0, 10)}/${Date.now()}-${randomKey(4)}.${ext}`;
  const up = await db().storage.from('portraits').upload(path, Buffer.from(imageBase64, 'base64'), { contentType: mime, upsert: false });
  if (up.error) throw new HttpError(500, `Upload: ${up.error.message}`);
  const url = publicUrl('portraits', path);
  const row = check(await db().from('portraits').insert({ tv_id: tv.id, store_id: tv.store_id, source, url, storage_path: path }).select('id, created_at').single(), 'Portraits');
  await broadcast([toDevice(tv, 'cmd', { type: 'portrait', id: row.id, url, ts: Date.parse(row.created_at) })]);
  await prunePortraits();
  return { id: row.id, url };
}

export const APP_ORIGIN = (req) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return process.env.PUBLIC_APP_URL || `${proto}://${host}`;
};

// Customer photos aren't kept forever: portraits older than PORTRAIT_KEEP_DAYS
// (default 30) are deleted, a batch at a time, whenever a new one arrives.
export async function prunePortraits() {
  try {
    const days = Number(process.env.PORTRAIT_KEEP_DAYS || 30);
    const cutoff = new Date(Date.now() - days * 864e5).toISOString();
    const { data } = await db().from('portraits').select('id, storage_path').lt('created_at', cutoff).limit(100);
    if (!data?.length) return;
    const paths = data.map((p) => p.storage_path).filter(Boolean);
    if (paths.length) await db().storage.from('portraits').remove(paths);
    await db().from('portraits').delete().in('id', data.map((p) => p.id));
  } catch (e) { console.warn('prunePortraits', e.message); }
}

// Hair close-ups are promised to be gone after 24 h: the hourly job (api/cron.js) deletes
// those older than 23 h, a batch at a time.
export async function pruneCloseUps() {
  try {
    const cutoff = new Date(Date.now() - 23 * 36e5).toISOString();
    const box = db().storage.from('hairtests');
    const drop = async (paths) => { if (!paths.length) return; const rm = await box.remove(paths); if (rm.error) throw new Error(rm.error.message); };
    const { data } = await db().from('hair_tests').select('id, image_paths').eq('images_deleted', false).lt('created_at', cutoff).limit(50);
    if (data?.length) {
      await drop(data.flatMap((t) => t.image_paths || []));
      await db().from('hair_tests').update({ images_deleted: true, image_paths: [] }).in('id', data.map((t) => t.id));
    }
    // Close-ups whose test never finished have no row above: go by the files themselves (day/test/file).
    const names = async (path) => { const r = await box.list(path, { limit: 200 }); if (r.error) throw new Error(r.error.message); return r.data || []; };
    for (const day of (await names('')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.name) && d.name <= cutoff.slice(0, 10))) {
      for (const test of await names(day.name)) {
        const files = await names(`${day.name}/${test.name}`);
        await drop(files.filter((f) => f.created_at && f.created_at < cutoff).map((f) => `${day.name}/${test.name}/${f.name}`));
      }
    }
  } catch (e) { console.warn('pruneCloseUps', e.message); }
}

const PHOTO_KEEP_DAYS = Number(process.env.ATTENDANCE_PHOTO_DAYS || 60);
export async function pruneAttendancePhotos() {
  try {
    const cutoff = new Date(Date.now() - PHOTO_KEEP_DAYS * 864e5).toISOString();
    const { data } = await db().from('attendance').select('id, photo_path').lt('created_at', cutoff).not('photo_path', 'is', null).limit(100);
    if (!data?.length) return;
    await db().storage.from('attendance').remove(data.map((a) => a.photo_path));
    await db().from('attendance').update({ photo_path: null }).in('id', data.map((a) => a.id));
  } catch (e) { console.warn('pruneAttendancePhotos', e.message); }
}

// ---------- offers ----------
// Offers for one store that have not ended (screens check start/end times themselves).
export async function loadOffers(storeId) {
  const now = new Date().toISOString();
  const rows = check(await db().from('offers').select('*').eq('active', true).or(`ends_at.is.null,ends_at.gt.${now}`), 'Offers');
  return rows.filter((o) => !(o.store_ids || []).length || (storeId && o.store_ids.includes(storeId))).map((o) => ({
    id: o.id, kind: o.kind, title: o.title, text: o.text, hasCode: Boolean(o.code), askPhone: o.ask_phone,
    discountType: o.discount_type, discountValue: num(o.discount_value),
    productIds: o.product_ids || [], startsAt: o.starts_at, endsAt: o.ends_at, showTimer: Boolean(o.show_timer),
  }));
}

// Signed links for "send to my phone" so a QR can't be edited to another store.
const GO_KEY = () => sha256(`edt-go:${process.env.SUPABASE_SERVICE_ROLE_KEY || 'dev'}`);
export const goSig = (s, p, d) => sha256(`${GO_KEY()}:${s}:${p}:${d}`).slice(0, 16);

// ---------- reviews from the website (Loox / Judge.me / JSON-LD) ----------
function balancedJson(src, start) {
  let depth = 0; let inStr = false; let esc = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return src.slice(start, i + 1); }
  }
  return null;
}
const decode = (s) => String(s || '').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export function parseReviews(html, handle) {
  const out = { rating: null, count: null, reviews: [] };
  // 1. Loox review feed JSON (featured reviews with photos)
  const fi = html.indexOf('{"version":1,"updatedAt"');
  if (fi >= 0) {
    try {
      const feed = JSON.parse(balancedJson(html, fi));
      out.reviews = (feed.reviews || []).filter((r) => !r.product?.handle || r.product.handle === handle).map((r) => ({
        id: String(r.id), rating: Number(r.rating) || null, text: String(r.review || '').slice(0, 700), author: r.author || '',
        date: r.date || null, verified: Boolean(r.verified),
        photos: (r.media || []).filter((m) => m.t === 'photo' && m.src).map((m) => (m.src.startsWith('//') ? `https:${m.src}` : m.src)).slice(0, 3),
      }));
    } catch { /* ignore */ }
  }
  // 2. JSON-LD aggregateRating
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1]);
      for (const node of [j, ...(Array.isArray(j['@graph']) ? j['@graph'] : []), ...(Array.isArray(j) ? j : [])]) {
        const a = node?.aggregateRating;
        if (a && a.ratingValue) { out.rating = Number(a.ratingValue); out.count = Number(a.reviewCount || a.ratingCount) || null; }
      }
    } catch { /* ignore */ }
  }
  // 3. Loox's own product schema object in a page script
  if (out.rating == null) {
    const i = html.indexOf('productLdJsonSchema');
    const seg = i >= 0 ? html.slice(i, i + 1500) : '';
    const r = seg.match(/"ratingValue"\s*:\s*"?([\d.]+)/)?.[1]; const n = seg.match(/"(?:reviewCount|ratingCount)"\s*:\s*"?(\d+)/)?.[1];
    if (r) { out.rating = Number(r); out.count = n ? Number(n) : null; }
  }
  // 4. Loox / Judge.me badges
  if (out.rating == null) {
    const lx = html.match(/class=["'][^"']*loox-rating[^"']*["'][^>]*>/i)?.[0] || '';
    const r = lx.match(/data-rating=["']([\d.]+)/)?.[1]; const n = lx.match(/data-raters=["'](\d+)/)?.[1];
    if (r) { out.rating = Number(r); out.count = n ? Number(n) : null; }
  }
  if (out.rating == null) {
    const r = html.match(/data-average-rating=["']([\d.]+)/)?.[1]; const n = html.match(/data-number-of-reviews=["'](\d+)/)?.[1];
    if (r) { out.rating = Number(r); out.count = n ? Number(n) : null; }
  }
  out.reviews.forEach((r) => { r.text = decode(r.text); r.author = decode(r.author); });
  return out;
}
