// ============================================================
// Store TV — plays its loop (by schedule), and gets taken over by the
// store tablet: a product, a customer video, a SUKI routine, an anime
// portrait. Each takeover ends and the loop resumes where it left off.
// Priority: portrait > hair routine > product / video > loop.
// ============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { C, Stage, Badge, VTag, Eyebrow, Data, Display, Text, Bar, Tag, Img, QR, Halftone, accentOf } from '../../ui/kit.jsx';
import { useLiveOffers, applyOffers, bannerOf } from '../../lib/offers.js';
import { withTvDefaults, loopVideos, featureActive, inWindow, formatPrice, sized, isPortraitVideo } from '../../lib/displayDefaults.js';
import { syncCache } from '../../lib/mediaCache.js';
import { Clip, ScreenVideo, creditOf } from '../media.jsx';
import { resolveAppearance } from '../../lib/appearance.js';

const PORTRAIT_MS = 60000; // a new portrait stays a minute unless something new is chosen on the tablet
const HAIR_MS = 22000;
const BOOTH_STATUS_TIMEOUT_MS = 90000;

export default function TvScreen({ bundle, bus, reportStatus, setBusy }) {
  const config = withTvDefaults(bundle.config);
  const library = bundle.library || [];
  const live = useLiveOffers(bundle.offers);
  const products = useMemo(() => applyOffers(bundle.products || [], live), [bundle.products, live]);
  const banner = bannerOf(live);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const look = bundle.appearance || resolveAppearance({}, {}, bundle.device?.store?.name);

  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  // ---------- which loop, by schedule ----------
  const date = new Date(now);
  const slot = config.schedule.find((s) => s?.from && s?.to && inWindow(s.from, s.to, date));
  const loopId = slot ? slot.loopId : config.loopId;
  const loop = useMemo(() => loopVideos({ loopId, feature: config.feature, loops: bundle.loops, library }), [loopId, config.feature, bundle.loops, library]);
  const standbyNow = config.mode === 'standby' || (config.standby?.on && inWindow(config.standby.from, config.standby.to, date));

  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const videos = loop.videos;
  const current = videos.length ? videos[idx % videos.length] : null;
  useEffect(() => { setIdx(0); }, [loop.name, videos.length]);

  // ---------- takeovers ----------
  const [take, setTake] = useState(null); // { kind: 'product'|'video'|'hair', ..., until }
  const [booth, setBooth] = useState({ state: 'idle', at: 0 });
  const [portraits, setPortraits] = useState(bundle.portraits || []);
  const [fresh, setFresh] = useState(null); // { portrait, until }

  useEffect(() => {
    setPortraits((cur) => {
      const map = new Map([...(bundle.portraits || []), ...cur].map((p) => [p.id, p]));
      return [...map.values()].sort((a, b) => a.ts - b.ts).slice(-40);
    });
  }, [bundle.portraits]);

  const on = config.takeovers;
  const handle = useCallback((c) => {
    const t = Date.now();
    switch (c.type) {
      case 'showProduct': {
        const p = productById.get(c.productId);
        if (!p || !on.product) return;
        const hero = p.video ? library.find((v) => v.id === p.video.id) || { ...p.video, productIds: [p.id] } : null;
        const vid = hero || p.videoIds.map((id) => library.find((v) => v.id === id)).find(Boolean);
        // a product's video plays to the end, even when it's longer than the takeover time
        const secs = Math.max(config.productSeconds, vid?.duration ? Math.ceil(vid.duration) + 2 : 0);
        setTake({ kind: 'product', product: p, video: vid || null, until: t + secs * 1000, key: t });
        setFresh(null); // something new chosen on the tablet replaces the portrait
        break;
      }
      case 'closeProduct': setTake((k) => (k?.kind === 'product' ? null : k)); break;
      case 'playVideo': {
        const v = library.find((x) => x.id === c.videoId);
        if (v && on.videos) setTake({ kind: 'video', video: v, product: productById.get(v.productIds[0]) || null, until: t + 5 * 60000, key: t });
        setFresh(null); // something new chosen on the tablet replaces the portrait
        break;
      }
      case 'stopVideo': setTake((k) => (k?.kind === 'video' ? null : k)); break;
      case 'hairRoutine': if (on.hair && c.routine) { setTake({ kind: 'hair', routine: c.routine, until: t + HAIR_MS, key: t }); setFresh(null); } break;
      case 'boothStatus': setBooth({ state: c.state || 'idle', at: t }); if (c.state && c.state !== 'idle') setFresh(null); break;
      case 'portrait': {
        const p = { id: c.id, url: c.url, ts: c.ts || t };
        setPortraits((cur) => (cur.some((x) => x.id === p.id) ? cur : [...cur, p].slice(-40)));
        setBooth({ state: 'idle', at: t });
        if (on.portrait || config.mode === 'booth') setFresh({ portrait: p, until: t + PORTRAIT_MS });
        break;
      }
      case 'next': setTake(null); setIdx((i) => i + 1); setPaused(false); break;
      case 'prev': setTake(null); setIdx((i) => Math.max(0, i - 1)); setPaused(false); break;
      case 'pause': setPaused(true); break;
      case 'play': setPaused(false); break;
      default: break;
    }
  }, [productById, library, on, config.productSeconds, config.mode]);

  useEffect(() => {
    const fn = (e) => handle(e.detail || {});
    bus.addEventListener('cmd', fn);
    return () => bus.removeEventListener('cmd', fn);
  }, [bus, handle]);

  useEffect(() => { if (take && now > take.until) setTake(null); }, [now, take]);
  useEffect(() => { if (fresh && now > fresh.until) setFresh(null); }, [now, fresh]);

  const boothBusy = booth.state !== 'idle' && now - booth.at < BOOTH_STATUS_TIMEOUT_MS && (on.portrait || config.mode === 'booth');

  // ---------- what's on screen ----------
  let view = 'loop';
  if (standbyNow) view = 'standby';
  else if (boothBusy) view = 'painting';
  else if (fresh) view = 'portrait';
  else if (take) view = take.kind;
  else if (config.mode === 'booth') view = 'booth';

  // ---------- save media on the TV ----------
  useEffect(() => {
    const urls = [
      ...videos.slice(0, 30).map((v) => v.url),
      ...products.flatMap((p) => [sized(p.image, 1600), library.find((v) => v.id === p.videoIds[0])?.url]),
    ];
    syncCache(urls.filter(Boolean));
  }, [videos, products, library]);

  useEffect(() => {
    setBusy(view !== 'loop' && view !== 'standby' && view !== 'booth');
    reportStatus({ view, loop: loop.name, nowPlaying: view === 'loop' ? current?.name : view === 'product' ? take?.product?.title : view, portraits: portraits.length });
  }, [view, loop.name, current, take, portraits.length, reportStatus, setBusy]);

  const nextVideo = useCallback(() => setIdx((i) => i + 1), []);

  // What the TV shows between takeovers (Stores & screens → TV → What it shows → Style).
  const withPic = products.filter((p) => p.cutout || p.image);
  const offerOn = products.find((p) => p.offerLabel);
  let idle = config.idleStyle || 'videoCard';
  if (idle === 'products' && !withPic.length) idle = 'videoCard';
  if (idle === 'offer' && !offerOn && !banner) idle = 'videoCard';
  const videoIdle = idle === 'video' || idle === 'videoCard';

  return (
    <Stage w={1920} h={1080} bg={C.ch}>
      {/* the loop stays mounted (paused) under takeovers so it resumes in place */}
      {videoIdle && current && (
        <LoopFrame key={`${current.id}-${idx}`} video={current} product={idle === 'videoCard' ? productById.get(current.productIds[0]) : null}
          playing={view === 'loop' && !paused} visible={view === 'loop'} config={config} onEnded={videos.length > 1 ? nextVideo : undefined} />
      )}
      {view === 'loop' && videoIdle && !current && <EmptyLoop />}
      {view === 'loop' && idle === 'still' && <IdleStill look={look} banner={banner} />}
      {view === 'loop' && idle === 'products' && <IdleProducts products={withPic} paused={paused} />}
      {view === 'loop' && idle === 'offer' && <IdleOffer product={offerOn} banner={banner} />}
      {view === 'product' && <ProductTakeover key={take.key} take={take} config={config} onDone={() => setTake(null)} />}
      {view === 'video' && <VideoTakeover key={take.key} take={take} config={config} onDone={() => setTake(null)} />}
      {view === 'hair' && <HairTakeover key={take.key} routine={take.routine} look={look} />}
      {view === 'booth' && <BoothIdle portraits={portraits} boothUrl={config.boothQr ? bundle.boothUrl : null} now={now} look={look} />}
      {view === 'painting' && <Painting state={booth.state} />}
      {view === 'portrait' && <PortraitReveal key={fresh.portrait.id} portrait={fresh.portrait} />}
      {view === 'standby' && <Standby until={config.standby?.to} />}
      {config.badge && ['video', 'hair'].includes(view) && (
        <div style={{ position: 'absolute', top: 56, right: 56, pointerEvents: 'none' }}><Badge height={150} /></div>
      )}
    </Stage>
  );
}

