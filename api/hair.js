// SUKI Care-Dry test.
// POST { action:'analyze', id, secret, answers, images:[{zone, base64, mime}] }  (store tablet)
//   → stores the close-ups privately, reads them with Gemini, builds the routine,
//     shows it on the linked TV, returns { id, readings, routine, url }
// POST { action:'lead', id, secret, testId, name, phone, consent }               (store tablet)
// GET  /api/hair?t=<test id>  → the routine for the visitor's phone (no photos, no contact details)
import {
  db, handler, must, check, loadDevice, broadcast, toDevice, randomKey, APP_ORIGIN, HttpError,
} from './_lib/server.js';
import { recommend, summarise, ZONES } from '../src/lib/suki.js';

const MODEL = process.env.HAIR_MODEL || 'gemini-3.5-flash';
const KEEP_HOURS = 24;

const PROMPT = `You are helping a hair-dryer brand suggest a drying routine. You are looking at close-up photos
taken with a handheld trichoscope (about 50–200× magnification) of a store visitor's scalp and hair.
For EACH photo, in the order given, estimate only what is visible:
- usable: false if the photo is blurry, dark, or does not show scalp/hair.
- density: how closely packed the hair shafts look: "low", "medium" or "high".
- fine: how many shafts look noticeably thin: "few", "some" or "many".
- flaking: visible white/yellow flakes on the scalp, 0 (none) to 3 (a lot).
- oil: visible shine/sebum on the scalp or roots, 0 (none) to 3 (a lot).
- note: one short, neutral, friendly sentence about what you can see (no medical words, no diagnosis,
  never mention conditions, diseases, hair loss or treatments).
This is not a medical assessment. If unsure, choose the middle value.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    photos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          usable: { type: 'BOOLEAN' },
          density: { type: 'STRING', enum: ['low', 'medium', 'high'] },
          fine: { type: 'STRING', enum: ['few', 'some', 'many'] },
          flaking: { type: 'INTEGER' },
          oil: { type: 'INTEGER' },
          note: { type: 'STRING' },
        },
        required: ['usable', 'density', 'fine', 'flaking', 'oil', 'note'],
      },
    },
  },
  required: ['photos'],
};

export default handler(async (req, body) => {
  if (req.method === 'GET') return routineForPhone(req);
  must(req.method === 'POST', 405, 'POST only');
  const device = await loadDevice(body.id, body.secret);
  must(device.role === 'tablet' && device.claimed, 403, 'Only store tablets run the hair test');
  if (body.action === 'analyze') return analyze(req, device, body);
  if (body.action === 'lead') return lead(device, body);
  throw new HttpError(400, 'Unknown action');
});

const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
const cleanAnswers = (a = {}) => Object.fromEntries(
  ['type', 'length', 'concern', 'colour', 'washFreq', 'wetness', 'outcome'].map((k) => [k, String(a[k] || '').slice(0, 30)]),
);

async function readPhotos(images) {
  const key = process.env.GEMINI_API_KEY;
  must(key, 500, 'Server missing GEMINI_API_KEY');
  const parts = [{ text: PROMPT }];
  images.forEach((im, i) => {
    parts.push({ text: `Photo ${i + 1}: ${im.zone}` });
    parts.push({ inlineData: { mimeType: im.mime, data: im.base64 } });
  });
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.2 },
    }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(502, `Analysis failed: ${data?.error?.message || r.status}`);
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new HttpError(502, 'Analysis returned an unreadable answer — try again'); }
  return images.map((im, i) => {
    const p = parsed.photos?.[i] || {};
    return {
      zone: im.zone,
      usable: p.usable !== false,
      density: ['low', 'medium', 'high'].includes(p.density) ? p.density : 'medium',
      fine: ['few', 'some', 'many'].includes(p.fine) ? p.fine : 'some',
      flaking: clampInt(p.flaking, 0, 3),
      oil: clampInt(p.oil, 0, 3),
      note: String(p.note || '').slice(0, 200),
    };
  });
}

async function analyze(req, d, { answers, images }) {
  must(Array.isArray(images) && images.length >= 1 && images.length <= 4, 400, 'Send 1–4 close-ups');
  const zones = new Set(ZONES.map((z) => z.id));
  const clean = images.map((im) => {
    must(typeof im?.base64 === 'string' && im.base64.length > 1000 && im.base64.length < 1_800_000, 400, 'Close-up missing or too large');
    return { zone: zones.has(im.zone) ? im.zone : 'crown', base64: im.base64, mime: /png/.test(im.mime) ? 'image/png' : 'image/jpeg' };
  });
  const a = cleanAnswers(answers);

  // Store the close-ups privately (deleted after 24 h).
  const folder = `${new Date().toISOString().slice(0, 10)}/${randomKey(8)}`;
  const paths = [];
  for (const [i, im] of clean.entries()) {
    const path = `${folder}/${i + 1}-${im.zone}.${im.mime === 'image/png' ? 'png' : 'jpg'}`;
    const up = await db().storage.from('hairtests').upload(path, Buffer.from(im.base64, 'base64'), { contentType: im.mime });
    if (!up.error) paths.push(path);
  }

  const perZone = await readPhotos(clean);
  const summary = summarise(perZone);
  const readings = { ...(summary || {}), perZone };
  const routine = recommend(a, summary);

  const row = check(await db().from('hair_tests').insert({
    store_id: d.store_id, device_id: d.id, answers: a, readings, routine, image_paths: paths,
  }).select('id').single(), 'Hair test');

  // Show the routine on the linked TV (no name, no photos) unless switched off.
  if (d.linked_tv_id && d.config?.hairOnTv !== false) {
    const { data: tv } = await db().from('devices').select('id, channel_key').eq('id', d.linked_tv_id).maybeSingle();
    if (tv) await broadcast([toDevice(tv, 'cmd', { type: 'hairRoutine', routine: { title: routine.title, steps: routine.steps, profile: routine.profile } })]);
  }
  await pruneCloseUps();
  return { id: row.id, readings, routine, url: `${APP_ORIGIN(req)}/routine?t=${row.id}` };
}

async function lead(d, { testId, name, phone, consent }) {
  must(consent === true, 400, 'Tick the consent box to share your details');
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '').slice(0, 16);
  must(cleanPhone.replace(/\D/g, '').length >= 10, 400, 'Enter a 10-digit mobile number');
  const cleanName = String(name || '').trim().slice(0, 60);
  const { data: test } = await db().from('hair_tests').select('id, device_id, routine, answers, store_id').eq('id', testId).maybeSingle();
  must(test && test.device_id === d.id, 404, 'Test not found');
  check(await db().from('hair_tests').update({ name: cleanName || null, phone: cleanPhone, consent: true, lead_at: new Date().toISOString() }).eq('id', test.id), 'Lead');

  // Optional: forward to the same sheet the website quiz uses.
  const hook = process.env.LEADS_WEBHOOK_URL;
  if (hook) {
    try {
      await fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'suki-store-test', name: cleanName, phone: cleanPhone, routine: test.routine?.title, answers: test.answers, store: d.store_id, at: new Date().toISOString() }),
      });
    } catch (e) { console.warn('lead webhook', e.message); }
  }
  return { ok: true };
}

async function routineForPhone(req) {
  const id = String(req.query?.t || '');
  must(/^[0-9a-f-]{36}$/i.test(id), 400, 'Missing test');
  const { data } = await db().from('hair_tests').select('id, routine, readings, created_at, store_id, stores(name)').eq('id', id).maybeSingle();
  must(data, 404, 'Routine not found');
  const r = data.readings || {};
  return {
    id: data.id, routine: data.routine,
    readings: { density: r.density, fine: r.fine, flaking: r.flaking, oil: r.oil },
    store: data.stores?.name || null, at: data.created_at,
  };
}

// Close-ups older than 24 h are deleted, a batch at a time.
async function pruneCloseUps() {
  try {
    const cutoff = new Date(Date.now() - KEEP_HOURS * 36e5).toISOString();
    const { data } = await db().from('hair_tests').select('id, image_paths').eq('images_deleted', false).lt('created_at', cutoff).limit(50);
    if (!data?.length) return;
    const paths = data.flatMap((t) => t.image_paths || []);
    if (paths.length) await db().storage.from('hairtests').remove(paths);
    await db().from('hair_tests').update({ images_deleted: true, image_paths: [] }).in('id', data.map((t) => t.id));
  } catch (e) { console.warn('pruneCloseUps', e.message); }
}
