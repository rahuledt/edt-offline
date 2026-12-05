// Bluetooth LED strips under the products. The tablet app only passes bytes to a
// light; this file knows which bytes each kind of controller understands, so a new
// kind of light is a web change, not an app update.
//
// The strips sold with the "Magic Lantern", "Lotus Lantern" and "duoCo Strip" apps
// all take 9-byte frames (7e … ef). Which exact frame turns one on or dims it
// depends on the controller's Bluetooth name.
const FFF3 = '0000fff3-0000-1000-8000-00805f9b34fb';
const FFE1 = '0000ffe1-0000-1000-8000-00805f9b34fb';
const pct = (i) => Math.max(1, Math.min(100, Math.round(i))).toString(16).padStart(2, '0');

const h2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
// Colour, moving effect and effect speed, per family of controller.
const MELK = { color: (r, g, b) => `7e000503${h2(r)}${h2(g)}${h2(b)}00ef`, effect: (n) => `7e0503${h2(n)}06ffff00ef`, speed: (v) => `7e0402${h2(v)}ffffff00ef`, effects: 213 };
const ELK = { color: (r, g, b) => `7e070503${h2(r)}${h2(g)}${h2(b)}10ef`, effect: (n) => `7e0703${h2(n)}03ffff00ef`, speed: (v) => `7e0702${h2(v)}00000000ef`, effects: 0 };

const KINDS = [
  { match: /^MELK-(OG10|OF21)/i, ...MELK, uuid: FFF3, hello: ['7e0783', '7e0404'], on: '7e0704ff00010201ef', off: '7e07040000000201ef', dim: (i) => `7e0401${pct(i)}01ff0201ef` },
  { match: /^MELK-/i, ...MELK, uuid: FFF3, hello: ['7e0783', '7e0404'], on: '7e0404f00001ff00ef', off: '7e0404000000ff00ef', dim: (i) => `7e0401${pct(i)}01ffff00ef` },
  { match: /^MELK/i, ...MELK, uuid: FFF3, hello: ['7e0783', '7e0404'], on: '7e00040100000000ef', off: '7e0004000000ff00ef', dim: (i) => `7e0401${pct(i)}ff00ff00ef` },
  { match: /^ELK-BLEDO(B|M0E)/i, ...ELK, uuid: FFF3, on: '7e0704ff00010201ef', off: '7e07040000000201ef', dim: (i) => `7e0401${pct(i)}01ff0201ef` },
  { match: /^(ELK-|XSL-|LED LIGHT STRIP)/i, ...ELK, uuid: FFF3, on: '7e0404f00001ff00ef', off: '7e0404000000ff00ef', dim: (i) => `7e0401${pct(i)}01ff0201ef` },
  { match: /^(LEDBLE|LED-|JACKYLED)/i, ...ELK, uuid: FFE1, on: '7e0404 01ffffff00ef'.replace(' ', ''), off: '7e04040000000000ef', dim: (i) => `7e0401${pct(i)}ffffff00ef` },
];
const kindOf = (name) => KINDS.find((k) => k.match.test(name || '')) || null;

// Does this Bluetooth name look like a light we can drive?
export const isLight = (name) => Boolean(kindOf(name));

const app = () => (typeof window !== 'undefined' && typeof window.EDTApp?.bleWrite === 'function' ? window.EDTApp : null);
export const lightsSupported = () => Boolean(app());

// How many numbered moving effects this light has (0 = none we know of).
export const effectCount = (name) => kindOf(name)?.effects || 0;

const looks = new Map();   // address → look last sent
const lookKey = (l) => (l.mode === 'effect' ? `e${l.effect || 1}s${l.speed ?? 50}` : l.color ? `c${l.color}${l.order || ''}` : '');
// Strips are wired differently: the three colour bytes go out in the order the strip expects.
export const defaultOrder = (name) => (/^MELK/i.test(name || '') ? 'BGR' : 'RGB');
function lookFrames(k, l) {
  if (l.mode === 'effect' && k.effects) return [k.effect(Math.max(1, Math.min(k.effects, l.effect || 1))), k.speed(l.speed ?? 50)];
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(l.color || '');
  if (!m) return [];
  const v = { R: parseInt(m[1], 16), G: parseInt(m[2], 16), B: parseInt(m[3], 16) };
  const o = /^[RGB]{3}$/.test(l.order || '') ? l.order : defaultOrder(l.name);
  return [k.color(v[o[0]], v[o[1]], v[o[2]])];
}

const greeted = new Set(); // lights that have had their hello this app start
const last = new Map();    // address → level last sent

// Set one light to a level from 0 (off) to 100.
export function setLight(light, level) {
  const a = app(); const k = kindOf(light?.name);
  if (!a || !k || !light.address) return false;
  const frames = [];
  if (!greeted.has(light.address) && k.hello) { frames.push(...k.hello); greeted.add(light.address); }
  if (level <= 0) frames.push(k.off);
  else {
    frames.push(k.on);
    // the light's look (a colour or a moving effect) goes out whenever it has changed
    const key = lookKey(light);
    if (key && looks.get(light.address) !== key) { frames.push(...lookFrames(k, light)); looks.set(light.address, key); }
    frames.push(k.dim(level));
  }
  a.bleWrite(light.address, k.uuid, frames.join(','));
  last.set(light.address, level);
  return true;
}

// Move a light to a level in a few steps, so it glows up instead of snapping.
const fades = new Map();
export function fadeLight(light, level) {
  const from = last.get(light.address);
  clearInterval(fades.get(light.address));
  const key = lookKey(light);
  if (from == null || from === level || level <= 0 || from <= 0 || (key && looks.get(light.address) !== key)) return setLight(light, level);
  let n = 0; const steps = 5;
  const a = app(); const k = kindOf(light?.name);
  if (!a || !k) return false;
  const t = setInterval(() => {
    n += 1;
    const v = from + ((level - from) * n) / steps;
    a.bleWrite(light.address, k.uuid, k.dim(v));
    if (n >= steps) { clearInterval(t); last.set(light.address, level); }
  }, 90);
  fades.set(light.address, t);
  return true;
}

// Dim, bright, dim — to see which strip is which.
export function flashLight(light) {
  setLight(light, 100);
  setTimeout(() => setLight(light, 10), 900);
  setTimeout(() => setLight(light, 100), 1800);
}

// Show a light's look at full brightness right away (the dashboard's Try button).
export const showLook = (light) => setLight(light, 100);

export const forgetLights = () => { greeted.clear(); last.clear(); looks.clear(); };
