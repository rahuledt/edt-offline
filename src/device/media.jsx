// Video + thumbnail helpers shared by the tablet and the TV.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCachedSrc } from '../lib/mediaCache.js';
import { C, Img } from '../ui/kit.jsx';
import { sized } from '../lib/displayDefaults.js';

// A video that plays from the device's saved copy when it has one.
export function Clip({ url, poster, playing = true, muted = true, loop = false, volume = 1, fit = 'cover', onEnded, onError, onProgress, style, className, visible = true }) {
  const src = useCachedSrc(url);
  const ref = useRef(null);
  const [blocked, setBlocked] = useState(false);

  const play = useCallback(async () => {
    const v = ref.current; if (!v) return;
    v.volume = Math.max(0, Math.min(1, volume));
    v.muted = muted || blocked;
    try { await v.play(); } catch (e) {
      if (e?.name === 'NotAllowedError' && !v.muted) { v.muted = true; setBlocked(true); try { await v.play(); } catch { /* ignore */ } }
    }
  }, [muted, volume, blocked]);

  useEffect(() => {
    const v = ref.current; if (!v || !src) return;
    if (playing) play(); else v.pause();
  }, [playing, src, play]);

  useEffect(() => { const v = ref.current; if (v) { v.volume = Math.max(0, Math.min(1, volume)); v.muted = muted || blocked; } }, [muted, volume, blocked]);

  return (
    <div className={className} style={{ position: 'relative', overflow: 'hidden', background: '#000', visibility: visible ? 'visible' : 'hidden', ...style }}>
      {poster && <img src={sized(poster, 720)} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit }} />}
      {src && (
        <video ref={ref} src={src} playsInline muted={muted} loop={loop} preload="auto"
          onCanPlay={() => { if (playing) play(); }}
          onEnded={onEnded} onError={onError}
          onTimeUpdate={onProgress ? (e) => onProgress(e.currentTarget.currentTime / (e.currentTarget.duration || 1)) : undefined}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit, background: 'transparent' }} />
      )}
    </div>
  );
}

// Thumbnail for a library video: its poster, or the first frame.
export function Thumb({ video, style, fit = 'cover' }) {
  if (video?.thumb) return <Img src={sized(video.thumb, 400)} fit={fit} style={{ background: C.panelD, ...style }} />;
  return (
    <div style={{ position: 'relative', overflow: 'hidden', background: C.panelD, ...style }}>
      {video?.url && <video src={`${video.url}#t=0.6`} muted playsInline preload="metadata" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit }} />}
    </div>
  );
}

export const fmtDuration = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
export const creditOf = (v) => v?.credit || (v?.source === 'website' ? 'edtworld.com' : v?.source === 'upload' ? 'EDT' : '');
