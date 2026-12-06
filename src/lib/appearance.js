// Look & text of the store screens. "All stores" sets the defaults; each store
// can override any field. Used by the dashboard, the server and the devices.

export const WALLPAPERS = [
  { key: 'home', label: 'Tablet home', hint: 'Right half of the tablet home screen', def: '/brand/brand-03.jpg' },
  { key: 'attract', label: 'Attract (no videos)', hint: 'Shown full screen when no video loop is set', def: '/brand/brand-03.jpg' },
  { key: 'hair', label: 'SUKI hair test', hint: 'Hair-test intro on the tablet, routine on the TV', def: '/brand/brand-01.jpg' },
  { key: 'booth', label: 'Anime booth', hint: 'TV booth screen before any portrait is made', def: '/brand/brand-17.jpg' },
  { key: 'suki', label: 'SUKI Care home', hint: 'The big picture on the SUKI Care home. Empty = SUKI’s cut-out on white', def: '' },
];

export const TEXTS = [
  { key: 'homeEyebrow', label: 'Home · small line', def: 'EDT · {store}', hint: '{store} becomes the store name' },
  { key: 'homeHeadline', label: 'Home · headline', def: 'Everyday,\nmade extraordinary.', multiline: true },
  { key: 'attractHeadline', label: 'Attract loop · headline', def: 'Real homes.\nReal people.', multiline: true },
  { key: 'attractCta', label: 'Attract loop · button', def: 'Touch to explore' },
  { key: 'hairHeadline', label: 'Hair test · headline', def: 'Every hair is different.\nSo is the care.', multiline: true },
  { key: 'sukiEyebrow', label: 'SUKI Care home · small line', def: 'SUKI · The Care-Dryer™' },
  { key: 'sukiHeadline', label: 'SUKI Care home · headline', def: 'Every hair is different.\nSo is the care.', multiline: true },
  { key: 'sukiSub', label: 'SUKI Care home · line under the headline', def: 'Three minutes, a hair scope and seven questions: get the SUKI routine made for your hair.', multiline: true },
  { key: 'boothHeadline', label: 'Anime booth · headline', def: 'Become an\nEDT illustration.', multiline: true },
  { key: 'tvCta', label: 'TV product screen · bar', def: 'Ask us to try it' },
];

const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== null && v !== undefined && v !== ''));

// global (app_settings) → store → this tablet, filled with defaults
export function resolveAppearance(global = {}, store = {}, storeName = '', device = {}) {
  const layers = [device, store, global].map((l) => ({ wallpapers: clean(l?.wallpapers), texts: clean(l?.texts) }));
  const pick = (kind, key) => layers.map((l) => l[kind][key]).find((v) => v !== undefined);
  const wallpapers = Object.fromEntries(WALLPAPERS.map((w) => [w.key, pick('wallpapers', w.key) || w.def]));
  const texts = Object.fromEntries(TEXTS.map((t) => [t.key, pick('texts', t.key) ?? t.def]));
  texts.homeEyebrow = texts.homeEyebrow.replace('{store}', storeName || '').replace(/\s*·\s*$/, '');
  return { wallpapers, texts };
}