// ---------- V01 / V03 loop ----------
function LoopFrame({ video, product, playing, visible, config, onEnded }) {
  return (
    <div style={{ position: 'absolute', inset: 0, visibility: visible ? 'visible' : 'hidden' }}>
      <ScreenVideo video={video} playing={playing} visible={visible} muted={config.muted} volume={config.volume} onEnded={onEnded} loop={!onEnded} />
      {product && <ProductCard product={product} />}
    </div>
  );
}

// Small card, bottom left: the product in the video, its name and one line.
function ProductCard({ product: p }) {
  const name = String(p.title || '').replace(/\s+[-–|].*$/, '');
  const line = p.tagline || (p.bullets || [])[0] || '';
  return (
    <div className="edt-fade" style={{ position: 'absolute', left: 64, bottom: 64, display: 'flex', alignItems: 'stretch', maxWidth: 820, background: 'rgba(19,19,19,.88)' }}>
      <div style={{ width: 8, flex: 'none', background: accentOf(p.category) }} />
      <div style={{ width: 144, height: 144, flex: 'none', position: 'relative', background: C.star }}>
        <Img src={p.cutout || sized(p.image, 400)} fit="contain" style={{ position: 'absolute', inset: p.cutout ? 12 : 0, background: 'transparent' }} />
      </div>
      <div style={{ padding: '0 40px 0 28px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8, minWidth: 0 }}>
        <Display size={48} color={C.wh}>{name}</Display>
        {line && <Text size={22} color={C.dune} lh={1.3} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{line}</Text>}
      </div>
    </div>
  );
}

// ---------- other idle styles ----------
const shortName = (p) => String(p?.title || '').replace(/\s+[-–|].*$/, '');
function useCycle(n, ms, paused) {
  const [i, setI] = useState(0);
  useEffect(() => { if (n < 2 || paused) return undefined; const t = setInterval(() => setI((x) => (x + 1) % n), ms); return () => clearInterval(t); }, [n, ms, paused]);
  return n ? i % n : 0;
}

// A still picture (Look & text → Attract wallpaper) with the headline.
function IdleStill({ look, banner }) {
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <Img src={look.wallpapers.attract} style={{ position: 'absolute', inset: 0 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(19,19,19,.85) 0%, rgba(19,19,19,.1) 55%, rgba(19,19,19,0) 75%)' }} />
      <div style={{ position: 'absolute', left: 96, right: 96, bottom: 88, display: 'flex', flexDirection: 'column', gap: 24 }}>
        {banner && <Data color={C.or} size={20}>{[banner.title, banner.text].filter(Boolean).join(' · ')}</Data>}
        <Display size={128} color={C.wh} style={{ whiteSpace: 'pre-line', lineHeight: 0.95 }}>{look.texts.attractHeadline}</Display>
      </div>
    </div>
  );
}

// One product at a time, on white, with name, line and price.
function IdleProducts({ products, paused }) {
  const i = useCycle(products.length, 8000, paused);
  const p = products[i];
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.wh }}>
      <div key={p.id} className="edt-in" style={{ position: 'absolute', right: 96, top: 90, bottom: 90, width: 960 }}>
        <Img src={p.cutout || sized(p.image, 1600)} fit="contain" pos="center bottom" style={{ position: 'absolute', inset: 0, background: 'transparent' }} />
      </div>
      <div key={`t${p.id}`} className="edt-in" style={{ position: 'absolute', left: 120, top: 300, width: 760, display: 'flex', flexDirection: 'column', gap: 28 }}>
        <Display size={shortName(p).length > 12 ? 120 : 180} style={{ lineHeight: 0.9 }}>{shortName(p)}</Display>
        {p.tagline && <Text size={40} color={C.clay} lh={1.25}>{p.tagline}</Text>}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, flexWrap: 'wrap' }}>
          <Text size={60} lh={1}>{formatPrice(p.price)}</Text>
          {p.compareAt > p.price && <Text size={34} color={C.clay} style={{ textDecoration: 'line-through' }}>{formatPrice(p.compareAt)}</Text>}
          {p.offerLabel && <Data color={C.wh} size={20} style={{ background: C.or, padding: '8px 14px' }}>{p.offerLabel}</Data>}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 120, bottom: 80, display: 'flex', gap: 10 }}>
        {products.slice(0, 10).map((x, k) => <span key={x.id} style={{ width: k === i ? 56 : 18, height: 5, background: k === i ? C.ch : C.line, transition: 'width .3s' }} />)}
      </div>
    </div>
  );
}

