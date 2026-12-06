// Upload an image from the dashboard (resized so screens load it fast).
import { supabase } from '../lib/supabaseClient.js';
import { canvasToWebp, extFor } from '../lib/webp.js';

const slug = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'image';

// Every uploaded image is resized (long side ≤ 2400 px) and saved as WebP.
function toWebp(file, max = 2400) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      clearFrame(c);
      URL.revokeObjectURL(url);
      try { resolve(await canvasToWebp(c, 0.82)); } catch { resolve(file); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// Cut-out pictures sometimes come with a thin solid line around the edge (an
// export artefact) that shows as a border on the white screens. If the outer
// 1–3 px are solid while just inside is see-through, make that line see-through.
function clearFrame(c) {
  try {
    const ctx = c.getContext('2d');
    const { width: w, height: h } = c;
    if (w < 40 || h < 40) return;
    const d = ctx.getImageData(0, 0, w, h);
    const solid = (k) => {
      let n = 0; let t = 0;
      const at = (x, y) => { t++; if (d.data[(y * w + x) * 4 + 3] > 200) n++; };
      for (let x = k; x < w - k; x += 2) { at(x, k); at(x, h - 1 - k); }
      for (let y = k; y < h - k; y += 2) { at(k, y); at(w - 1 - k, y); }
      return n / t;
    };
    // Outer rings that are (even half) solid all the way round, with see-through just inside.
    const seen = (k) => {
      let n = 0; let t = 0;
      const at = (x, y) => { t++; if (d.data[(y * w + x) * 4 + 3] > 20) n++; };
      for (let x = k; x < w - k; x += 2) { at(x, k); at(x, h - 1 - k); }
      for (let y = k; y < h - k; y += 2) { at(k, y); at(w - 1 - k, y); }
      return n / t;
    };
    let frame = -1;
    for (let k = 0; k < 4 && seen(k) > 0.9; k++) frame = k;
    if (frame < 0 || solid(0) < 0.9 || seen(frame + 2) > 0.1) return; // a normal photo, or no see-through inside
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x > frame && y > frame && x < w - 1 - frame && y < h - 1 - frame) continue;
      d.data[(y * w + x) * 4 + 3] = 0;
    }
    ctx.putImageData(d, 0, 0);
  } catch { /* leave the picture as it is */ }
}

export async function uploadImage(file, folder) {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name}: only images`);
  if (file.size > 25e6) throw new Error(`${file.name} is over 25 MB`);
  const f = /^image\/(gif|svg)/.test(file.type) ? file : await toWebp(file);
  const ext = f === file ? (file.name.match(/\.([a-z0-9]+)$/i)?.[1] || 'img').toLowerCase() : extFor(f);
  const path = `${folder}/${Date.now()}-${slug(file.name)}.${ext}`;
  const up = await supabase.storage.from('media').upload(path, f, { contentType: f.type || 'image/jpeg', cacheControl: '31536000' });
  if (up.error) throw new Error(`${file.name}: ${up.error.message}`);
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
}
