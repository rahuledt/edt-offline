// Website updates for store screens: test screens first, then everyone.
// With no test screen chosen, every screen simply follows the newest version.
// `release` = { build, note, at, by, prev: { build, note } | null } is what all other screens run.
import { db, check, must } from './server.js';
import { getSetting, setSetting } from './settings.js';

export const LIVE = String(process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null;
const NOTE = String(process.env.VERCEL_GIT_COMMIT_MESSAGE || '').split('\n')[0].slice(0, 200);

const testers = async () => check(await db().from('devices').select('id').eq('claimed', true).eq('test_first', true), 'Devices').length;

// Which version should this screen run? null = whatever is newest.
export async function targetFor(d) {
  if (!d.claimed || d.test_first) return LIVE;
  const release = await getSetting('release');
  return release?.build || LIVE;
}

export async function releaseState() {
  const [release, n] = await Promise.all([getSetting('release'), testers()]);
  return { staged: Boolean(release) && n > 0, testers: n, live: { build: LIVE, note: NOTE }, release };
}

// Choosing the first test screen holds everyone else at today's version;
// removing the last one lets all screens follow the newest again.
export async function setTester(deviceId, on, staff) {
  check(await db().from('devices').update({ test_first: Boolean(on) }).eq('id', deviceId), 'Device');
  await settleRelease(staff);
  return releaseState();
}
export async function settleRelease(staff = 'Automatic') {
  const n = await testers(); const release = await getSetting('release');
  if (n && !release && LIVE) await setSetting('release', { build: LIVE, note: NOTE, at: new Date().toISOString(), by: staff, prev: null });
  if (!n && release) check(await db().from('private_settings').delete().eq('key', 'release'), 'Release');
}

export async function releaseToAll(build, staff) {
  const cur = await getSetting('release');
  must(cur, 409, 'Choose a test screen first');
  must(LIVE, 409, 'The newest version isn’t known yet');
  must(!build || build === LIVE, 409, 'A newer version arrived just now. Check it on the test screen first.');
  if (cur.build === LIVE) return releaseState();
  await setSetting('release', { build: LIVE, note: NOTE, at: new Date().toISOString(), by: staff, prev: { build: cur.build, note: cur.note } });
  return releaseState();
}

export async function goBack(staff) {
  const cur = await getSetting('release');
  must(cur?.prev?.build, 409, 'There is no earlier version to go back to');
  await setSetting('release', { ...cur.prev, at: new Date().toISOString(), by: staff, wentBack: true, prev: { build: cur.build, note: cur.note } });
  return releaseState();
}
