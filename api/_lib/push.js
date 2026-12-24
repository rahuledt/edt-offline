// Notifications to the phones and computers of dashboard staff who switched them on.
import webpush from 'web-push';
import { db, check } from './server.js';
import { getSetting } from './settings.js';

// The sender keys are made once, on first use, and never leave the server (only the public half does).
export async function pushKeys() {
  let k = await getSetting('push_keys');
  if (!k) {
    const made = webpush.generateVAPIDKeys();
    await db().from('private_settings').insert({ key: 'push_keys', value: made }); // a second caller at the same moment loses, harmlessly
    k = await getSetting('push_keys');
  }
  return k;
}

export async function sendPush(kind, { title, body, url, tag }) {
  const subs = check(await db().from('push_subs').select('*').eq(kind, true), 'Notifications');
  return sendTo(subs, { title, body, url, tag });
}
export async function sendTo(subs, msg) {
  if (!subs.length) return 0;
  const k = await pushKeys();
  const opts = { vapidDetails: { subject: 'https://store.edtlife.com', publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 6 * 3600, timeout: 8000 };
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(msg), opts); sent += 1; } catch (e) {
      // The browser dropped this subscription: forget it.
      if (e.statusCode === 404 || e.statusCode === 410) await db().from('push_subs').delete().eq('id', s.id);
      else console.warn('push', e.statusCode || e.message);
    }
  }));
  return sent;
}
