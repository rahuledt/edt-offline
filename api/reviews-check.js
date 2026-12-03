// TEMPORARY: checks the ratings reader against the live website. Removed after testing.
import { handler, parseReviews } from './_lib/server.js';
export default handler(async (req) => {
  const h = String(req.query.h || 'luma').replace(/[^a-z0-9-]/gi, '');
  const r = await fetch(`https://edtworld.com/products/${h}`, { headers: { Accept: 'text/html', 'User-Agent': 'EDT-Offline/1.0 (+edt-offline.vercel.app)' } });
  const html = await r.text();
  const got = parseReviews(html, h);
  return { status: r.status, size: html.length, hasFeed: html.includes('{"version":1,"updatedAt"'), hasLd: /aggregateRating/.test(html), hasLoox: /loox-rating/.test(html), rating: got.rating, count: got.count, reviews: got.reviews.length, sample: got.reviews.slice(0, 2).map((x) => ({ r: x.rating, a: x.author, t: x.text.slice(0, 60), photos: x.photos.length })) };
});
