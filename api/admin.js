// Dashboard actions that need the server (everything else the dashboard
// does directly in Supabase, protected by the staff-only rules).
// POST { action, ... } with header Authorization: Bearer <staff login token>
//   claim          { pairCode, name, role, storeId }
//   notify         { deviceIds?: [], all?: true }     → devices re-fetch settings now
//   command        { deviceId, cmd: { type, ... } }   → identify / reload / showProduct / …
//   rotateBoothKey { deviceId }                       → old phone-booth QR stops working
//   deleteDevice   { deviceId }                       → device forgets itself and shows a new code
//   shopifySync    {}                                  → pull products from the Shopify store (+ ratings)
//   syncReviews    {}                                  → ratings and featured reviews only
import crypto from 'node:crypto';
import { releaseState, setTester, settleRelease, releaseToAll, goBack } from './_lib/release.js';
import { pushKeys, sendTo } from './_lib/push.js';
import { daySummary } from './_lib/summary.js';
import { istDay } from './_lib/promoter.js';
import { mobileOf } from './_lib/promoter.js';
import { db, handler, must, check, normalizeCode, broadcast, toDevice, randomKey, HttpError, staffEmail, pinHash, parseReviews } from './_lib/server.js';
import { TV_DEFAULTS, TABLET_DEFAULTS } from '../src/lib/displayDefaults.js';

const SHOP = (process.env.SHOPIFY_STORE_URL || 'https://edtworld.com').replace(/\/+$/, '');
const ADMIN_COMMANDS = new Set(['identify', 'reload', 'showProduct', 'closeProduct', 'playVideo', 'stopVideo', 'next', 'prev', 'pause', 'play', 'updateApp', 'scanLights', 'flashLight', 'lightLook', 'appSettings', 'releaseDevice', 'kioskOn', 'kioskOff', 'sleepTest']);

const COMMAND_WORDS = {
  identify: 'Identify', reload: 'Reload', showProduct: 'Show product', closeProduct: 'Close product', playVideo: 'Play video', stopVideo: 'Stop video',
  next: 'Next', prev: 'Previous', pause: 'Pause', play: 'Play', updateApp: 'Update app', scanLights: 'Find lights', flashLight: 'Flash light',
  lightLook: 'Light colour', appSettings: 'Open app settings', releaseDevice: 'Release device', kioskOn: 'Kiosk lock on', kioskOff: 'Kiosk lock off',
};
const ACTION_WORDS = { claim: 'Added screen', rotateBoothKey: 'New phone-booth QR', deleteDevice: 'Removed screen', shopifySync: 'Synced from Shopify', syncReviews: 'Synced reviews', savePromoter: 'Saved promoter', offlineCode: 'Made an offline unlock code', release: 'Released the update to all screens', goBack: 'Went back to the earlier version', setTester: 'Changed the test screen' };

// Who did what: server actions are logged here; direct dashboard edits are
// logged by the database itself (change_log triggers).
async function logAction(staff, body, result) {
  const sb = db();
  let action; let table = 'devices'; let rowId = body.deviceId || null; let label = null; let changes = null;
  if (body.action === 'command') {
    const t = body.cmd?.type;
    if (['next', 'prev', 'pause', 'play', 'flashLight', 'lightLook', 'identify', 'scanLights'].includes(t)) return; // everyday remote taps
    action = COMMAND_WORDS[t] || t;
  } else if (ACTION_WORDS[body.action]) {
    action = ACTION_WORDS[body.action];
    if (body.action === 'claim') { rowId = result?.device?.id || null; label = result?.device?.name || null; }
    if (body.action === 'shopifySync' || body.action === 'syncReviews') { table = 'products'; rowId = null; changes = result || null; }
    if (body.action === 'release' || body.action === 'goBack') { rowId = null; label = result?.release?.note || result?.release?.build || null; }
    if (body.action === 'savePromoter') { table = 'promoters'; rowId = result?.id || body.id || null; label = body.name || null; }
  } else return;
  if (body._label) label = body._label;
  if (rowId && !label && table === 'devices') {
    const { data } = await sb.from('devices').select('name').eq('id', rowId).maybeSingle();
    label = data?.name || null;
  }
  await sb.from('change_log').insert({ actor: staff, table_name: table, row_id: rowId, row_label: label, action, changes });
}

export default handler(async (req, body) => {
  must(req.method === 'POST', 405, 'POST only');
  const staff = await staffEmail(req);
  let label = null;
  if (body.action === 'deleteDevice' && body.deviceId) {
    const { data } = await db().from('devices').select('name').eq('id', body.deviceId).maybeSingle();
    label = data?.name || null;
  }
  const result = await run(req, body, staff);
  try { await logAction(staff, label ? { ...body, _label: label } : body, result); } catch { /* the log never blocks the action */ }
  return result;
});

