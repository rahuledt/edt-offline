// "Send to my phone": a customer scans the QR on a store tablet's product page.
// GET  ?s=<store>&p=<product>&d=<device>&k=<sig>   → product + store offer (code hidden if a number is asked)
// POST { s, p, d, k, phone, name, consent }       → saves the lead, returns the code and the website link
import { db, handler, must, check, goSig, loadOffers, HttpError } from './_lib/server.js';

const SHOP = (process.env.SHOPIFY_STORE_URL || 'https://edtworld.com').replace(/\/+$/, '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function context(q) {
  const { s, p, d, k } = q;
  must(UUID.test(s || '') && UUID.test(p || '') && /^[0-9a-f]{8}$/.test(d || '') && k === goSig(s, p, d), 404, 'This link is not valid. Scan the code on the tablet again.');
  const sb = db();
  const [{ data: store }, { data: prod }] = await Promise.all([
    sb.from('stores').select('id, name, city').eq('id', s).maybeSingle(),
    sb.from('products').select('*').eq('id', p).maybeSingle(),
  ]);
  must(store && prod, 404, 'This product is no longer available here.');
  const now = Date.now();
  const live = (o) => (!o.startsAt || Date.parse(o.startsAt) <= now) && (!o.endsAt || Date.parse(o.endsAt) > now);
  const offers = (await loadOffers(s)).filter(live);
  const forProduct = (o) => !o.productIds.length || o.productIds.includes(p);
  const code = offers.find((o) => o.kind === 'code' && o.hasCode && forProduct(o)) || null;
  const priceOffer = offers.find((o) => o.kind === 'price' && forProduct(o)) || null;
  return { store, prod, code, priceOffer };
}

const productView = (prod, priceOffer) => {
  const base = prod.price ?? prod.sh_price;
  const price = base == null ? null : Number(base);
  let offerPrice = null;
  if (price != null && priceOffer?.discountValue) {
    offerPrice = priceOffer.discountType === 'percent' ? Math.round(price * (1 - priceOffer.discountValue / 100)) : Math.max(0, Math.round(price - priceOffer.discountValue));
  }
  const gallery = Array.isArray(prod.gallery) && prod.gallery.length ? prod.gallery : (prod.sh_images || []);
  return {
    title: prod.title || prod.sh_title, tagline: prod.tagline || '', image: gallery[0] || prod.image_url || prod.sh_image,
    price, offerPrice, offerLabel: offerPrice != null ? (priceOffer.title || 'Store offer') : null,
    compareAt: prod.sh_compare_at ? Number(prod.sh_compare_at) : null,
    rating: prod.sh_rating && (prod.sh_review_count || 0) >= 5 ? Number(prod.sh_rating) : null, reviewCount: prod.sh_review_count || 0,
  };
};

const link = (prod, store, code) => {
  const utm = `utm_source=edt-offline&utm_medium=store&utm_campaign=${encodeURIComponent(store.name.toLowerCase().replace(/\s+/g, '-'))}`;
  const path = `/products/${prod.handle}?${utm}`;
  // Shopify applies a discount code given as /discount/<code>?redirect=<path>
  return code ? `${SHOP}/discount/${encodeURIComponent(code)}?redirect=${encodeURIComponent(path)}` : `${SHOP}${path}`;
};

async function logEvent(store, prod, kind) {
  await db().from('events').insert({ store_id: store.id, product_id: prod.id, kind }).then(() => {}, () => {});
}

export default handler(async (req, body) => {
  if (req.method === 'GET') {
    const { store, prod, code, priceOffer } = await context(req.query);
    await logEvent(store, prod, 'phone_scan');
    let offer = null;
    if (code) {
      const row = (await db().from('offers').select('code').eq('id', code.id).single()).data;
      offer = { id: code.id, title: code.title, text: code.text, askPhone: code.askPhone, code: code.askPhone ? null : row.code, endsAt: code.endsAt };
    }
    return {
      store: { name: store.name, city: store.city }, product: productView(prod, priceOffer), offer,
      url: link(prod, store, offer?.code || null),
    };
  }
  must(req.method === 'POST', 405, 'GET or POST');
  const { store, prod, code } = await context(body);
  must(code, 400, 'There is no store offer right now.');
  const phone = String(body.phone || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  must(/^[6-9]\d{9}$/.test(phone), 400, 'Enter a 10-digit mobile number');
  const name = String(body.name || '').trim().slice(0, 80) || null;
  const sb = db();
  // One lead per number per store per day.
  const since = new Date(Date.now() - 864e5).toISOString();
  const { data: dup } = await sb.from('leads').select('id').eq('phone', phone).eq('store_id', store.id).gte('created_at', since).limit(1);
  if (!dup?.length) {
    check(await sb.from('leads').insert({ store_id: store.id, product_id: prod.id, offer_id: code.id, name, phone, consent: Boolean(body.consent) }), 'Leads');
    await logEvent(store, prod, 'offer_claim');
    if (process.env.LEADS_WEBHOOK_URL) {
      fetch(process.env.LEADS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'send-to-phone', store: store.name, product: prod.title || prod.sh_title, name, phone, consent: Boolean(body.consent) }) }).catch(() => {});
    }
  }
  const row = (await sb.from('offers').select('code').eq('id', code.id).single()).data;
  if (!row?.code) throw new HttpError(400, 'There is no store offer right now.');
  return { code: row.code, url: link(prod, store, row.code) };
});
