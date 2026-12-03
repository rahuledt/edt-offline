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
      URL.revokeObjectURL(url);
      try { resolve(await canvasToWebp(c, 0.82)); } catch { resolve(file); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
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