async function run(req, body, staff) {
  const sb = db();

  switch (body.action) {
    case 'claim': {
      const code = normalizeCode(body.pairCode);
      must(code.length >= 6, 400, 'Enter the code shown on the device');
      const role = body.role === 'tablet' ? 'tablet' : 'tv';
      const { data: dev } = await sb.from('devices').select('*').eq('pair_code', code).eq('claimed', false).maybeSingle();
      must(dev, 404, 'No device is showing that code. Check the screen and try again.');
      const updated = check(await sb.from('devices').update({
        claimed: true, pair_code: null, role,
        name: String(body.name || '').trim() || (role === 'tv' ? 'New TV' : 'New tablet'),
        store_id: body.storeId || null,
        config: role === 'tv' ? TV_DEFAULTS : TABLET_DEFAULTS,
      }).eq('id', dev.id).select('*').single(), 'Claim');
      await broadcast([toDevice(updated, 'refresh')]);
      return { device: { id: updated.id, name: updated.name, role } };
    }

    case 'notify': {
      let q = sb.from('devices').select('id, channel_key').eq('claimed', true);
      if (!body.all) {
        must(Array.isArray(body.deviceIds) && body.deviceIds.length, 400, 'No devices');
        q = q.in('id', body.deviceIds);
      }
      const devices = check(await q, 'Devices');
      await broadcast(devices.map((d) => toDevice(d, 'refresh')));
      return { notified: devices.length };
    }

    case 'command': {
      must(body.cmd && ADMIN_COMMANDS.has(body.cmd.type), 400, 'Unknown command');
      const { data: dev } = await sb.from('devices').select('id, channel_key').eq('id', body.deviceId).maybeSingle();
      must(dev, 404, 'Device not found');
      await broadcast([toDevice(dev, 'cmd', { ...body.cmd, from: 'dashboard' })]);
      return { ok: true };
    }

    case 'rotateBoothKey': {
      const dev = check(await sb.from('devices').update({ booth_key: randomKey(8) }).eq('id', body.deviceId).select('id, channel_key').single(), 'Device');
      await broadcast([toDevice(dev, 'refresh')]);
      return { ok: true };
    }

    case 'deleteDevice': {
      const { data: dev } = await sb.from('devices').select('id, channel_key').eq('id', body.deviceId).maybeSingle();
      must(dev, 404, 'Device not found');
      await broadcast([toDevice(dev, 'reset')]);
      check(await sb.from('devices').delete().eq('id', dev.id), 'Delete');
      await settleRelease(); // the last test screen may be gone now
      return { ok: true };
    }

    // ---------- updates: test screens first ----------
    case 'releaseState': return releaseState();
    case 'setTester': must(body.deviceId, 400, 'Which screen?'); return setTester(body.deviceId, body.on, staff);
    case 'release': return releaseToAll(body.build, staff);
    case 'goBack': return goBack(staff);

    // ---------- unlock a tablet that has no internet ----------
    // The tablet shows a number; this answers with its code. Both sides use the
    // tablet's own key, so the code works on that tablet, for that number, once.
    case 'offlineCode': {
      const number = String(body.number || '').replace(/\D/g, '');
      must(/^\d{6}$/.test(number), 400, 'Type the 6-digit number from the tablet');
      const { data: dev } = await sb.from('devices').select('secret_hash').eq('id', body.deviceId).maybeSingle();
      must(dev, 404, 'Device not found');
      const h = crypto.createHmac('sha256', dev.secret_hash).update(`unlock:${number}`).digest();
      return { code: String(h.readUInt32BE(0) % 1000000).padStart(6, '0') };
    }

    // ---------- notifications and the daily summary ----------
    case 'summary': {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(body.day || '') ? body.day : istDay(Date.now() - 864e5);
      return daySummary(day);
    }
    case 'pushState': {
      const k = await pushKeys();
      const { data } = body.endpoint ? await sb.from('push_subs').select('offline, summary').eq('endpoint', body.endpoint).eq('email', staff).maybeSingle() : { data: null };
      return { publicKey: k.publicKey, sub: data || null };
    }
    case 'pushSave': {
      const s = body.sub || {}; let host = '';
      try { const u = new URL(s.endpoint); host = u.protocol === 'https:' ? u.hostname : ''; } catch { /* not a link */ }
      // Only the browsers' own notification services.
      must(/(^|\.)(googleapis\.com|mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(host) && s.keys?.p256dh && s.keys?.auth, 400, 'This browser can’t get notifications');
      check(await sb.from('push_subs').upsert({ email: staff, endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) }, offline: body.offline !== false, summary: body.summary !== false }, { onConflict: 'endpoint' }), 'Notifications');
      return { ok: true };
    }
    case 'pushOff': check(await sb.from('push_subs').delete().eq('endpoint', String(body.endpoint || '')).eq('email', staff), 'Notifications'); return { ok: true };
    case 'pushTest': {
      const rows = check(await sb.from('push_subs').select('*').eq('endpoint', String(body.endpoint || '')).eq('email', staff), 'Notifications');
      const sent = await sendTo(rows, { title: 'EDT Offline', body: 'Notifications work on this device.', url: '/', tag: 'test' });
      must(sent, 502, 'The notification didn’t go through. Switch notifications off and on again.');
      return { ok: true };
    }

    case 'shopifySync': return shopifySync();
    case 'syncReviews': return syncReviews();

    case 'savePromoter': {
      const name = String(body.name || '').trim().slice(0, 60);
      must(name, 400, 'Enter a name');
      const pin = body.pin ? String(body.pin) : '';
      must(!pin || /^\d{4}$/.test(pin), 400, 'The PIN must be 4 digits');
      const fields = { name, phone: String(body.phone || '').replace(/[^\d+ ]/g, '').slice(0, 16) || null, store_id: body.storeId || null, shift_start: /^\d{2}:\d{2}$/.test(body.shiftStart || '') ? body.shiftStart : null, active: body.active !== false };
      // They sign in with this number, so two people can't share it.
      if (fields.phone) {
        const mobile = mobileOf(fields.phone);
        must(/^\d{10}$/.test(mobile), 400, 'Enter a 10-digit mobile number');
        const others = check(await sb.from('promoters').select('id, name, phone').eq('active', true).not('phone', 'is', null), 'Promoters');
        const same = others.find((o) => o.id !== body.id && mobileOf(o.phone) === mobile);
        must(!same || !fields.active, 409, `${same?.name} already uses this mobile number`);
      }
      const tv = Number(body.targetValue);
      fields.target_type = body.targetType === 'value' ? 'value' : 'units';
      fields.target_value = Number.isFinite(tv) && tv > 0 ? tv : null;
      if (body.id) {
        if (pin) fields.pin_hash = pinHash(body.id, pin);
        const { data: before } = await sb.from('promoters').select('store_id').eq('id', body.id).maybeSingle();
        check(await sb.from('promoters').update(fields).eq('id', body.id), 'Promoter');
        // Keep a history of store moves.
        if (before && (before.store_id || null) !== fields.store_id) {
          await sb.from('promoter_transfers').insert({ promoter_id: body.id, from_store_id: before.store_id, to_store_id: fields.store_id, note: String(body.transferNote || '').trim().slice(0, 300), moved_by: staff });
        }
        return { id: body.id };
      }
      must(pin, 400, 'Set a 4-digit PIN');
      const row = check(await sb.from('promoters').insert({ ...fields, pin_hash: 'pending' }).select('id').single(), 'Promoter');
      await sb.from('promoter_transfers').insert({ promoter_id: row.id, from_store_id: null, to_store_id: fields.store_id, note: 'Joined', moved_by: staff });
      check(await sb.from('promoters').update({ pin_hash: pinHash(row.id, pin) }).eq('id', row.id), 'Promoter');
      return { id: row.id };
    }

    default: throw new HttpError(400, 'Unknown action');
  }
}

