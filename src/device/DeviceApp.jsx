// ============================================================
// /device — what the EDT Offline app (TV or tablet) runs.
// 1. First launch: registers and shows a pairing code.
// 2. Paired in the dashboard: becomes a TV player or a store tablet.
// 3. Listens for live changes; heartbeats every minute; works offline
//    from its last settings.
// ============================================================
import { flashLight, showLook } from '../lib/lights.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EdtBadge } from '../lib/EdtBadge.jsx';
import { PasswordPad, OfflinePanel } from './tablet/Staff.jsx';
import { supabase } from '../lib/supabaseClient.js';
import {
  loadIdentity, saveIdentity, clearIdentity, newSecret, deviceApi, cacheBundle, cachedBundle,
} from '../lib/deviceApi.js';
import { BUILD_ID } from '../lib/ota.js';
import { useRelease, releaseInfo, sw } from './release.js';
import { Recover, sendReports } from './recover.jsx';
const requestWakeLock = async () => {
  try { if ('wakeLock' in navigator) return await navigator.wakeLock.request('screen'); } catch { /* not supported */ }
  return null;
};
import { useSleep } from './useSleep.js';
import { setLight } from '../lib/lights.js';
import TvScreen from './tv/TvScreen.jsx';
import TabletScreen from './tablet/TabletScreen.jsx';
import { installApp } from './appUpdate.js';
import { C, MONO, Stage, Badge, Eyebrow, Display, Text, Data, KitStyle } from '../ui/kit.jsx';

const BRAND = { black: '#000', white: '#fff', mist: '#ede9e5', dune: '#c6baac', clay: '#625952', orange: '#ff6a14' };
const HEARTBEAT_MS = 60000;
const PAIR_POLL_MS = 5000;

const native = () => (typeof window !== 'undefined' ? window.EDTApp : null);
const appVersion = () => { try { return native()?.appVersion?.() || `web-${BUILD_ID}`; } catch { return `web-${BUILD_ID}`; } };

// USB scope details (state, frames, last steps) for remote fixing.
// Bluetooth lights: what the app found and how its links are doing, for the dashboard.
if (typeof window !== 'undefined') window.__edtBle = (s) => { window.__edtBleInfo = s; window.__edtBeat?.(); };
function bleInfo() {
  try { const a = window.EDTApp; if (!a?.bleStatus) return {}; const s = window.__edtBleInfo || JSON.parse(a.bleStatus()); return s.found?.length || s.links?.length || s.log?.length ? { ble: s } : {}; } catch { return {}; }
}
function scopeInfo() {
  let owner = {};
  try { if (window.EDTApp?.isDeviceOwner) owner = { owner: Boolean(window.EDTApp.isDeviceOwner()) }; } catch { /* older app */ }
  try { if (window.EDTApp?.isKiosk) owner = { ...owner, kiosk: Boolean(window.EDTApp.isKiosk()) }; } catch { /* older app */ }
  try { return { ...owner, ...(window.EDTApp?.scopeDebug ? { scope: JSON.parse(window.EDTApp.scopeDebug()), ...(window.__edtHeatDebug ? { heat: window.__edtHeatDebug } : {}) } : {}) }; } catch { return owner; }
}

export default function DeviceApp() { return <Recover><Device /></Recover>; }

