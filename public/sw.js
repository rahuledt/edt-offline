// EDT Offline service worker.
//
// Store screens (/device) run one exact version of the website, kept whole on the
// screen ("pinned"): it starts without internet, isn't changed by a new release until
// the page asks for it, and the version before it stays saved for "Go back".
// Everything else: pages network first with the last copy as a fallback, built files
// cache first (their names change with every build).
// Also shows the dashboard's notifications.
const SHELL = 'edt-shell-v1';
const META = 'edt-meta';
const BUILD = 'edt-build-';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const readPin = async () => { const r = await (await caches.open(META)).match('/__pin'); return r ? r.json() : null; };
const writePin = async (pin) => { const c = await caches.open(META); if (pin) await c.put('/__pin', new Response(JSON.stringify(pin))); else await c.delete('/__pin'); };
const builds = async () => (await caches.keys()).filter((k) => k.startsWith(BUILD)).map((k) => k.slice(BUILD.length));
const complete = async (b) => (await caches.has(BUILD + b)) && Boolean(await (await caches.open(BUILD + b)).match('/__done'));

async function install({ build, assets }) {
  if (!(await complete(build))) {
    await caches.delete(BUILD + build);
    const c = await caches.open(BUILD + build);
    try {
      const page = await fetch('/device', { cache: 'no-store' });
      if (!page.ok) throw new Error(`page ${page.status}`);
      // The page must belong to the same version as the file list (a newer one may have just gone live).
      const html = await page.clone().text();
      const used = [...html.matchAll(/\/assets\/[^"' >]+/g)].map((m) => m[0]);
      if (!used.length || !used.every((u) => assets.includes(u))) throw new Error('version changed meanwhile');
      await c.put('/__shell', page);
      for (const a of assets) {
        const had = await caches.match(a); const res = had || await fetch(a);
        if (!res.ok || /text\/html/.test(res.headers.get('content-type') || '')) throw new Error(`file ${a}`);
        await c.put(a, res.clone());
      }
      await c.put('/__done', new Response('1'));
    } catch (e) { await caches.delete(BUILD + build); throw e; }
  }
  return activate({ build });
}
async function activate({ build }) {
  if (!(await complete(build))) throw new Error('not saved on this screen');
  const pin = await readPin();
  const prev = pin?.build && pin.build !== build ? pin.build : pin?.prev || null;
  await writePin({ build, prev });
  for (const b of await builds()) if (b !== build && b !== prev) await caches.delete(BUILD + b);
  return { build, prev };
}
const actions = {
  install, activate,
  state: async () => { const all = []; for (const b of await builds()) if (await complete(b)) all.push(b); return { pin: await readPin(), builds: all }; },
  reset: async () => { await writePin(null); return {}; }, // load the newest from the internet next time
};
self.addEventListener('message', (e) => {
  const fn = actions[e.data?.type]; const port = e.ports?.[0];
  if (!fn || !port) return;
  e.waitUntil(fn(e.data).then((r) => port.postMessage({ ok: true, ...r }), (x) => port.postMessage({ ok: false, error: String(x?.message || x) })));
});

const fromNetwork = (req) => fetch(req).then((res) => {
  if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put('/__shell', copy)); }
  return res;
}).catch(async () => (await caches.match('/__shell')) || Response.error());

async function devicePage(req) {
  const pin = await readPin().catch(() => null);
  if (pin?.build && (await complete(pin.build))) {
    const hit = await (await caches.open(BUILD + pin.build)).match('/__shell');
    if (hit) return hit;
  }
  return fromNetwork(req);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/version.json') return;
  if (req.mode === 'navigate') { e.respondWith(/^\/device\/?$/.test(url.pathname) ? devicePage(req) : fromNetwork(req)); return; }
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && !/text\/html/.test(res.headers.get('content-type') || '')) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});

// ---------- notifications (dashboard) ----------
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* empty */ }
  e.waitUntil(self.registration.showNotification(m.title || 'EDT Offline', { body: m.body || '', tag: m.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: m.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin);
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((t) => { const p = new URL(t.url).pathname; return p === '/' || p === '/admin'; });
    if (tab) { await tab.focus(); return tab.navigate ? tab.navigate(url.href).catch(() => {}) : null; }
    return self.clients.openWindow(url.href);
  })());
});
