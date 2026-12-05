// Video library sources for the dashboard (staff only).
// POST { action, ... } with header Authorization: Bearer <staff login token>
//   instagram        { kind: 'own'|'tagged', after? }  → reels from your Instagram (needs a Meta token)
//   importInstagram  { item, productIds? }             → copies one reel into the library
//   website          {}                                 → videos on edtworld.com product pages (+ Shopify Files with an admin token)
//   importWebsite    { items: [...] }                   → adds them to the library (they stay on Shopify's CDN)
//   addLink          { url, name, productIds? }         → any direct .mp4 link
import { db, handler, must, check, staffEmail, HttpError, publicUrl } from './_lib/server.js';

const SHOP = (process.env.SHOPIFY_STORE_URL || 'https://edtworld.com').replace(/\/+$/, '');
const IG_TOKEN = process.env.INSTAGRAM_ACCESS_TOKEN || '';
const GRAPH = 'https://graph.facebook.com/v21.0';
// Works with all three Meta setups:
//  • Unified Login (new apps) — token from "API setup with Unified login"; the
//    Instagram account id is found with /me/assigned_instagram_accounts.
//  • Facebook Login — set INSTAGRAM_USER_ID.
//  • Instagram Login (older apps) — graph.instagram.com/me.
let igBase = null;
async function instagramBase() {
  if (igBase) return igBase;
  if (process.env.INSTAGRAM_USER_ID) return (igBase = `${GRAPH}/${process.env.INSTAGRAM_USER_ID}`);
  try {
    const r = await fetch(`${GRAPH}/me/assigned_instagram_accounts?access_token=${encodeURIComponent(IG_TOKEN)}`);
    const j = await r.json();
    const id = j?.data?.[0]?.id || j?.data?.[0]?.instagram_account_id;
    if (r.ok && id) return (igBase = `${GRAPH}/${id}`);
  } catch { /* fall through */ }
  // System-user token: the Instagram account linked to one of the Facebook Pages it can see.
  try {
    const r = await fetch(`${GRAPH}/me/accounts?fields=name,instagram_business_account&limit=50&access_token=${encodeURIComponent(IG_TOKEN)}`);
    const j = await r.json();
    const id = (j?.data || []).map((pg) => pg.instagram_business_account?.id).find(Boolean);
    if (r.ok && id) return (igBase = `${GRAPH}/${id}`);
  } catch { /* fall through */ }
  return (igBase = 'https://graph.instagram.com/v21.0/me');
}
const IG_FIELDS = 'id,media_type,media_product_type,media_url,thumbnail_url,permalink,caption,timestamp,username';

export default handler(async (req, body) => {
  must(req.method === 'POST', 405, 'POST only');
  await staffEmail(req);
  productCache = null;
  switch (body.action) {
    case 'instagram': return instagramList(body);
    case 'importInstagram': return importInstagram(body);
    case 'website': return websiteList();
    case 'importWebsite': return importWebsite(body);
    case 'addLink': return addLink(body);
    default: throw new HttpError(400, 'Unknown action');
  }
});

// ---------- helpers ----------
async function knownIds(ids) {
  if (!ids.length) return new Set();
  const rows = check(await db().from('media').select('external_id').in('external_id', ids), 'Library');
  return new Set(rows.map((r) => r.external_id));
}

let productCache = null;
async function products() {
  productCache ||= check(await db().from('products').select('id, handle, title, sh_title'), 'Products');
  return productCache;
}

// "LUMA in our kitchen" → the LUMA product(s). Matches the product's first word.
async function guessProducts(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  const out = [];
  for (const p of await products()) {
    const name = (p.title || p.sh_title || '').trim();
    const key = name.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key && key.length >= 3 && new RegExp(`[^a-z0-9]${key}[^a-z0-9]`).test(t)) out.push(p.id);
  }
  return out.slice(0, 6);
}

const SAFE_IG_HOST = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
async function copyToStorage(url, path, contentType) {
  const host = new URL(url).hostname;
  must(SAFE_IG_HOST.test(host), 400, 'That file is not from Instagram');
  const r = await fetch(url);
  must(r.ok, 502, `Instagram file returned ${r.status} — refresh the list and try again`);
  const buf = Buffer.from(await r.arrayBuffer());
  must(buf.length < 200 * 1024 * 1024, 413, 'Reel is larger than 200 MB');
  const up = await db().storage.from('media').upload(path, buf, { contentType, upsert: true });
  if (up.error) throw new HttpError(500, `Upload: ${up.error.message}`);
  return { url: publicUrl('media', path), size: buf.length };
}