// The running offer as a poster, with a countdown when it has an end time.
function IdleOffer({ product: p, banner }) {
  const end = Date.parse(p ? p.offerEndsAt : banner?.endsAt);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!Number.isFinite(end)) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [end]);
  const left = Number.isFinite(end) ? Math.max(0, end - now) : null;
  const two = (n) => String(n).padStart(2, '0');
  const parts = left == null ? null : [[two(Math.floor(left / 864e5)), 'days'], [two(Math.floor((left % 864e5) / 36e5)), 'hrs'], [two(Math.floor((left % 36e5) / 6e4)), 'min'], [two(Math.floor((left % 6e4) / 1e3)), 'sec']];
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, background: C.or }}>
      {p && <div style={{ position: 'absolute', right: 80, top: 90, bottom: 90, width: 860 }}><Img src={p.cutout || sized(p.image, 1600)} fit="contain" style={{ position: 'absolute', inset: 0, background: 'transparent' }} /></div>}
      <div style={{ position: 'absolute', left: 120, top: 200, width: p ? 900 : 1600, display: 'flex', flexDirection: 'column', gap: 30 }}>
        <Data color={C.ch} size={22}>{p ? `${p.offerLabel} · in store` : (banner.title || 'In store')}</Data>
        <Display size={p ? 140 : 150} style={{ lineHeight: 0.92, whiteSpace: 'pre-line' }}>{p ? `${shortName(p)} at\n${formatPrice(p.price)}` : (banner.text || banner.title)}</Display>
        {p && p.compareAt > p.price && <Text size={40}><span style={{ textDecoration: 'line-through' }}>{formatPrice(p.compareAt)}</span>{` · save ${formatPrice(p.compareAt - p.price)}`}</Text>}
        {parts && (
          <div style={{ display: 'flex', gap: 16, marginTop: 10 }}>
            {parts.map(([v, u]) => (
              <div key={u} style={{ width: 150, height: 150, background: C.ch, color: C.wh, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                <span style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 300, fontSize: 72, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{v}</span>
                <Data color={C.dune} size={16}>{u}</Data>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyLoop() {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', paddingLeft: 160 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1100 }}>
        <Eyebrow color={C.dune} size={18}>No videos yet</Eyebrow>
        <Display size={96} color={C.wh}>Add videos in the dashboard.</Display>
        <Text size={28} color={C.dune}>Video library → Instagram, website or upload → add to a loop.</Text>
      </div>
    </div>
  );
}

// ---------- V02 product takeover: the product's video and nothing else ----------
function ProductTakeover({ take, config, onDone }) {
  const p = take.product; const v = take.video;
  if (v) return <div className="edt-fade" style={{ position: 'absolute', inset: 0 }}><ScreenVideo video={v} playing muted={config.muted} volume={config.volume} onEnded={onDone} /></div>;
  // No video for this product: just the product, large, on its own.
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, background: p.cutout ? C.wh : C.star }}>
      <Img src={p.cutout || sized(p.image, 1600)} fit="contain" style={{ position: 'absolute', inset: '96px 160px', background: 'transparent', animation: 'edt-reveal 1s ease' }} />
    </div>
  );
}

// ---------- customer video played from the tablet ----------
function VideoTakeover({ take, config, onDone }) {
  const v = take.video; const p = take.product;
  const name = p?.title?.replace(/\s+[-–|].*$/, '');
  const portrait = isPortraitVideo(v);
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, background: C.ch }}>
      {portrait ? (
        <>
          <div style={{ position: 'absolute', left: 120, top: 108, width: 760, display: 'flex', flexDirection: 'column', gap: 24 }}>
            <Eyebrow color={C.or} size={18}>Picked at the counter</Eyebrow>
            <Display size={96} color={C.wh}>{name || 'Watch'}</Display>
            {v.credit && <Text size={26} color={C.dune}>{creditOf(v)}</Text>}
            {p && <div><Tag cat={p.category} h={34}>{name.split(' ')[0]}</Tag></div>}
          </div>
          <Clip url={v.url} poster={v.thumb} playing muted={config.muted} volume={config.volume} onEnded={onDone} style={{ position: 'absolute', right: 240, top: 72, width: 527, height: 936 }} />
        </>
      ) : <Clip url={v.url} poster={v.thumb} playing muted={config.muted} volume={config.volume} onEnded={onDone} fit="contain" style={{ position: 'absolute', inset: 0 }} />}
    </div>
  );
}

