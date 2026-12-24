// Server-only settings (private_settings) and "run this once" markers for scheduled jobs.
import { db, check } from './server.js';

export async function getSetting(key) {
  const { data } = await db().from('private_settings').select('value').eq('key', key).maybeSingle();
  return data?.value ?? null;
}
export async function setSetting(key, value) {
  check(await db().from('private_settings').upsert({ key, value, updated_at: new Date().toISOString() }), 'Settings');
}
// True for the first caller only, so a job never runs twice for the same hour or day.
export async function firstRun(job, key) {
  const { error } = await db().from('job_runs').insert({ job, key });
  if (!error) return true;
  if (error.code === '23505' || /duplicate/i.test(error.message)) return false;
  throw new Error(error.message);
}
