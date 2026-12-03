// TEMPORARY: checks the ratings reader against the live website. Removed after testing.
import { handler, parseReviews } from './_lib/server.js';
const around = (html, re, n = 3, w = 260) => { const out = []; let m; const r = new RegExp(re, 'g'); while ((m = r.exec(html)) && out.length < n) out.push(html.slice(Math.max(0, m.index - 80), m.index + w).replace(/\s+/g, ' ')); return out; };
export default handler(async (req) => {
  const h = String(req.query.h || 'luma').replace(/[^a-z0-9-]/gi, '');
  const r = await fetch(`https://edtworld.com/products/${h}`, { headers: { Accept: 'text/html', 'User-Agent': 'EDT-Offline/1.0 (+edt-offline.vercel.app)' } });
  const html = await r.text();
  const got = parseReviews(html, h);
  return { rating: got.rating, count: got.count, reviews: got.reviews.length,
    loox: around(html, 'loox-rating', 3), ld: around(html, 'aggregateRating', 3, 160), inline: around(html, 'loox-inline-reviews|class="review_text"|review_feed|"reviews":\\[', 4, 300),
    looxData: around(html, 'data-loox|loox\\.io/widget', 4, 200) };
});