// ---------- Instagram ----------
// All reels, not just the first page: walks Instagram's pages (100 posts each)
// until the end, up to 1,500 posts.
async function instagramList({ kind = 'own' }) {
  if (!IG_TOKEN) return { connected: false, items: [] };
  const edge = kind === 'tagged' ? 'tags' : 'media';
  const base = await instagramBase();
  const posts = [];
  let after = null;
  for (let page = 0; page < 15; page++) {
    const u = new URL(`${base}/${edge}`);
    u.searchParams.set('fields', IG_FIELDS);
    u.searchParams.set('limit', '100');
    u.searchParams.set('access_token', IG_TOKEN);
    if (after) u.searchParams.set('after', after);
    const r = await fetch(u);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (kind === 'tagged') throw new HttpError(400, 'Instagram doesn’t share reels that tag @edt.world with this kind of connection. Use “Our posts”, or upload those reels.');
      if (posts.length) break; // keep what we already have
      throw new HttpError(502, `Instagram: ${data?.error?.message || r.status}`);
    }
    posts.push(...(data.data || []));
    after = data.paging?.cursors?.after;
    if (!data.paging?.next || !after) break;
  }
  const videos = posts.filter((m) => m.media_type === 'VIDEO' && m.media_url);
  const known = await knownIds(videos.map((m) => `ig-${m.id}`));
  const items = [];
  for (const m of videos) {
    items.push({
      id: m.id, url: m.media_url, thumb: m.thumbnail_url || null, permalink: m.permalink,
      caption: (m.caption || '').slice(0, 300), username: m.username || null, at: m.timestamp,
      imported: known.has(`ig-${m.id}`), productIds: await guessProducts(m.caption),
    });
  }
  return { connected: true, items, posts: posts.length };
}

async function importInstagram({ item, productIds }) {
  must(item?.id && item?.url, 400, 'Missing reel');
  const id = String(item.id).replace(/\D/g, '');
  must(id, 400, 'Bad reel id');
  const externalId = `ig-${id}`;
  const exists = await knownIds([externalId]);
  if (exists.size) return { ok: true, skipped: true };
  const video = await copyToStorage(item.url, `library/instagram/${id}.mp4`, 'video/mp4');
  let thumb = null;
  if (item.thumb) { try { thumb = (await copyToStorage(item.thumb, `library/instagram/${id}.jpg`, 'image/jpeg')).url; } catch { /* optional */ } }
  const tags = Array.isArray(productIds) && productIds.length ? productIds : await guessProducts(item.caption);
  const row = check(await db().from('media').insert({
    name: (item.caption || `Reel by @${item.username || 'instagram'}`).split('\n')[0].slice(0, 80),
    kind: 'video', source: 'instagram', external_id: externalId, url: video.url, storage_path: `library/instagram/${id}.mp4`,
    thumb_url: thumb, size: video.size, credit: item.username ? `@${item.username}` : null,
    caption: String(item.caption || '').slice(0, 1000), permalink: item.permalink || null,
    width: 720, height: 1280, product_ids: tags,
  }).select('id').single(), 'Library');
  return { ok: true, id: row.id };
}

// ---------- website (Shopify) ----------
const pickMp4 = (sources = [], maxH = 1080) => sources
  .filter((s) => s.format === 'mp4' && s.url)
  .sort((a, b) => (b.height || 0) - (a.height || 0))
  .find((s) => (s.height || 0) <= maxH) || sources.find((s) => s.format === 'mp4');

