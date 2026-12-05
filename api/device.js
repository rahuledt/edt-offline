// EDT Offline — everything a TV or tablet asks the server.
// POST { action, id, secret, ... }
//   register  → { id, pairCode }             (new device, shows code on screen)
//   bundle    → device, config, products, videos, loops…   (everything needed to run)
//   heartbeat → { rev }                       (online status; rev changes → re-fetch bundle)
//   command   → tablet → its linked TV        (showProduct / playVideo / boothStatus …)
//   portrait  → tablet booth → linked TV      (uploads the anime portrait)
//   staff     → tablet staff panel (PIN)      (switch loop, feature a product, control the TV)
import {
  db, handler, must, check, sha256, pairCode, randomKey, pinHash, loadDevice, loadCatalog, contentRev,
  channelFor, broadcast, toDevice, storePortrait, APP_ORIGIN, HttpError, STAFF_PIN, loadOffers, goSig,
} from './_lib/server.js';
import { authPromoter, me, report, leave } from './_lib/promoter.js';
import { sendProductLink, whatsappReady } from './_lib/whatsapp.js';
import { resolveAppearance } from '../src/lib/appearance.js';

const TABLET_COMMANDS = new Set(['showProduct', 'closeProduct', 'boothStatus', 'playVideo', 'stopVideo']);
const TV_CONTROLS = new Set(['next', 'prev', 'pause', 'play']);

export default handler(async (req, body) => {
  must(req.method === 'POST', 405, 'POST only');
  const { action } = body;

  if (action === 'register') return register(body);

  const device = await loadDevice(body.id, body.secret);
  switch (action) {
    case 'bundle': return bundle(req, device);
    case 'heartbeat': return heartbeat(req, device, body);
    case 'command': return command(device, body);
    case 'portrait': return portrait(device, body);
    case 'staff': return staff(device, body);
    case 'track': return track(device, body);
    case 'phoneLink': return phoneLink(req, device, body);
    case 'team': return team(device);
    case 'attend': return attend(device, body);
    case 'lead': return lead(req, device, body);
    case 'debugBlob': return debugBlob(device, body);
    case 'me': return me(device, body);
    case 'report': return report(device, body);
    case 'leave': return leave(device, body);
    default: throw new HttpError(400, 'Unknown action');
  }
});

async function register({ secret }) {
  must(typeof secret === 'string' && secret.length >= 32, 400, 'Device secret too short');
  const sb = db();
  // Housekeeping: forget devices that were never paired within a week.
  await sb.from('devices').delete().eq('claimed', false).lt('created_at', new Date(Date.now() - 7 * 864e5).toISOString());
  for (let i = 0; i < 5; i++) {
    const code = pairCode();
    const { data, error } = await sb.from('devices').insert({ secret_hash: sha256(secret), pair_code: code }).select('id, pair_code').single();
    if (!error) return { id: data.id, pairCode: data.pair_code };
    if (!String(error.message).includes('duplicate')) throw new HttpError(500, error.message);
  }
  throw new HttpError(500, 'Could not create a pairing code, try again');
}

