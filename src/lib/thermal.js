// Decodes raw frames from a USB thermal camera (HIKMICRO Mini2 and similar
// 256×192 sensors) into a heat picture and, when the frame carries them,
// temperatures in °C. Runs on the page so decoding can be improved without
// an app update.
const W = 256; const H = 192;

// Iron palette: black → purple → red → orange → yellow → white.
const STOPS = [[0, 0, 0, 0], [0.2, 60, 0, 110], [0.45, 190, 20, 60], [0.7, 250, 120, 0], [0.9, 255, 220, 60], [1, 255, 255, 255]];
export const PALETTE = (() => {
  const p = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i += 1) {
    const t = i / 255; let k = 1;
    while (k < STOPS.length - 1 && STOPS[k][0] < t) k += 1;
    const a = STOPS[k - 1]; const b = STOPS[k]; const f = (t - a[0]) / (b[0] - a[0] || 1);
    for (let c = 0; c < 3; c += 1) p[i * 3 + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * f);
  }
  return p;
})();

const hex = (b, at, n) => Array.from(b.subarray(at, at + n)).map((x) => x.toString(16).padStart(2, '0')).join('');

export function b64ToBytes(b64) {
  const s = atob(b64); const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

// → { values: Float32Array(W*H), celsius: boolean, debug }
// HIKMICRO Mini2 V2 in its 203,720-byte mode: a 27,592-byte header, a 256×196 colour
// picture, then a plain 256×192 heat picture (one byte per point, hotter = brighter).
const MINI2 = { n: 203720, heat: 127944 };

// Frames that are 256 wide and taller than the picture can carry the scene's coldest and
// hottest temperatures (°C × 100) in the row under it; brightness runs evenly between them.
function rangeUnderPicture(bytes) {
  const at = H * W * 2; const u16 = (o) => bytes[at + o] | (bytes[at + o + 1] << 8);
  if (bytes.length < at + 64 || u16(16) !== H || u16(18) !== W) return null;
  const lo = u16(0) / 100; const hi = u16(2) / 100;
  return lo > -40 && hi < 500 && hi > lo ? { lo, hi } : null;
}

// The 256×344 mode comes in two layouts, depending on how the camera was last set:
//  a) 192 rows of 16-bit readings, one per point, then a header row;
//  b) a colour picture (196 rows), then a plain heat picture: brightness on every
//     second byte, colour on the others.
// In (a) neighbouring points are nearly equal; read as 16-bit, (b) jumps wildly.
const PIC = H * W * 2;
const PLAIN = 196 * W * 2; // where the plain heat picture starts in (b)
const u16at = (b, o) => b[o] | (b[o + 1] << 8);
export function is16bit(bytes) {
  let near = 0; let all = 0;
  for (let y = 8; y < H; y += 8) for (let x = 8; x < W - 8; x += 5) {
    const o = (y * W + x) * 2; all += 1;
    if (Math.abs(u16at(bytes, o) - u16at(bytes, o + 2)) < 160) near += 1;
  }
  return near / all > 0.8;
}
const codeToC = (v) => v / 64 - 50; // HIKMICRO's 16-bit temperature code

function decode344(bytes, debug) {
  const values = new Float32Array(W * H);
  if (is16bit(bytes)) {
    let lo = 1e9; let hi = 0; let sum = 0;
    for (let i = 0; i < W * H; i += 1) { const v = u16at(bytes, i * 2); values[i] = v; sum += v; if (v < lo) lo = v; if (v > hi) hi = v; }
    const mean = sum / (W * H);
    // The camera's first frames after starting aren't readings yet.
    if (lo < 640 || hi - lo > 14000) return { values: null, celsius: false, raw16: true, debug: { ...debug, mode: 'code16', why: 'warming up' } };
    const d = { ...debug, mode: 'code16', cMin: lo, cMax: hi, cMean: Math.round(mean), cMid: u16at(bytes, (96 * W + 128) * 2), meta: hex(bytes, PIC, 64), meta2: hex(bytes, PIC + W * 2, 32) };
    const celsius = codeToC(mean) > -10 && codeToC(mean) < 120 && codeToC(lo) > -45 && codeToC(hi) < 500;
    if (celsius) for (let i = 0; i < W * H; i += 1) values[i] = codeToC(values[i]);
    return { values, celsius, raw16: true, debug: d };
  }
  if (bytes.length < PLAIN + W * H) return null;
  let lo = 255; let hi = 0;
  for (let i = 0; i < W * H; i += 1) { const x = i % W; const row = PLAIN + (i - x); const y = x % 2 && x < W - 1 ? (bytes[row + x - 1] + bytes[row + x + 1]) / 2 : bytes[row + x - (x % 2)]; values[i] = y; if (y < lo) lo = y; if (y > hi) hi = y; }
  return { values, celsius: false, debug: { ...debug, mode: 'plain8', yMin: lo, yMax: hi } };
}

export function decodeThermal(bytes, w = W) {
  const n = bytes.length;
  if (n === MINI2.n) {
    const values = new Float32Array(W * H);
    let lo = 255; let hi = 0;
    for (let i = 0; i < W * H; i += 1) { const y = bytes[MINI2.heat + i]; values[i] = y; if (y < lo) lo = y; if (y > hi) hi = y; }
    return { values, celsius: false, debug: { n, mode: 'mini2-203720', yMin: lo, yMax: hi, meta: hex(bytes, 27592 + H * W * 2, 24) } };
  }
  const width = n % (w * 2) === 0 && w > 0 ? w : W;
  const rows = Math.floor(n / (width * 2));
  const debug = { n, w: width, rows, head: hex(bytes, 0, 16) };
  if (width !== W || rows < H) return { values: null, celsius: false, debug: { ...debug, why: 'unexpected frame size' } };
  if (rows > H && rows < H * 2) { const r = decode344(bytes, debug); if (r) return r; }
  const values = new Float32Array(W * H);
  // Frames taller than the picture carry 16-bit temperatures in the last 192 rows (1/64 kelvin).
  if (rows >= H * 2) {
    const off = (rows - H) * width * 2;
    let lo = 1e9; let hi = -1e9; let sum = 0;
    for (let i = 0; i < W * H; i += 1) {
      const t = (bytes[off + i * 2] | (bytes[off + i * 2 + 1] << 8)) / 64 - 273.15;
      values[i] = t; sum += t; if (t < lo) lo = t; if (t > hi) hi = t;
    }
    const mean = sum / (W * H);
    Object.assign(debug, { tail: hex(bytes, off, 16), tMin: Math.round(lo), tMax: Math.round(hi), tMean: Math.round(mean) });
    if (mean > -5 && mean < 90 && hi < 400 && lo > -40) return { values, celsius: true, debug };
  }
  const range = rows > H ? rangeUnderPicture(bytes) : null;
  if (range) {
    for (let i = 0; i < W * H; i += 1) values[i] = range.lo + (bytes[i * 2] / 255) * (range.hi - range.lo);
    return { values, celsius: true, debug: { ...debug, mode: 'range-row', tMin: range.lo, tMax: range.hi } };
  }
  // Otherwise: brightness only (hotter = brighter), no °C.
  let lo = 255; let hi = 0;
  for (let i = 0; i < W * H; i += 1) { const y = bytes[i * 2]; values[i] = y; if (y < lo) lo = y; if (y > hi) hi = y; }
  return { values, celsius: false, debug: { ...debug, yMin: lo, yMax: hi } };
}

// Paints the heat picture and returns the hottest point of each half.
export function paintThermal(ctx, values, celsius) {
  let lo = 1e9; let hi = -1e9;
  for (let i = 0; i < values.length; i += 1) { const v = values[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  // Colours follow the scene. A few extreme points (a lamp) don't darken the rest, a
  // flat scene isn't stretched into noise, and the scale moves gently (no flicker).
  const some = []; for (let i = 0; i < values.length; i += 23) some.push(values[i]);
  some.sort((a, b) => a - b);
  lo = some[Math.floor(some.length * 0.01)]; hi = some[Math.floor(some.length * 0.995)];
  const min = celsius ? 4 : (hi > 300 ? 260 : 40);
  if (hi - lo < min) hi = lo + min;
  const last = ctx.__scale;
  if (last && last.celsius === celsius) { lo = last.lo + (lo - last.lo) * 0.35; hi = last.hi + (hi - last.hi) * 0.5; }
  ctx.__scale = { lo, hi, celsius };
  const span = hi - lo || 1;
  const img = ctx.createImageData(W, H);
  const side = [{ v: -1e9, x: 0, y: 0 }, { v: -1e9, x: 0, y: 0 }];
  const hot = { v: -1e9, x: 0, y: 0 };
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x; const v = values[i];
      // Start at purple rather than black, and lift the middle, so the room stays visible.
      const p = Math.round((0.14 + 0.86 * Math.max(0, Math.min(1, (v - lo) / span)) ** 0.75) * 255);
      img.data[i * 4] = PALETTE[p * 3]; img.data[i * 4 + 1] = PALETTE[p * 3 + 1]; img.data[i * 4 + 2] = PALETTE[p * 3 + 2]; img.data[i * 4 + 3] = 255;
      if (x > 6 && x < W - 6 && y > 6 && y < H - 6 && v > hot.v) { hot.v = v; hot.x = x; hot.y = y; }
      // ignore a thin border and the centre line when looking for the hottest point
      if (x > 6 && x < W - 6 && y > 6 && y < H - 6 && Math.abs(x - W / 2) > 6) {
        const s = side[x < W / 2 ? 0 : 1];
        if (v > s.v) { s.v = v; s.x = x; s.y = y; }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return { left: side[0], right: side[1], hot, lo, hi };
}
export const THERMAL_SIZE = { W, H };
