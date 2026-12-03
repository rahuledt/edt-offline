// EDT Offline — everything a TV or tablet asks the server.
// POST { action, id, secret, ... }
//   register  → { id, pairCode }             (new device, shows code on screen)
//   bundle    → device, config, products, videos, loops…   (everything needed to run)
//   heartbeat → { rev }                       (online status; rev changes → re-fetch bundle)
//   command   → tablet → its linked TV        (showProduct / playVideo / boothStatus …)
//   portrait  → tablet booth → linked TV      (uploads the anime portrait)
//   staff     → tablet staff panel (PIN)      (switch loop, feature a product, control the TV)
import {
  db, handler, must, check, sha256, pairCode, loadDevice, loadCatalog, contentRev,
  channelFor, broadcast, toDevice, storePortrait, APP_ORIGIN, HttpError, STAFF_PIN,
} from './_lib/server.js';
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
  const appearance = resolveAppearance(settings.data?.appearance, store.data?.appearance, store.data?.name);

  const base = {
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

  const { products, library, loops } = await loadCatalog();
  const content = { products, library, loops };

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
  return { ...base, ...content, products: shown, allProducts: products, linkedTv };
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