async function bundle(req, d) {
  const sb = db();
  const [rev, store, settings] = await Promise.all([
    contentRev(),
    d.store_id ? sb.from('stores').select('id, name, city, appearance').eq('id', d.store_id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from('app_settings').select('appearance').eq('id', 1).maybeSingle(),
  ]);
  const appearance = resolveAppearance(settings.data?.appearance, store.data?.appearance, store.data?.name, d.config?.look);

  const base = {
    shopUrl: (process.env.SHOPIFY_STORE_URL || 'https://edtworld.com').replace(/\/+$/, ''),
    rev: `${d.config_rev}|${rev}`,
    channel: channelFor(d),
    device: {
      id: d.id, claimed: d.claimed, pairCode: d.pair_code, name: d.name, role: d.role,
      store: store.data ? { id: store.data.id, name: store.data.name, city: store.data.city } : null,
    },
    config: d.config || {},
    appearance,
  };
  if (!d.claimed || !d.role) return base;

  const { products, library, loops } = await loadCatalog({ storeId: d.store_id });
  const offers = await loadOffers(d.store_id);
  const content = { products, library, loops, offers };

  if (d.role === 'tv') {
    const portraits = check(await sb.from('portraits').select('id, url, created_at').eq('tv_id', d.id)
      .order('created_at', { ascending: false }).limit(30), 'Portraits');
    return {
      ...base, ...content,
      portraits: portraits.reverse().map((p) => ({ id: p.id, url: p.url, ts: Date.parse(p.created_at) })),
      boothUrl: `${APP_ORIGIN(req)}/booth?tv=${d.id}&k=${d.booth_key}`,
    };
  }

  // tablet
  const ids = Array.isArray(d.config?.productIds) ? d.config.productIds : [];
  const shown = ids.length ? ids.map((id) => products.find((p) => p.id === id)).filter(Boolean) : products;
  let linkedTv = null;
  if (d.linked_tv_id) {
    const { data } = await sb.from('devices').select('id, name, config').eq('id', d.linked_tv_id).maybeSingle();
    linkedTv = data ? { id: data.id, name: data.name, loopId: data.config?.loopId || null, feature: data.config?.feature || null } : null;
  }
  return { ...base, ...content, products: shown, allProducts: products, linkedTv, whatsapp: whatsappReady() };
}

async function heartbeat(req, d, { status, appVersion }) {
  const sb = db();
  await sb.from('devices').update({
    last_seen: new Date().toISOString(),
    status: status && typeof status === 'object' ? status : {},
    app_version: appVersion ? String(appVersion).slice(0, 40) : d.app_version,
    user_agent: String(req.headers['user-agent'] || '').slice(0, 300),
  }).eq('id', d.id);
  return { rev: `${d.config_rev}|${await contentRev()}`, claimed: d.claimed };
}

async function linkedTvOf(d, { optional = false } = {}) {
  must(d.role === 'tablet', 403, 'Only tablets send commands');
  if (!d.linked_tv_id) { if (optional) return null; must(false, 409, 'This tablet is not linked to a TV yet (link it in the dashboard)'); }
  const { data } = await db().from('devices').select('*').eq('id', d.linked_tv_id).maybeSingle();
  if (!data && optional) return null;
  must(data, 409, 'The linked TV no longer exists');
  return data;
}

async function command(d, { cmd }) {
  must(cmd && TABLET_COMMANDS.has(cmd.type), 400, 'Unknown command');
  const tv = await linkedTvOf(d);
  const payload = { type: cmd.type, from: d.id };
  if (cmd.productId) payload.productId = String(cmd.productId);
  if (cmd.videoId) payload.videoId = String(cmd.videoId);
  if (cmd.state) payload.state = String(cmd.state);
  await broadcast([toDevice(tv, 'cmd', payload)]);
  return { ok: true };
}

async function portrait(d, { imageBase64, mime }) {
  const tv = await linkedTvOf(d);
  return storePortrait({ tv, imageBase64, mime, source: 'tablet' });
}

// Staff panel on the tablet. The PIN is checked here, not only on screen.
async function staff(d, { pin, op, loopId, target, productId, hours, control }) {
  must(String(pin || '') === STAFF_PIN, 403, 'Wrong PIN');
  if (op === 'verify') return { ok: true };
  must(d.role === 'tablet', 403, 'Only tablets have a staff panel');
  const sb = db();
  const tv = await linkedTvOf(d, { optional: true });
  const targets = [];
  if (target !== 'tv') targets.push(d);
  if (target !== 'tablet' && tv) targets.push(tv);

  const save = async (dev, patch) => {
    const config = { ...(dev.config || {}), ...patch };
    check(await sb.from('devices').update({ config }).eq('id', dev.id), 'Device');
  };

  if (op === 'setLoop') {
    for (const dev of targets) await save(dev, dev.role === 'tv' ? { loopId: loopId || null, feature: null } : { attractLoopId: loopId || null, feature: null });
  } else if (op === 'feature') {
    const until = productId ? Date.now() + Math.max(1, Math.min(24, Number(hours) || 4)) * 36e5 : null;
    for (const dev of targets) await save(dev, { feature: productId ? { productId: String(productId), until } : null });
  } else if (op === 'tv') {
    must(tv, 409, 'No TV linked to this tablet');
    must(TV_CONTROLS.has(control), 400, 'Unknown control');
    await broadcast([toDevice(tv, 'cmd', { type: control, from: d.id })]);
    return { ok: true };
  } else {
    throw new HttpError(400, 'Unknown staff action');
  }
  await broadcast(targets.map((dev) => toDevice(dev, 'refresh')));
  return { ok: true };
}

// ---------- promoter attendance (hidden screen on the store tablet) ----------
const PHOTO_KEEP_DAYS = Number(process.env.ATTENDANCE_PHOTO_DAYS || 60);
const dayStart = () => { const d = new Date(Date.now() + 330 * 60000); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() - 330 * 60000).toISOString(); }; // IST midnight

