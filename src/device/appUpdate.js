// Updates for the Android app itself (the shell around this website).
// Website changes reach devices on their own (see lib/ota.js); the shell only
// changes when we publish a new app build. /app.json says which build is
// current; the app downloads it and Android asks staff to tap "Update" once.
import { useCallback, useEffect, useState } from 'react';

const native = () => (typeof window !== 'undefined' ? window.EDTApp : null);

export function currentAppBuild() {
  try {
    const n = native();
    if (n?.appVersionCode) return Number(n.appVersionCode());
    const v = n?.appVersion?.(); const m = /\.(\d+)$/.exec(v || '');
    return m ? Number(m[1]) : null;
  } catch { return null; }
}

export async function latestApp() {
  try {
    const r = await fetch(`/app.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

export function installApp(url = '/app.apk') {
  const n = native();
  if (!n?.installUpdate) return false;
  n.installUpdate(new URL(url, window.location.origin).toString());
  return true;
}

export function useAppUpdate() {
  const [latest, setLatest] = useState(null);
  const current = currentAppBuild();
  useEffect(() => { latestApp().then(setLatest); }, []);
  const available = Boolean(latest?.versionCode && current && latest.versionCode > current);
  const install = useCallback(() => installApp(latest?.url), [latest]);
  let currentName = null;
  try { currentName = native()?.appVersion?.() || null; } catch { /* ignore */ }
  return { latest, current: currentName, available, canInstall: Boolean(native()?.installUpdate), install };
}
