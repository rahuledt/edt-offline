// ============================================================
// LOCKED-IN STYLE PROMPT
// ============================================================
export const STYLE_PROMPT = `Repaint this photograph as a flat painterly illustration in the style of a Studio Ghibli film still or a modern editorial illustration. NOT an oil painting. NOT a filtered photo.

Rendering style:
- FLAT color blocking. Every surface — skin, fabric, walls — is rendered as clean tonal regions with hard or softly-defined edges, not blended gradients.
- 2–3 flat tones per surface maximum. No photographic gradient shading.
- Within the flat colour shapes, there should be a very subtle hint of visible brushstroke texture — as if painted with a wide flat brush in 2–3 confident sweeps per shape. The shapes stay flat overall; the strokes are a surface treatment, not rendering. Do NOT use this as an excuse to add detail, blending, or rendered shading.
- Soft warm directional lighting creating clear light/shadow regions, but always as flat shapes, not rendered transitions.
- Warm palette: golden cream walls, honey wood tones, dusty greens, terracotta accents, muted teals. Atmospheric warm glow near windows.

Face rendering — critical:
- Skin is one or two flat tones. NO contouring, NO blended shading, NO photo skin texture.
- Hair is solid tonal shapes with one or two highlight strokes. No individual strands.
- Beard or facial hair is a single flat shape in a slightly darker tone than the skin. No texture.
- Eyes are simple: small dark shapes with one tiny highlight. No eyelashes drawn, no iris detail.
- Nose, mouth defined by minimal lines or soft tonal edges.
- Think Ghibli character close-ups or a Pixar concept painting — features are simplified but recognizable.
- The subtle brushstroke texture rule does NOT apply to the face — keep facial skin perfectly clean and flat.

Background:
- Painted with the same flat treatment. Plants, objects, furniture all rendered as clean color shapes.
- Slight atmospheric perspective: warmer/brighter near the light source, cooler in shadow.

Identity:
- Same person — recognizable face shape, ethnicity, skin tone, hair, age, expression, clothing, and pose.
- Translate their features into this flat illustration style, but do not slim, idealize, or westernize them. If there are several people, keep every one of them.

The whole image should feel like a single painted illustration, balanced and unified — not a photo with effects applied.`;

// ============================================================
// HELPERS
// ============================================================
const SUPPORTED_RATIOS = [
  { label: '1:1', value: 1 },
  { label: '2:3', value: 2 / 3 },
  { label: '3:2', value: 3 / 2 },
  { label: '3:4', value: 3 / 4 },
  { label: '4:3', value: 4 / 3 },
  { label: '4:5', value: 4 / 5 },
  { label: '5:4', value: 5 / 4 },
  { label: '9:16', value: 9 / 16 },
  { label: '16:9', value: 16 / 9 },
  { label: '21:9', value: 21 / 9 },
];
export function closestRatio(w, h) {
  const actual = w / h;
  return SUPPORTED_RATIOS.reduce((best, r) =>
    Math.abs(actual - r.value) < Math.abs(actual - best.value) ? r : best
  ).label;
}

// Apply CSS saturate() filter and return a new PNG data URL.
export function boostSaturation(dataUrl, pct) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.filter = `saturate(${pct}%)`;
      ctx.drawImage(img, 0, 0);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

// Apply monochromatic film-grain noise at the given intensity (0–100).
// Intensity 0 = no grain. ~15–25 = subtle film feel. 50+ = noisy.
export function applyGrain(dataUrl, intensity) {
  return new Promise((resolve, reject) => {
    if (intensity <= 0) return resolve(dataUrl);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, c.width, c.height);
      const data = imageData.data;
      // intensity scaled so 100 = ±50 luminance shift (visible but not destructive)
      const amount = intensity * 0.5;
      for (let i = 0; i < data.length; i += 4) {
        // Single random luminance offset applied to R, G, B for monochrome grain.
        // (Independent offsets per channel would tint the noise.)
        const noise = (Math.random() - 0.5) * amount;
        data[i] = Math.max(0, Math.min(255, data[i] + noise));
        data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
        data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
      }
      ctx.putImageData(imageData, 0, 0);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

// Downscale + JPEG-encode for the API call.
// Vercel Hobby caps request bodies at 4.5 MB. Base64 inflation makes PNG uploads
// of ~3 MB photos trip that limit. JPEG at quality 0.85 is dramatically smaller
// with no visible loss for Gemini's purposes; the model reads it fine.
export function normalizeForUpload(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxEdge = 1280;
      let w = img.width, h = img.height;
      const ratioLabel = closestRatio(w, h);
      if (Math.max(w, h) > maxEdge) {
        const s = maxEdge / Math.max(w, h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      c.toBlob((blob) => {
        const r = new FileReader();
        r.onloadend = () => resolve({
          base64: r.result.split(',')[1],
          mimeType: 'image/jpeg',
          ratioLabel,
        });
        r.onerror = () => reject(new Error('Read failed'));
        r.readAsDataURL(blob);
      }, 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image')); };
    img.src = url;
  });
}

// Full round trip: image Blob/File -> /api/stylize -> data URL of the raw Gemini output.
export async function requestStylize(fileOrBlob, { aspectRatio } = {}) {
  const { base64, mimeType, ratioLabel: detected } = await normalizeForUpload(fileOrBlob);
  const ratioLabel = aspectRatio || detected;
  const res = await fetch('/api/stylize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: base64, mimeType, prompt: STYLE_PROMPT, aspectRatio: ratioLabel }),
  });

  // Read as text first so we can handle non-JSON error pages from Vercel
  // (e.g. "Request Entity Too Large" when uploads exceed the 4.5 MB body limit)
  const raw = await res.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    if (!res.ok) {
      throw new Error(
        res.status === 413
          ? 'Image too large — please try a smaller photo'
          : `Server error (${res.status}): ${raw.slice(0, 200)}`
      );
    }
    throw new Error('Unexpected non-JSON response from server');
  }
  if (!res.ok) throw new Error(data?.error || `Failed: ${res.status}`);
  if (!data.imageBase64) throw new Error('No image returned');
  return `data:${data.mimeType || 'image/png'};base64,${data.imageBase64}`;
}
