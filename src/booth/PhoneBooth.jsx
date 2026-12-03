// ============================================================
// /booth — the anime booth on a phone.
// From a TV's QR code (?tv=…&k=…): the portrait also appears on that TV.
// Without a TV: just make it and save it on the phone.
// ============================================================
import React, { useEffect, useRef, useState } from 'react';
import { Camera, Download, Share2, RotateCcw, Check, X } from 'lucide-react';
import { C, Wordmark, Eyebrow, Data, Display, Text, Bar, Btn, Img, KitStyle } from '../ui/kit.jsx';
import { requestStylize, boostSaturation, applyGrain } from '../lib/stylize.js';
import { blobToBase64 } from '../lib/deviceApi.js';
import { urlToWebp } from '../lib/webp.js';


function dataUrlToBlob(dataUrl, type = 'image/jpeg', quality = 0.92) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Encode failed'))), type, quality);
    };
    img.onerror = reject; img.src = dataUrl;
  });
}

async function booth(body) {
  const r = await fetch('/api/booth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
}

export default function PhoneBooth() {
  const params = new URLSearchParams(window.location.search);
  const tvId = params.get('tv'); const key = params.get('k');
  const [tv, setTv] = useState(null);       // { tvName, storeName }
  const [tvError, setTvError] = useState('');
  const [phase, setPhase] = useState('ready'); // ready | painting | done | error
  const [photo, setPhoto] = useState(null);
  const [result, setResult] = useState(null);
  const [blob, setBlob] = useState(null);
  const [error, setError] = useState('');
  const [sentToTv, setSentToTv] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!tvId || !key) return;
    fetch(`/api/booth?tv=${encodeURIComponent(tvId)}&k=${encodeURIComponent(key)}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setTv(d); })
      .catch((e) => setTvError(e.message || 'Screen not found'));
  }, [tvId, key]);

  const onFile = async (file, toTv = true) => {
    if (!file) return;
    setError(''); setSentToTv(false);
    setPhoto(URL.createObjectURL(file));
    setPhase('painting');
    const linked = Boolean(tv) && toTv;
    if (linked) booth({ tv: tvId, k: key, action: 'status', state: 'painting' }).catch(() => {});
    try {
      // Landscape when it's going on a TV (fills the screen); the phone's own shape otherwise.
      const raw = await requestStylize(file, linked ? { aspectRatio: '16:9' } : {});
      const finished = await applyGrain(await boostSaturation(raw, 115), 12);
      const jpeg = await urlToWebp(finished);
      setResult(finished); setBlob(await dataUrlToBlob(finished)); setPhase('done');
      if (linked) {
        try { await booth({ tv: tvId, k: key, action: 'portrait', imageBase64: await blobToBase64(jpeg), mime: jpeg.type }); setSentToTv(true); }
        catch (e) { setError(`Saved on your phone, but the screen didn't get it: ${e.message}`); }
      }
    } catch (e) {
      setError(e.message || 'Something went wrong'); setPhase('error');
      if (linked) booth({ tv: tvId, k: key, action: 'status', state: 'idle' }).catch(() => {});
    }
  };

  const share = async () => {
    if (!blob) return;
    const file = new File([blob], 'edt-portrait.jpg', { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My EDT portrait' }); return; } catch { /* cancelled */ }
    }
    download();
  };
  const download = () => {
    const a = document.createElement('a'); a.href = result; a.download = `edt-portrait-${Date.now()}.jpg`; a.click();
  };
  const reset = () => { setPhase('ready'); setPhoto(null); setResult(null); setBlob(null); setError(''); };

  const [showOnTv, setShowOnTv] = useState(true);
  return (
    <div style={{ minHeight: '100dvh', background: phase === 'ready' ? C.wh : C.wh, color: C.ch, display: 'flex', flexDirection: 'column', maxWidth: 480, margin: '0 auto' }}>
      <KitStyle />
      <input ref={fileRef} type="file" accept="image/*" capture="user" style={{ display: 'none' }}
        onChange={(e) => { onFile(e.target.files?.[0], showOnTv); e.target.value = ''; }} />

      {phase === 'ready' && (
        <>
          <div style={{ position: 'relative', height: '56dvh', minHeight: 360 }}>
            <Img src={tv?.look?.wallpaper || '/brand/brand-17.jpg'} style={{ position: 'absolute', inset: 0 }} pos="center 30%" />
            <div style={{ position: 'absolute', left: 20, top: 20 }}><Wordmark height={16} color={C.wh} /></div>
          </div>
          <div style={{ flex: 1, padding: '24px 20px 28px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Eyebrow color={C.or} size={12}>{tv?.storeName ? `Anime portrait · EDT ${tv.storeName}` : 'Anime portrait · EDT'}</Eyebrow>
            <Display size={40} style={{ whiteSpace: 'pre-line' }}>{tv?.look?.headline || 'Become an EDT\nillustration.'}</Display>
            <Text size={15} color={C.clay} lh={1.45}>One photo, painted in about 15 seconds{tv ? ` — it can show on the store TV too` : ''}.</Text>
            {tvId && !tv && <Data color={tvError ? C.or : C.clay} size={11}>{tvError || 'Finding the screen…'}</Data>}
            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Btn kind="dark" h={54} style={{ width: '100%' }} icon={<Camera size={18} />} onClick={() => fileRef.current?.click()}>Take my photo</Btn>
              {tv && (
                <button type="button" onClick={() => setShowOnTv(!showOnTv)} style={{ display: 'flex', gap: 10, alignItems: 'center', background: 'transparent', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ width: 20, height: 20, border: `1.5px solid ${C.ch}`, background: showOnTv ? C.ch : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>{showOnTv && <Check size={14} color={C.wh} />}</span>
                  <Text size={13} lh={1.4}>{`Show my portrait on ${tv.tvName || 'the store TV'}`}</Text>
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {phase === 'painting' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 20, background: C.ch }}>
          {photo && <img src={photo} alt="" style={{ width: '100%', maxWidth: 360, opacity: 0.5, filter: 'blur(6px)' }} />}
          <Eyebrow color={C.or} size={12}>Painting</Eyebrow>
          <Display size={36} color={C.wh}>Painting you…</Display>
          <div style={{ width: 220, height: 4, background: '#3A3A36', overflow: 'hidden' }}><div style={{ width: '40%', height: '100%', background: C.or, animation: 'edt-sweep 1.4s ease-in-out infinite' }} /></div>
          {tv && showOnTv && <Data color={C.dune} size={11}>Look up at the screen</Data>}
        </div>
      )}

      {phase === 'done' && result && (
        <div style={{ flex: 1, padding: '20px 20px 28px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><Wordmark height={16} /><button type="button" aria-label="Start again" onClick={reset} style={{ background: 'transparent', border: 0, padding: 6, cursor: 'pointer' }}><X size={22} /></button></div>
          <div className="edt-in" style={{ padding: 8, background: C.wh, boxShadow: `0 0 0 1px ${C.line}` }}><img src={result} alt="Your portrait" style={{ width: '100%', display: 'block' }} /></div>
          {sentToTv && <div><Bar h={26}>Now on the store TV</Bar></div>}
          {error && <Text size={13} color={C.clay}>{error}</Text>}
          <Display size={36}>That’s you.</Display>
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Btn kind="dark" h={54} style={{ width: '100%' }} icon={<Download size={16} />} onClick={download}>Save to photos</Btn>
            <div style={{ display: 'flex', gap: 10 }}>
              <Btn kind="light" h={50} style={{ flex: 1 }} icon={<Share2 size={16} />} onClick={share}>Share</Btn>
              <Btn kind="light" h={50} style={{ flex: 1 }} icon={<RotateCcw size={16} />} onClick={reset}>Try again</Btn>
            </div>
          </div>
        </div>
      )}

      {phase === 'error' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16, padding: 20 }}>
          <Eyebrow color={C.or} size={12}>That one didn’t work</Eyebrow>
          <Display size={36}>Let’s try again.</Display>
          <Text size={14} color={C.clay}>{error}</Text>
          <Btn kind="dark" h={54} onClick={reset}>Try again</Btn>
        </div>
      )}
    </div>
  );
}
