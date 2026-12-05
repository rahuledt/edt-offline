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

const KINDS = [
  { match: /^MELK-(OG10|OF21)/i, uuid: FFF3, hello: ['7e0783', '7e0404'], on: '7e0704ff00010201ef', off: '7e07040000000201ef', dim: (i) => `7e0401${pct(i)}01ff0201ef` },
  { match: /^MELK-/i, uuid: FFF3, hello: ['7e0783', '7e0404'], on: '7e0404f00001ff00ef', off: '7e0404000000ff00ef', dim: (i) => `7e0401${pct(i)}01ffff00ef` },
  { match: /^MELK/i, uuid: FFF3, hello: ['7e0783', '7e0404'], on: '7e00040100000000ef', off: '7e0004000000ff00ef', dim: (i) => `7e0401${pct(i)}ff00ff00ef` },
  { match: /^ELK-BLEDO(B|M0E)/i, uuid: FFF3, on: '7e0704ff00010201ef', off: '7e07040000000201ef', dim: (i) => `7e0401${pct(i)}01ff0201ef` },
  { match: /^(ELK-|XSL-|LED LIGHT STRIP)/i, uuid: FFF3, on: '7e0404f00001ff00ef', off: '7e0404000000ff00ef', dim: (i) => `7e0401${pct(i)}01ff0201ef` },
  { match: /^(LEDBLE|LED-|JACKYLED)/i, uuid: FFE1, on: '7e0404 01ffffff00ef'.replace(' ', ''), off: '7e04040000000000ef', dim: (i) => `7e0401${pct(i)}ffffff00ef` },
];
const kindOf = (name) => KINDS.find((k) => k.match.test(name || '')) || null;

// Does this Bluetooth name look like a light we can drive?
export const isLight = (name) => Boolean(kindOf(name));

const app = () => (typeof window !== 'undefined' && typeof window.EDTApp?.bleWrite === 'function' ? window.EDTApp : null);
export const lightsSupported = () => Boolean(app());

const greeted = new Set(); // lights that have had their hello this app start
const last = new Map();    // address → level last sent

// Set one light to a level from 0 (off) to 100.
export function setLight(light, level) {
  const a = app(); const k = kindOf(light?.name);
  if (!a || !k || !light.address) return false;
  const frames = [];
  if (!greeted.has(light.address) && k.hello) { frames.push(...k.hello); greeted.add(light.address); }
  if (level <= 0) frames.push(k.off); else frames.push(k.on, k.dim(level));
  a.bleWrite(light.address, k.uuid, frames.join(','));
  last.set(light.address, level);
  return true;
}

// Move a light to a level in a few steps, so it glows up instead of snapping.
const fades = new Map();
export function fadeLight(light, level) {
  const from = last.get(light.address);
  clearInterval(fades.get(light.address));
  if (from == null || from === level || level <= 0 || from <= 0) return setLight(light, level);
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

export const forgetLights = () => { greeted.clear(); last.clear(); };
