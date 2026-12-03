import { supabase } from '../lib/supabaseClient.js';

// Calls /api/admin with the signed-in staff member's token.
export async function adminApi(action, body = {}, endpoint = '/api/admin') {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
    body: JSON.stringify({ action, ...body }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
  return out;
}

// Tell devices to re-fetch their settings right away.
export const notifyDevices = (deviceIds) => adminApi('notify', deviceIds ? { deviceIds } : { all: true }).catch((e) => console.warn(e));

export function must({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

export const libraryApi = (action, body = {}) => adminApi(action, body, '/api/library');
