// Encode a canvas as WebP (small files, fast on store Wi-Fi).
// Falls back to JPEG on browsers that can't write WebP (older Safari).
export function canvasToWebp(canvas, quality = 0.82) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b && b.type === 'image/webp') { resolve(b); return; }
      canvas.toBlob((j) => (j ? resolve(j) : reject(new Error('Image encode failed'))), 'image/jpeg', 0.86);
    }, 'image/webp', quality);
  });
}

// Data URL / image URL → WebP blob (optionally resized so the long side ≤ max).
export function urlToWebp(src, { max = 0, quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = max ? Math.min(1, max / Math.max(img.width, img.height)) : 1;
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      canvasToWebp(c, quality).then(resolve, reject);
    };
    img.onerror = reject;
    img.src = src;
  });
}

export const extFor = (blob) => (blob?.type === 'image/webp' ? 'webp' : blob?.type === 'image/png' ? 'png' : 'jpg');