// ---------- V04 hair routine ----------
function HairTakeover({ routine, look }) {
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <Img src={look.wallpapers.hair} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 820 }} />
      <Halftone color="#2A2A27" fade="right" style={{ left: 0, top: 0, bottom: 0, width: 1200 }} />
      <div style={{ position: 'absolute', left: 120, top: 108, bottom: 108, width: 940, display: 'flex', flexDirection: 'column', gap: 22 }}>
        <Eyebrow color={C.lime} size={18}>SUKI · Care-Dry test · just now</Eyebrow>
        <Display size={104} color={C.wh}>{routine.title?.replace(' + ', '\n+ ').split('\n').map((l) => <React.Fragment key={l}>{l}<br /></React.Fragment>)}</Display>
        {routine.profile && <Data color={C.dune} size={16}>{routine.profile}</Data>}
        <div style={{ borderBottom: `1px solid ${C.lineD}`, marginTop: 8 }}>
          {(routine.steps || []).slice(0, 5).map((s, i) => (
            <div key={s.k + s.v} style={{ display: 'flex', gap: 24, alignItems: 'baseline', padding: '18px 0', borderTop: `1px solid ${C.lineD}` }}>
              <Data color={C.lime} size={16}>{String(i + 1).padStart(2, '0')}</Data>
              <div><Text size={32} weight={300} color={C.wh} lh={1.15}>{s.v}</Text><Data color={C.dune} size={13}>{s.k}</Data></div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 'auto' }}><Bar bg={C.lime} h={48}>Find yours at the counter</Bar></div>
      </div>
    </div>
  );
}