const stripHtml = (h) => String(h || '')
  .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<li[^>]*>/gi, '• ')
  .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'")
  .replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&[a-z]+;/g, ' ')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

async function shopifySync() {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const r = await fetch(`${SHOP}/products.json?limit=250&page=${page}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new HttpError(502, `Shopify returned ${r.status} for ${SHOP}/products.json`);
    const { products = [] } = await r.json();
    all.push(...products);
    if (products.length < 250) break;
  }
  const now = new Date().toISOString();
  const rows = all.map((p) => {
    const v = (p.variants || [])[0] || {};
    const imgs = (p.images || []).map((i) => i.src).filter(Boolean);
    return {
      source: 'shopify', shopify_id: p.id, handle: p.handle,
      sh_title: p.title, sh_price: v.price ? Number(v.price) : null,
      sh_compare_at: v.compare_at_price ? Number(v.compare_at_price) : null,
      sh_image: imgs[0] || null, sh_images: imgs, sh_description: stripHtml(p.body_html).slice(0, 4000),
      sh_synced_at: now,
    };
  });
  const before = check(await db().from('products').select('shopify_id').not('shopify_id', 'is', null), 'Products');
  const known = new Set(before.map((r) => Number(r.shopify_id)));
  if (rows.length) check(await db().from('products').upsert(rows, { onConflict: 'shopify_id' }), 'Products');
  const added = rows.filter((r) => !known.has(Number(r.shopify_id))).length;
  const reviews = await syncReviews().catch((e) => ({ error: e.message }));
  return { total: rows.length, added, updated: rows.length - added, shop: SHOP, reviews };
}

// Ratings and featured reviews, read from each product page on the website.
async function syncReviews() {
  const rows = check(await db().from('products').select('id, handle').eq('active', true).eq('source', 'shopify').not('handle', 'is', null), 'Products');
  let withRating = 0;
  const queue = [...rows];
  const work = async () => {
    while (queue.length) {
      const p = queue.shift();
      try {
        const r = await fetch(`${SHOP}/products/${encodeURIComponent(p.handle)}`, { headers: { Accept: 'text/html', 'User-Agent': 'EDT-Offline/1.0 (+store.edtlife.com)' } });
        if (!r.ok) continue;
        const got = parseReviews(await r.text(), p.handle);
        if (got.rating == null && !got.reviews.length) continue;
        withRating++;
        // Featured review texts only replace what we have when the page carries them.
        await db().from('products').update({ sh_rating: got.rating, sh_review_count: got.count, ...(got.reviews.length ? { sh_reviews: got.reviews } : {}) }).eq('id', p.id);
      } catch { /* skip this product */ }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  return { checked: rows.length, withRating };
}