function Device() {
  const [identity, setIdentity] = useState(loadIdentity);
  const [bundle, setBundle] = useState(cachedBundle);
  const [netError, setNetError] = useState('');
  const [identify, setIdentify] = useState(false);
  const [staff, setStaff] = useState(null); // null | 'pin' | 'menu'
  const [target, setTarget] = useState(null); // the website version this screen should run
  const [boom, setBoom] = useState(false);
  if (boom) throw new Error('Crash test');
  // Tells the start-up watchdog (index.html) that the app is running.
  useEffect(() => { window.__edtUp = true; try { localStorage.removeItem('edt-boot'); } catch { /* fine */ } sendReports(); }, []);
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;
  const busRef = useRef(new EventTarget());
  const statusRef = useRef({});
  const busyRef = useRef(false);
  // ?debug=1 exposes the command bus for testing and on-site troubleshooting.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug')) window.__edtBus = busRef.current;

  // ---------- identity ----------
  const register = useCallback(async () => {
    const secret = newSecret();
    const r = await deviceApi('register', null, { secret });
    const id = { id: r.id, secret };
    saveIdentity(id);
    setBundle(null);
    setIdentity(id);
    return id;
  }, []);

  useEffect(() => {
    if (identity) return;
    let dead = false;
    const tryIt = async () => {
      try { await register(); setNetError(''); }
      catch (e) { if (!dead) { setNetError(e.message); setTimeout(tryIt, 8000); } }
    };
    tryIt();
    return () => { dead = true; };
  }, [identity, register]);

  // ---------- settings bundle ----------
  const fetchBundle = useCallback(async () => {
    const id = loadIdentity();
    if (!id) return;
    try {
      const b = await deviceApi('bundle', id);
      cacheBundle(b);
      setBundle(b);
      setNetError('');
    } catch (e) {
      if (e.status === 404 || e.status === 403) {
        // Removed in the dashboard (or storage reset) → start over with a new code.
        clearIdentity(); setBundle(null); setIdentity(null);
      } else {
        setNetError(e.message);
      }
    }
  }, []);

  useEffect(() => { if (identity) fetchBundle(); }, [identity, fetchBundle]);

  // While waiting to be paired, check every few seconds.
  useEffect(() => {
    if (!identity || bundle?.device?.claimed) return;
    const t = setInterval(fetchBundle, PAIR_POLL_MS);
    return () => clearInterval(t);
  }, [identity, bundle?.device?.claimed, fetchBundle]);

  // ---------- live channel ----------
  useEffect(() => {
    const channelName = bundle?.channel;
    if (!supabase || !channelName) return;
    const ch = supabase.channel(channelName, { config: { broadcast: { self: false } } });
    ch.on('broadcast', { event: 'refresh' }, () => fetchBundle())
      .on('broadcast', { event: 'reset' }, () => { clearIdentity(); window.location.reload(); })
      .on('broadcast', { event: 'cmd' }, ({ payload }) => {
        if (payload) busRef.current.dispatchEvent(new CustomEvent('cmd', { detail: payload }));
      })
      .subscribe((status) => { if (status === 'SUBSCRIBED') fetchBundle(); });
    return () => { supabase.removeChannel(ch); };
  }, [bundle?.channel, fetchBundle]);

  // Commands for the device itself (the screens handle the rest).
  useEffect(() => {
    const bus = busRef.current;
    let t = null;
    const on = (e) => {
      const c = e.detail || {};
      if (c.type === 'reload') { sw('reset', {}, 4000).catch(() => {}).then(() => window.location.reload()); }
      if (c.type === 'crashTest') setBoom(true); // only from the ?debug=1 bus
      if (c.type === 'updateApp') installApp();
      if (c.type === 'scanLights') window.EDTApp?.bleScan?.();
      if (c.type === 'appSettings') window.EDTApp?.openSettings?.();
      if (c.type === 'releaseDevice') window.EDTApp?.releaseDevice?.();
      if (c.type === 'kioskOn') window.EDTApp?.setKiosk?.(true);
      if (c.type === 'kioskOff') window.EDTApp?.setKiosk?.(false);
      if (c.type === 'flashLight' && c.light) flashLight(c.light);
      if (c.type === 'lightLook' && c.light) showLook(c.light);
      if (c.type === 'identify') { setIdentify(true); clearTimeout(t); t = setTimeout(() => setIdentify(false), 10000); }
    };
    bus.addEventListener('cmd', on);
    return () => { bus.removeEventListener('cmd', on); clearTimeout(t); };
  }, []);

  // ---------- daily on/off times (tablets) ----------
  const tabletCfg = bundle?.device?.claimed && bundle.device.role === 'tablet' ? bundle.config : null;
  const { until: asleep, sleep } = useSleep({ cfg: tabletCfg?.sleep, isBusy: () => busyRef.current || Boolean(staff) });
  const asleepRef = useRef(0); asleepRef.current = asleep;
  const sleepInfo = () => (asleepRef.current ? { sleeping: asleepRef.current } : {});
  useEffect(() => {
    if (asleep) for (const l of tabletCfg?.lights || []) if (l.address) setLight(l, 0);
    window.__edtBeat?.();
  }, [Boolean(asleep)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Dashboard "Test": off for one minute, then on again.
  useEffect(() => {
    const bus = busRef.current;
    const on = (e) => { if (e.detail?.type === 'sleepTest') sleep(Date.now() + 60000); };
    bus.addEventListener('cmd', on);
    return () => bus.removeEventListener('cmd', on);
  }, [sleep]);

  // ---------- heartbeat (also catches changes if the live channel missed them) ----------
  useEffect(() => {
    if (!identity) return;
    const beat = async () => {
      try {
        const r = await deviceApi('heartbeat', identity, { status: { ...statusRef.current, build: BUILD_ID, size: `${window.innerWidth}x${window.innerHeight}`, ...releaseInfo(), ...sleepInfo(), ...scopeInfo(), ...bleInfo() }, appVersion: appVersion() });
        setNetError('');
        if (r.target) setTarget(r.target);
        sendReports();
        if (r.rev && r.rev !== bundleRef.current?.rev) fetchBundle();
      } catch (e) {
        if (e.status === 404 || e.status === 403) { clearIdentity(); setBundle(null); setIdentity(null); }
        else setNetError(e.message);
      }
    };
    beat();
    const t = setInterval(beat, HEARTBEAT_MS);
    const online = () => { beat(); fetchBundle(); };
    // Tell the dashboard when the app goes to the background or the screen is
    // switched off (Android pauses the app then), and check in again on return.
    window.__edtBeat = beat;
    const vis = () => {
      if (document.visibilityState === 'hidden') deviceApi('heartbeat', identity, { status: { ...statusRef.current, build: BUILD_ID, away: true, ...sleepInfo(), ...scopeInfo(), ...bleInfo() }, appVersion: appVersion() }).catch(() => {});
      else beat();
    };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); window.removeEventListener('online', online); document.removeEventListener('visibilitychange', vis); };
  }, [identity, fetchBundle]);

  // ---------- over-the-air updates ----------
  useRelease({ target, canReload: () => !busyRef.current && !staff });

  // ---------- housekeeping ----------
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  // Keep the screen on, except during the tablet's off hours.
  const dark = Boolean(asleep);
  useEffect(() => {
    if (dark) return undefined;
    let lock = null;
    const grab = async () => { if (document.visibilityState === 'visible') lock = await requestWakeLock(); };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => { document.removeEventListener('visibilitychange', grab); try { lock?.release(); } catch {} };
  }, [dark]);

  const reportStatus = useCallback((s) => { statusRef.current = s; window.__edtView = s?.view || ''; }, []);
  const setBusy = useCallback((b) => { busyRef.current = b; }, []);
  const api = useCallback((action, extra) => deviceApi(action, loadIdentity(), extra), []);
  const openStaff = useCallback(() => setStaff('pin'), []);
  // The app's MENU / remote key asks for the staff password here (kiosk can't be left without it).
  useEffect(() => { window.__edtOpenStaff = openStaff; return () => { delete window.__edtOpenStaff; }; }, [openStaff]);

  // Hidden staff corner: hold the top-right corner for 3 s.
  const holdRef = useRef(null);
  const corner = (
    <div className="absolute top-0 right-0 z-40" style={{ width: 90, height: 90 }}
      onPointerDown={() => { clearTimeout(holdRef.current); holdRef.current = setTimeout(openStaff, 3000); }}
      onPointerUp={() => clearTimeout(holdRef.current)} onPointerLeave={() => clearTimeout(holdRef.current)} />
  );

  // ---------- render ----------
  const d = bundle?.device;
  const isTablet = d?.claimed && d?.role === 'tablet';
  let body;
  if (!identity || !bundle) body = <Splash text={netError ? `Connecting… (${netError})` : 'Starting…'} />;
  else if (!d?.claimed || !d?.role) body = <Pairing code={d?.pairCode} error={netError} />;
  else if (asleep) body = <div style={{ position: 'absolute', inset: 0, background: '#000' }} />;
  else if (d.role === 'tv') body = <TvScreen bundle={bundle} bus={busRef.current} reportStatus={reportStatus} setBusy={setBusy} />;
  else body = <TabletScreen bundle={bundle} bus={busRef.current} reportStatus={reportStatus} setBusy={setBusy} api={api} openStaff={openStaff} staffOpen={Boolean(staff)} closeStaff={() => setStaff(null)} refresh={fetchBundle} />;

  return (
    <div className="fixed inset-0 overflow-hidden select-none" style={{ background: BRAND.black }}>
      <KitStyle />
      {body}
      {!isTablet && corner}

      {identify && d && (
        <div className="absolute inset-0 z-50 flex items-center justify-center" style={{ background: C.or, color: C.ch }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'flex-start' }}>
            <Eyebrow color={C.ch} size={18}>This device is</Eyebrow>
            <Display size={120}>{d.name}</Display>
            <Data color={C.ch} size={18}>{`${d.store?.name || 'No store'} · ${d.role}`}</Data>
          </div>
        </div>
      )}

      {staff && !isTablet && (
        <div className="absolute inset-0 z-50 overflow-auto" style={{ background: C.star }}>
          {staff === 'pin'
            ? <PasswordPad api={api} onOk={() => setStaff('menu')} onOffline={() => setStaff('offline')} onCancel={() => setStaff(null)} />
            : staff === 'offline' ? <OfflinePanel onClose={() => setStaff(null)} />
              : <StaffMenu bundle={bundle} onClose={() => setStaff(null)} onRefresh={fetchBundle} />}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------
function Splash({ text }) {
  return (
    <Stage bg={C.ch}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 40 }}>
        <Badge height={240} />
        <Data color={C.dune} size={16}>{text}</Data>
      </div>
    </Stage>
  );
}

function Pairing({ code, error }) {
  const chars = (code || '······').split('');
  return (
    <Stage bg={C.star}>
      <div style={{ position: 'absolute', left: 160, top: '50%', transform: 'translateY(-50%)', display: 'flex', gap: 120, alignItems: 'center' }}>
        <Badge height={380} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          <Eyebrow size={18}>EDT Offline · New screen</Eyebrow>
          <Display size={96}>Pair this screen.</Display>
          <Text size={26} color={C.clay} lh={1.35}>Dashboard → Devices → Add device, and enter:</Text>
          <div style={{ display: 'flex', gap: 16 }}>
            {chars.map((c, i) => (
              <React.Fragment key={i}>
                <span style={{ ...MONO, width: 120, height: 150, background: C.ch, color: C.wh, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 500, fontSize: 84 }}>{c}</span>
                {i === 2 && <span style={{ width: 24 }} />}
              </React.Fragment>
            ))}
          </div>
          <Data size={16} color={error ? C.or : C.clay}>{error ? `Offline · ${error}` : (typeof location !== 'undefined' ? location.host : 'store.edtlife.com')}</Data>
        </div>
      </div>
    </Stage>
  );
}

function StaffMenu({ bundle, onClose, onRefresh }) {
  const d = bundle?.device;
  const n = native();
  const Btn = ({ children, onClick, accent }) => (
    <button onClick={onClick} className="w-full py-4 rounded-xl font-mono text-sm tracking-wider mb-3"
      style={{ background: accent ? BRAND.orange : BRAND.black, color: BRAND.white }}>{children}</button>
  );
  return (
    <div className="max-w-md mx-auto p-6" style={{ color: BRAND.black }}>
      <div className="text-xs font-mono tracking-widest mb-1" style={{ color: BRAND.clay }}>STAFF · THIS DEVICE</div>
      <div className="text-2xl font-semibold">{d?.name || 'Unpaired device'}</div>
      <div className="text-sm mb-6" style={{ color: BRAND.clay }}>
        {d?.store?.name || 'No store'} · {d?.role || '—'} · app {appVersion()} · id {d?.id?.slice(0, 8)}
      </div>
      <Btn onClick={() => { onRefresh(); onClose(); }}>RE-FETCH SETTINGS</Btn>
      <Btn onClick={() => window.location.reload()}>RELOAD</Btn>
      {n?.openSettings && <Btn onClick={() => n.openSettings()}>APP SETTINGS (KIOSK LOCK, AUTO-START)</Btn>}
      <Btn accent onClick={() => { if (window.confirm('Forget this device? It will show a new pairing code.')) { clearIdentity(); window.location.reload(); } }}>
        RESET &amp; PAIR AGAIN
      </Btn>
      <button onClick={onClose} className="w-full py-3 text-xs font-mono tracking-widest" style={{ color: BRAND.clay }}>CLOSE</button>
    </div>
  );
}
