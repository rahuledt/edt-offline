// Test reports (lab certificates) for a product. PDFs are kept as uploaded and
// every page is also saved as a WebP image — the tablet shows those pages.
import { supabase } from '../lib/supabaseClient.js';
import { canvasToWebp, extFor } from '../lib/webp.js';
import { uploadImage } from './images.js';

const MAX_PAGES = 20;
const slug = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'report';
const titleOf = (name) => name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

async function put(path, blob, type) {
  const up = await supabase.storage.from('media').upload(path, blob, { contentType: type, cacheControl: '31536000' });
  if (up.error) throw new Error(up.error.message);
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
}

let pdfjsP = null;
async function pdfjs() {
  if (!pdfjsP) {
    pdfjsP = (async () => {
      const lib = await import('pdfjs-dist');
      lib.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      return lib;
    })();
  }
  return pdfjsP;
}

// file: a PDF or an image. onStep(text) reports progress.
export async function reportFromFile(file, productId, onStep = () => {}) {
  const folder = `reports/${productId}`;
  const stamp = Date.now();
  const base = { id: `r${stamp}`, title: titleOf(file.name), lab: '', date: '' };
  if (file.type.startsWith('image/')) {
    const url = await uploadImage(file, folder);
    return { ...base, pdf: null, pages: [url] };
  }
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) throw new Error(`${file.name}: PDF or image only`);
  if (file.size > 40e6) throw new Error(`${file.name} is over 40 MB`);
  onStep('Uploading PDF…');
  const pdf = await put(`${folder}/${stamp}-${slug(file.name)}.pdf`, file, 'application/pdf');
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const n = Math.min(doc.numPages, MAX_PAGES);
  const pages = [];
  for (let i = 1; i <= n; i += 1) {
    onStep(`Page ${i} of ${n}…`);
    const page = await doc.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(3, 1600 / v1.width);
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await canvasToWebp(c, 0.8);
    pages.push(await put(`${folder}/${stamp}-${slug(file.name)}-p${i}.${extFor(blob)}`, blob, blob.type));
  }
  return { ...base, pdf, pages, totalPages: doc.numPages };
}

// Delete a report's files from storage (best effort).
export async function removeReportFiles(r) {
  const prefix = supabase.storage.from('media').getPublicUrl('').data.publicUrl;
  const paths = [r.pdf, ...(r.pages || [])].filter((u) => u && u.startsWith(prefix)).map((u) => decodeURIComponent(u.slice(prefix.length)));
  if (paths.length) await supabase.storage.from('media').remove(paths);
}
