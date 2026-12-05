// One-off uploads into the media library without a dashboard sign-in, for
// files handed over in a chat. A ticket is created in the database, lasts a
// short time, and buys signed upload links for paths under media/videos/.
// POST { ticket, paths: ["videos/<name>.mp4", ...] } → { links: [{ path, url, token }] }
import { db, handler, must, check, sha256 } from './_lib/server.js';

export default handler(async (req, body) => {
  must(req.method === 'POST', 405, 'POST only');
  const { ticket, paths } = body;
  must(typeof ticket === 'string' && ticket.length >= 32, 401, 'No ticket');
  const sb = db();
  const rows = check(await sb.from('upload_tickets').select('token_hash, expires_at').eq('token_hash', sha256(ticket)));
  must(rows.length && Date.parse(rows[0].expires_at) > Date.now(), 401, 'Ticket expired');
  must(Array.isArray(paths) && paths.length && paths.length <= 10, 400, 'paths');
  const links = [];
  for (const p of paths) {
    must(/^videos\/[a-z0-9][a-z0-9._-]{2,120}\.(mp4|webp|jpg)$/i.test(p), 400, `Bad path ${p}`);
    const r = await sb.storage.from('media').createSignedUploadUrl(p, { upsert: true });
    if (r.error) throw new Error(r.error.message);
    links.push({ path: p, url: r.data.signedUrl, token: r.data.token });
  }
  return { links };
});
