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

// Full-screen video for the TV (1920×1080 stage), fitted to its shape: a landscape video fills the
// screen; a portrait one plays in the middle over a blurred copy of itself.
export function ScreenVideo({ video, playing = true, muted = true, volume = 1, loop = false, onEnded, visible = true, style }) {
  const src = useCachedSrc(video?.url);
  const ref = useRef(null);
  const blur = useRef(null);
  const [tall, setTall] = useState(() => (video?.w && video?.h ? video.h > video.w : video?.source === 'instagram'));
  const [blocked, setBlocked] = useState(false);

  const play = useCallback(async () => {
    const v = ref.current; if (!v) return;
    v.volume = Math.max(0, Math.min(1, volume));
    v.muted = muted || blocked;
    try { await v.play(); } catch (e) {
      if (e?.name === 'NotAllowedError' && !v.muted) { v.muted = true; setBlocked(true); try { await v.play(); } catch { /* ignore */ } }
    }
  }, [muted, volume, blocked]);
  useEffect(() => { const v = ref.current; if (!v || !src) return; if (playing) play(); else v.pause(); }, [playing, src, play]);
  useEffect(() => { const v = ref.current; if (v) { v.volume = Math.max(0, Math.min(1, volume)); v.muted = muted || blocked; } }, [muted, volume, blocked]);

  // The blurred sides: a tiny copy of the current frame, redrawn every couple of seconds.
  useEffect(() => {
    if (!tall || !playing) return undefined;
    const draw = () => {
      const v = ref.current; const c = blur.current;
      if (!v || !c || v.readyState < 2) return;
      try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); } catch { /* not ready */ }
    };
    draw();
    const t = setInterval(draw, 1500);
    return () => clearInterval(t);
  }, [tall, playing, src]);

  const onMeta = (e) => {
    const v = e.currentTarget;
    if (v.videoWidth && v.videoHeight) setTall(v.videoHeight > v.videoWidth * 1.05);
  };
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#000', visibility: visible ? 'visible' : 'hidden', ...style }}>
      {tall && (
        <>
          {video?.thumb && <img src={sized(video.thumb, 400)} alt="" draggable={false} style={{ position: 'absolute', inset: -80, width: 'calc(100% + 160px)', height: 'calc(100% + 160px)', objectFit: 'cover', filter: 'blur(48px) brightness(.55)' }} />}
          <canvas ref={blur} width={48} height={27} style={{ position: 'absolute', inset: -80, width: 'calc(100% + 160px)', height: 'calc(100% + 160px)', filter: 'blur(48px) brightness(.55)' }} />
        </>
      )}
      <div style={tall ? { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 608, marginLeft: -304 } : { position: 'absolute', inset: 0 }}>
        {video?.thumb && <img src={sized(video.thumb, 1280)} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
        {src && (
          <video ref={ref} src={src} playsInline muted={muted} loop={loop} preload="auto"
            onLoadedMetadata={onMeta} onCanPlay={() => { if (playing) play(); }} onEnded={onEnded}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', background: 'transparent' }} />
        )}
      </div>
    </div>
  );
}
