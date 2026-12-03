// Phone booth: a guest scans the QR on a TV, takes a photo on their phone,
// and the portrait appears on that TV (and stays on their phone).
// GET  ?tv=<id>&k=<booth key>             → { tvName, storeName }
// POST { tv, k, action: 'status', state } → shows "Smile / Painting" on the TV
// POST { tv, k, action: 'portrait', imageBase64, mime }
import { db, handler, must, broadcast, toDevice, storePortrait, HttpError } from './_lib/server.js';
import crypto from 'node:crypto';
import { resolveAppearance } from '../src/lib/appearance.js';

const MIN_GAP_MS = 10000; // per TV, between phone portraits

async function tvFor(id, key) {
  must(typeof id === 'string' && typeof key === 'string', 400, 'Missing TV');
  const { data } = await db().from('devices').select('*').eq('id', id).maybeSingle();
  const ok = data && data.role === 'tv' && data.booth_key.length === key.length &&
    crypto.timingSafeEqual(Buffer.from(data.booth_key), Buffer.from(key));
  must(ok, 404, 'This booth link is no longer valid. Scan the code on the screen again.');
  return data;
}

export default handler(async (req, body) => {
  if (req.method === 'GET') {
    const tv = await tvFor(req.query.tv, req.query.k);
    const store = tv.store_id ? (await db().from('stores').select('name, appearance').eq('id', tv.store_id).maybeSingle()).data : null;
    const settings = (await db().from('app_settings').select('appearance').eq('id', 1).maybeSingle()).data;
    const look = resolveAppearance(settings?.appearance, store?.appearance, store?.name);
    return { tvName: tv.name, storeName: store?.name || null, online: tv.last_seen && Date.now() - Date.parse(tv.last_seen) < 3 * 60000, look: { wallpaper: look.wallpapers.booth, headline: look.texts.boothHeadline } };
  }
  must(req.method === 'POST', 405, 'GET or POST');
  const tv = await tvFor(body.tv, body.k);

  if (body.action === 'status') {
    const state = ['countdown', 'painting', 'idle'].includes(body.state) ? body.state : 'idle';
    await broadcast([toDevice(tv, 'cmd', { type: 'boothStatus', state })]);
    return { ok: true };
  }
  if (body.action === 'portrait') {
    const { data: last } = await db().from('portraits').select('created_at').eq('tv_id', tv.id).eq('source', 'phone')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - Date.parse(last.created_at) < MIN_GAP_MS) throw new HttpError(429, 'The screen is busy — try again in a few seconds');
    return storePortrait({ tv, imageBase64: body.imageBase64, mime: body.mime, source: 'phone' });
  }
  throw new HttpError(400, 'Unknown action');
});
