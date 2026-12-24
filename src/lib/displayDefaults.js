// Default settings for newly paired devices (used by the dashboard, the
// devices and the server — one source of truth).
export const TV_DEFAULTS = {
  mode: 'loop',             // loop | booth | standby
  idleStyle: 'videoCard',   // what the loop shows: videoCard | video | still | products | offer
  loopId: null,             // default loop; null = every video, assorted
  schedule: [],             // [{ from: '10:00', to: '13:00', loopId }] — overrides the default loop in that window
  standby: { on: false, from: '22:00', to: '10:00' }, // screen goes to standby outside opening hours
  takeovers: { portrait: true, hair: true, product: true, videos: true },
  productSeconds: 45,       // how long a product takeover stays up (a product video plays to the end)
  volume: 0.8,
  muted: true,              // videos start muted on every screen
  badge: true,
  boothQr: true,            // "scan to make yours" QR on the booth screen
  feature: null,            // { productId, until } — set from the store tablet
};

export const TABLET_DEFAULTS = {
  sleep: { on: false, off: '22:00', wake: '10:00' }, // screen off outside store hours
  attractLoopId: null,      // the video loop when nobody is using the tablet; null = every video
  modules: { products: true, watch: true, hair: true, booth: true, heat: false },
  welcome: true,
  screenBrightness: null,   // 10–100 (%) while the app is open; null = the tablet's own setting
  orientation: 'auto',      // auto | landscape | portrait (the app locks the screen)
  reelProductIds: [],       // Reels welcome style: only these products' vertical videos ([] = every product)
  welcomeStyle: 'video',     // video | videoCard | still | products | offer             // show the wallpaper / attract screen first; off = open straight on the start screen
  startScreen: 'menu',      // what a touch on the attract loop opens: menu | products | watch | hair | booth
  productIds: [],           // [] = every active product
  idleSeconds: 60,          // back to the attract loop after no touches
  sendToTv: true,           // opening a product plays it on the linked TV
  hairOnTv: true,           // show the hair routine (never names or photos) on the TV
  feature: null,
  lights: [],               // Bluetooth LED strips: [{ address, name, productId }]
  lightDefault: null,       // brightness (%) of every light while no product is open (null = same as lightIdle)
  lightIdle: 10,            // brightness (%) of the other lights while a product is open
  lightActive: 100,         // brightness (%) while it is
};

// Older devices were set up with mode 'video' / 'slides' and apps: 'catalog' | 'booth' | 'both'.
export const withTvDefaults = (c) => {
  const v = { ...TV_DEFAULTS, ...(c || {}) };
  if (v.mode === 'video' || v.mode === 'slides') v.mode = 'loop';
  v.takeovers = { ...TV_DEFAULTS.takeovers, ...(c?.takeovers || {}) };
  v.standby = { ...TV_DEFAULTS.standby, ...(c?.standby || {}) };
  if (!Array.isArray(v.schedule)) v.schedule = [];
  return v;
};
export const withTabletDefaults = (c) => {
  const v = { ...TABLET_DEFAULTS, ...(c || {}) };
  v.modules = { ...TABLET_DEFAULTS.modules, ...(c?.modules || {}) };
  v.sleep = { ...TABLET_DEFAULTS.sleep, ...(c?.sleep || {}) };
  if (c?.apps === 'catalog' && !c?.modules) v.modules = { ...v.modules, booth: false };
  if (c?.apps === 'booth' && !c?.modules) v.modules = { products: false, watch: false, hair: false, booth: true };
  return v;
};

export const featureActive = (f) => Boolean(f?.productId && (!f.until || f.until > Date.now()));

export const formatPrice = (n) =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? '' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

// Ask Shopify's image CDN for a sensible size instead of 4 MB originals.
export const sized = (url, width) => {
  if (!url || !/cdn\.shopify\.com|\/cdn\/shop\//.test(url)) return url;
  try { const u = new URL(url); u.searchParams.set('width', String(width)); return u.toString(); } catch { return url; }
};

// "HH:MM" → minutes since midnight
export const minutes = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const inWindow = (from, to, d = new Date()) => {
  const n = d.getHours() * 60 + d.getMinutes(); const a = minutes(from); const b = minutes(to);
  return a <= b ? n >= a && n < b : n >= a || n < b; // windows can cross midnight
};

// Which videos a loop plays. `loops` and `library` come from the device bundle.
export function loopVideos({ loopId, feature, loops = [], library = [] }) {
  const byId = new Map(library.map((v) => [v.id, v]));
  if (featureActive(feature)) {
    const own = library.filter((v) => v.productIds.includes(feature.productId));
    if (own.length) return { name: 'Featured', videos: own };
  }
  const loop = loopId ? loops.find((l) => l.id === loopId) : null;
  if (loop) {
    const vids = loop.videoIds.map((id) => byId.get(id)).filter(Boolean);
    if (vids.length) return { name: loop.name, videos: vids };
  }
  return { name: 'All videos', videos: assortAll(library) };
}

// Every video, interleaved by product so one product never plays five times in a row.
export function assortAll(library) {
  const groups = new Map();
  for (const v of library) { const k = v.productIds[0] || 'none'; groups.set(k, [...(groups.get(k) || []), v]); }
  const lists = [...groups.values()]; const out = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

// Tall (reel-style) video? Uses the saved size; Instagram reels are tall.
export const isPortraitVideo = (v) => (v?.w && v?.h ? v.h > v.w : v?.source === 'instagram');