// ---------- V05 booth idle ----------
export function BoothIdle({ portraits, boothUrl, now, look }) {
  const p = portraits.length ? portraits[Math.floor(now / 8000) % portraits.length] : null;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {p ? <img key={p.id} src={p.url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', animation: 'edt-reveal 1.1s ease' }} />
        : <Img src={look.wallpapers.booth} style={{ position: 'absolute', inset: 0 }} />}
      <div style={{ position: 'absolute', top: 56, right: 56 }}><Badge height={150} /></div>
      <div style={{ position: 'absolute', left: 0, bottom: 0, width: 880, background: C.star, padding: '64px 72px', boxSizing: 'border-box', display: 'flex', gap: 48, alignItems: 'center' }}>
        {boothUrl && <QR url={boothUrl} size={240} style={{ flex: 'none', padding: 6 }} />}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Eyebrow size={16}>Anime portrait</Eyebrow>
          <Display size={64} style={{ whiteSpace: 'pre-line' }}>{look.texts.boothHeadline}</Display>
          <Text size={22} color={C.clay} lh={1.35}>{boothUrl ? 'Scan with your phone, or use the counter tablet.' : 'Use the counter tablet.'}</Text>
        </div>
      </div>
    </div>
  );
}

function Painting({ state }) {
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0, background: C.star, display: 'flex', alignItems: 'center', paddingLeft: 160 }}>
      <Halftone color={C.or} style={{ right: -100, top: -100, width: 1100, height: 1300 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
        <Eyebrow color={C.or} size={20}>{state === 'countdown' ? 'Say cheese' : 'New portrait incoming'}</Eyebrow>
        <Display size={160}>{state === 'countdown' ? 'Smile.' : 'Painting…'}</Display>
        <div style={{ width: 520, height: 6, background: C.dune, overflow: 'hidden' }}><div style={{ width: '40%', height: '100%', background: C.or, animation: 'edt-sweep 1.4s ease-in-out infinite' }} /></div>
      </div>
    </div>
  );
}

// ---------- V06 portrait reveal ----------
function PortraitReveal({ portrait }) {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <img src={portrait.url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', animation: 'edt-reveal 1.2s cubic-bezier(.2,.7,.2,1)' }} />
    </div>
  );
}

// ---------- V07 standby ----------
function Standby({ until }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 40 }}>
      <Badge height={240} />
      {until && <Data color={C.dune} size={16}>{`Back at ${until}`}</Data>}
    </div>
  );
}
