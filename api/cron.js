// Scheduled work, every 10 minutes (vercel.json → crons). Safe to call by anyone at any
// time: it takes no input, returns no data, and each job runs once per slot.
//   every run   offline alerts
//   hourly      delete hair close-ups (24 h), old portraits and old check-in selfies
//   09:30 IST   yesterday's summary as a notification
import { handler, must, prunePortraits, pruneCloseUps, pruneAttendancePhotos, db } from './_lib/server.js';
import { firstRun } from './_lib/settings.js';
import { checkOffline } from './_lib/alerts.js';
import { daySummary, summaryLine } from './_lib/summary.js';
import { sendPush } from './_lib/push.js';
import { istDay } from './_lib/promoter.js';

const SUMMARY_AT = 9 * 60 + 30;

export default handler(async (req) => {
  must(req.method === 'GET', 405, 'GET only');
  const now = Date.now(); const ist = new Date(now + 330 * 60000);
  const slot = `${ist.toISOString().slice(0, 15)}0`; // 2026-12-25T10:4 0
  const done = []; const job = async (name, key, fn) => {
    try { if (await firstRun(name, key)) { await fn(); done.push(name); } } catch (e) { console.error(`cron ${name}`, e.message); }
  };
  await job('cleanup', slot.slice(0, 13), async () => {
    await pruneCloseUps(); await prunePortraits(); await pruneAttendancePhotos();
    await db().from('job_runs').delete().lt('at', new Date(now - 7 * 864e5).toISOString());
    await db().from('device_errors').delete().lt('created_at', new Date(now - 60 * 864e5).toISOString());
  });
  await job('offline', slot, () => checkOffline(now));
  const min = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (min >= SUMMARY_AT && min < SUMMARY_AT + 120) {
    await job('summary', istDay(now), async () => {
      const day = istDay(now - 864e5); const s = await daySummary(day, now);
      const label = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
      await sendPush('summary', { title: `Yesterday in stores · ${label}`, body: summaryLine(s), url: '/#summary', tag: 'summary' });
    });
  }
  return { ok: true };
});
export const config = { maxDuration: 60 };