async function team(d) {
  must(d.role === 'tablet' && d.claimed, 403, 'Only store tablets');
  let q = db().from('promoters').select('id, name, store_id').eq('active', true).order('name');
  q = d.store_id ? q.or(`store_id.eq.${d.store_id},store_id.is.null`) : q.is('store_id', null);
  const people = check(await q, 'Team');
  const today = people.length ? check(await db().from('attendance').select('promoter_id, kind, created_at').in('promoter_id', people.map((p) => p.id)).gte('created_at', dayStart()).order('created_at'), 'Attendance') : [];
  const last = new Map(); for (const a of today) last.set(a.promoter_id, a);
  return { people: people.map((p) => ({ id: p.id, name: p.name, in: last.get(p.id)?.kind === 'in', at: last.get(p.id)?.created_at || null })) };
}

async function attend(d, { promoterId, pin, imageBase64, mime, lat, lng, accuracy }) {
  const p = await authPromoter(d, promoterId, pin);
  const sb = db();
  must(typeof imageBase64 === 'string' && imageBase64.length > 1000 && imageBase64.length < 2_500_000, 400, 'Take a photo to check in');

  const { data: lastRow } = await sb.from('attendance').select('kind').eq('promoter_id', p.id).gte('created_at', dayStart()).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const kind = lastRow?.kind === 'in' ? 'out' : 'in';
  const ext = /webp/.test(mime) ? 'webp' : 'jpg';
  const path = `${new Date().toISOString().slice(0, 10)}/${p.id}/${kind}-${Date.now()}-${randomKey(3)}.${ext}`;
  const up = await sb.storage.from('attendance').upload(path, Buffer.from(imageBase64, 'base64'), { contentType: ext === 'webp' ? 'image/webp' : 'image/jpeg' });
  if (up.error) throw new HttpError(500, `Photo: ${up.error.message}`);
  const row = check(await sb.from('attendance').insert({ promoter_id: p.id, store_id: d.store_id, device_id: d.id, kind, photo_path: path, ...geo(lat, lng, accuracy) }).select('created_at').single(), 'Attendance');

  let late = false;
  if (kind === 'in' && p.shift_start) {
    const ist = new Date(Date.parse(row.created_at) + 330 * 60000);
    const [h, m] = p.shift_start.split(':').map(Number);
    late = ist.getUTCHours() * 60 + ist.getUTCMinutes() > h * 60 + m + 10;
  }
  pruneAttendancePhotos();
  return { ok: true, name: p.name, kind, at: row.created_at, late };
}