async function websiteList() {
  const prods = check(await db().from('products').select('id, handle, title, sh_title').not('handle', 'is', null), 'Products');
  const found = new Map();
  const queue = [...prods];
  const worker = async () => {
    while (queue.length) {
      const p = queue.shift();
      try {
        const r = await fetch(`${SHOP}/products/${encodeURIComponent(p.handle)}.js`, { headers: { Accept: 'application/json' } });
        if (!r.ok) continue;
        const j = await r.json();
        for (const m of j.media || []) {
          if (m.media_type !== 'video') continue;
          const src = pickMp4(m.sources);
          if (!src) continue;
          const key = `shopify-${m.id}`;
          const cur = found.get(key) || {
            externalId: key, url: src.url, thumb: m.preview_image?.src || null, w: src.width || null, h: src.height || null,
            duration: m.duration ? Math.round(m.duration / 100) / 10 : null, name: m.alt || `${p.title || p.sh_title} video`,
            productIds: [], products: [],
          };
          if (!cur.productIds.includes(p.id)) { cur.productIds.push(p.id); cur.products.push(p.title || p.sh_title); }
          found.set(key, cur);
        }
      } catch { /* skip this product */ }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));

  // Shopify Files (the UGC uploaded to the store), when an Admin API token is set.
  let filesNote = null;
  if (process.env.SHOPIFY_ADMIN_TOKEN && process.env.SHOPIFY_ADMIN_DOMAIN) {
    try { for (const f of await shopifyFiles()) if (!found.has(f.externalId)) found.set(f.externalId, f); }
    catch (e) { filesNote = e.message; }
  }

  const items = [...found.values()];
  const known = await knownIds(items.map((i) => i.externalId));
  // Group products: a video on a bundle page is usually about its main product only.
  for (const i of items) {
    const tags = new Set();
    for (const t of await guessProducts(`${i.name} ${i.products.join(' ')}`)) tags.add(t);
    i.suggested = tags.size ? [...tags] : i.productIds;
    i.imported = known.has(i.externalId);
  }
  return { items: items.sort((a, b) => Number(a.imported) - Number(b.imported)), filesNote, shop: SHOP };
}

async function shopifyFiles() {
  const domain = process.env.SHOPIFY_ADMIN_DOMAIN.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const query = `{ files(first: 100, query: "media_type:VIDEO", sortKey: CREATED_AT, reverse: true) { nodes { ... on Video { id alt duration preview { image { url } } sources { url format height width } } } } }`;
  const r = await fetch(`https://${domain}/admin/api/2025-01/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': process.env.SHOPIFY_ADMIN_TOKEN },
    body: JSON.stringify({ query }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) throw new Error(`Shopify Files: ${j.errors?.[0]?.message || r.status}`);
  return (j.data?.files?.nodes || []).filter((n) => n?.id).map((n) => {
    const src = pickMp4(n.sources);
    return src ? {
      externalId: `shopify-file-${n.id.split('/').pop()}`, url: src.url, thumb: n.preview?.image?.url || null,
      w: src.width || null, h: src.height || null, duration: n.duration ? Math.round(n.duration / 100) / 10 : null,
      name: n.alt || 'Store video', productIds: [], products: [], file: true,
    } : null;
  }).filter(Boolean);
}

async function importWebsite({ items }) {
  must(Array.isArray(items) && items.length, 400, 'Nothing selected');
  const valid = items.filter((i) => i?.externalId && /^https:\/\/(cdn\.shopify\.com|[^/]+\/cdn\/shop)\//.test(String(i.url)));
  must(valid.length, 400, 'Those videos are not from the website');
  const known = await knownIds(valid.map((i) => String(i.externalId)));
  const rows = valid.filter((i) => !known.has(String(i.externalId))).map((i) => ({
    name: String(i.name || 'Website video').slice(0, 80), kind: 'video', source: 'website', external_id: String(i.externalId),
    url: String(i.url), thumb_url: i.thumb || null, width: i.w || null, height: i.h || null, duration: i.duration || null,
    product_ids: Array.isArray(i.productIds) ? i.productIds.slice(0, 6) : [],
  }));
  if (rows.length) check(await db().from('media').insert(rows), 'Library');
  return { added: rows.length, skipped: valid.length - rows.length };
}

async function addLink({ url, name, productIds }) {
  let u;
  try { u = new URL(String(url)); } catch { throw new HttpError(400, 'That is not a link'); }
  must(u.protocol === 'https:', 400, 'Use an https:// link');
  must(/\.(mp4|webm|mov)(\?|$)/i.test(u.pathname + u.search) || /cdn\.shopify\.com/.test(u.hostname), 400, 'Paste a direct video file link (ending in .mp4)');
  const tags = Array.isArray(productIds) && productIds.length ? productIds : await guessProducts(`${name} ${u.pathname}`);
  const row = check(await db().from('media').insert({
    name: String(name || u.pathname.split('/').pop() || 'Video').slice(0, 80), kind: 'video', source: 'link',
    url: u.toString(), product_ids: tags,
  }).select('id').single(), 'Library');
  return { id: row.id };
}

