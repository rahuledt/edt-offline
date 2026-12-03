// Upload an image from the dashboard (resized so screens load it fast).
import { supabase } from '../lib/supabaseClient.js';

const slug = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'image';

function shrink(file, max = 2400) {
  return new Promise((resolve) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { resolve(file); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      if (s === 1 && file.size < 1.5e6) { URL.revokeObjectURL(url); resolve(file); return; }
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      const ctx = c.getContext('2d');
      if (file.type !== 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => { URL.revokeObjectURL(url); resolve(b ? new File([b], file.name.replace(/\.[a-z0-9]+$/i, '.jpg'), { type: 'image/jpeg' }) : file); }, 'image/jpeg', 0.86);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

export async function uploadImage(file, folder) {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name}: only images`);
  if (file.size > 25e6) throw new Error(`${file.name} is over 25 MB`);
  const f = await shrink(file);
  const path = `${folder}/${Date.now()}-${slug(file.name)}.jpg`;
  const up = await supabase.storage.from('media').upload(path, f, { contentType: f.type || 'image/jpeg', cacheControl: '31536000' });
  if (up.error) throw new Error(`${file.name}: ${up.error.message}`);
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
}