// Where the tablet was when the selfie was taken (if the tablet shared it).
function geo(lat, lng, accuracy) {
  const a = Number(lat); const b = Number(lng);
  if (lat == null || lng == null || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return {};
  const acc = Number(accuracy);
  return { lat: a, lng: b, accuracy_m: Number.isFinite(acc) ? Math.min(100000, Math.round(acc)) : null };
}

async function pruneAttendancePhotos() {
  try {
    const cutoff = new Date(Date.now() - PHOTO_KEEP_DAYS * 864e5).toISOString();
    const { data } = await db().from('attendance').select('id, photo_path').lt('created_at', cutoff).not('photo_path', 'is', null).limit(100);
    if (!data?.length) return;
    await db().storage.from('attendance').remove(data.map((a) => a.photo_path));
    await db().from('attendance').update({ photo_path: null }).in('id', data.map((a) => a.id));
  } catch (e) { console.warn('pruneAttendancePhotos', e.message); }
}

// ---------- insights: anonymous taps (no names, no photos) ----------
const TRACK_KINDS = new Set(['session', 'screen', 'product', 'video_play', 'video_done', 'hair_done', 'portrait_done', 'send_phone', 'web', 'report', 'compare', 'reviews']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function track(d, { events }) {
  must(Array.isArray(events), 400, 'events[] required');
  const now = Date.now();
  const rows = events.slice(0, 200).filter((e) => e && TRACK_KINDS.has(e.kind)).map((e) => {
    const at = Date.parse(e.at);
    return {
      device_id: d.id, store_id: d.store_id, kind: e.kind,
      product_id: UUID.test(e.productId || '') ? e.productId : null,
      media_id: UUID.test(e.mediaId || '') ? e.mediaId : null,
      value: Number.isFinite(Number(e.value)) ? Math.max(-1e6, Math.min(1e6, Number(e.value))) : null,
      // events may be sent late (offline); keep their time if within 3 days
      created_at: new Date(Number.isFinite(at) && at < now + 60000 && at > now - 3 * 864e5 ? at : now).toISOString(),
    };
  });
  if (rows.length) check(await db().from('events').insert(rows), 'Events');
  return { ok: true, saved: rows.length };
}

// ---------- send to my phone ----------
async function phoneLink(req, d, { productId }) {
  must(UUID.test(productId || ''), 400, 'Product required');
  must(d.store_id, 400, 'This tablet has no store');
  const s = d.store_id; const p = productId; const dv = d.id.slice(0, 8);
  return { url: `${APP_ORIGIN(req)}/go?s=${s}&p=${p}&d=${dv}&k=${goSig(s, p, dv)}` };
}

// "Send to my phone" on the tablet: the visitor types a name and mobile number, the
// lead is saved, and the product link goes to their WhatsApp. If WhatsApp isn't set
// up or the send fails, the tablet gets the link back and shows it as a QR.
async function lead(req, d, { productId, name, phone, offersOk }) {
  must(UUID.test(productId || ''), 400, 'Product required');
  must(d.store_id, 400, 'This tablet has no store');
  const mobile = String(phone || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  must(/^[6-9]\d{9}$/.test(mobile), 400, 'Enter a 10-digit mobile number');
  const who = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  must(who.length >= 2, 400, 'Enter your name');
  const sb = db();
  // A tablet can't be used to flood numbers with messages.
  const { count } = await sb.from('leads').select('id', { count: 'exact', head: true }).eq('device_id', d.id).gte('created_at', new Date(Date.now() - 36e5).toISOString());
  must((count || 0) < 60, 429, 'Too many in the last hour — try again later');
  const { data: prod } = await sb.from('products').select('id, title, sh_title').eq('id', productId).maybeSingle();
  must(prod, 404, 'Product not found');
  const s = d.store_id; const dv = d.id.slice(0, 8);
  const url = `${APP_ORIGIN(req)}/go?s=${s}&p=${prod.id}&d=${dv}&k=${goSig(s, prod.id, dv)}`;
  // The same number asking for the same product again within a few minutes isn't a new lead or a new message.
  const { data: again } = await sb.from('leads').select('id, wa_status').eq('device_id', d.id).eq('phone', mobile).eq('product_id', prod.id).gte('created_at', new Date(Date.now() - 3 * 6e4).toISOString()).limit(1);
  if (again?.length) return { url, whatsapp: again[0].wa_status === 'sent' ? 'sent' : 'failed' };
  const ins = await sb.from('leads').insert({ store_id: s, device_id: d.id, product_id: prod.id, source: 'tablet', name: who, phone: mobile, consent: Boolean(offersOk), link: url, wa_status: 'pending' }).select('id').single();
  if (ins.error) throw new HttpError(500, ins.error.message);
  const title = prod.title || prod.sh_title || 'product';
  const r = await sendProductLink({ phone: mobile, name: who, productTitle: title, url });
  await sb.from('leads').update({ wa_status: r.status, wa_message_id: r.id || null, wa_error: r.error || null }).eq('id', ins.data.id);
  if (process.env.LEADS_WEBHOOK_URL) {
    fetch(process.env.LEADS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'tablet', product: title, name: who, phone: mobile, consent: Boolean(offersOk), link: url }) }).catch(() => {});
  }
  return { url, whatsapp: r.status };
}

// Temporary helper for setting up new USB cameras: a tablet uploads one raw
// frame so its format can be worked out. Small, claimed tablets only.
async function debugBlob(d, { b64, name }) {
  must(d.claimed && d.role === 'tablet', 403, 'Tablets only');
  must(typeof b64 === 'string' && b64.length < 900000, 400, 'Too big');
  const path = `debug/${d.id.slice(0, 8)}-${String(name || 'frame').replace(/[^a-z0-9-]/gi, '').slice(0, 30)}-${Date.now()}.bin`;
  const up = await db().storage.from('media').upload(path, Buffer.from(b64, 'base64'), { contentType: 'application/octet-stream' });
  if (up.error) throw new HttpError(500, up.error.message);
  return { path };
}
