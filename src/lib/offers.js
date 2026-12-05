// Store offers on screens: scheduled price offers, banners and phone codes.
// The bundle carries every offer for the store that hasn't ended; screens
// check the start/end time themselves so offers switch on and off on time.
import { useEffect, useState } from 'react';

export const isLive = (o, now = Date.now()) => (!o.startsAt || Date.parse(o.startsAt) <= now) && (!o.endsAt || Date.parse(o.endsAt) > now);
const forProduct = (o, p) => !o.productIds?.length || (p && o.productIds.includes(p.id));

// Re-render every minute so offers start and stop without a reload.
export function useLiveOffers(offers = []) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  return (offers || []).filter((o) => isLive(o, now));
}

// The price to show: the best live price offer for this product.
export function priceFor(p, live = []) {
  const base = p?.price;
  let best = null;
  if (base != null) {
    for (const o of live) {
      if (o.kind !== 'price' || !o.discountValue || !forProduct(o, p)) continue;
      const v = o.discountType === 'percent' ? Math.round(base * (1 - o.discountValue / 100)) : Math.max(0, Math.round(base - o.discountValue));
      if (v < base && (!best || v < best.price)) best = { price: v, label: o.title || 'Store offer', endsAt: o.endsAt, showTimer: Boolean(o.showTimer && o.endsAt) };
    }
  }
  if (best) return { price: best.price, was: base, label: best.label, endsAt: best.endsAt, showTimer: best.showTimer };
  return { price: base, was: p?.compareAt && p.compareAt > base ? p.compareAt : null, label: null };
}

export const bannerOf = (live = []) => live.find((o) => o.kind === 'banner') || null;
export const codeOfferFor = (p, live = []) => live.find((o) => o.kind === 'code' && o.hasCode && forProduct(o, p)) || null;

// Products with live price offers applied (price → offer price, compareAt → old price).
export function applyOffers(products = [], live = []) {
  if (!live.some((o) => o.kind === 'price')) return products;
  return products.map((p) => {
    const r = priceFor(p, live);
    return r.label ? { ...p, price: r.price, compareAt: r.was, offerLabel: r.label, offerEndsAt: r.endsAt, offerTimer: r.showTimer } : p;
  });
}
