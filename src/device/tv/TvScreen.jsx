// ============================================================
// Store TV — plays its loop (by schedule), and gets taken over by the
// store tablet: a product, a customer video, a SUKI routine, an anime
// portrait. Each takeover ends and the loop resumes where it left off.
// Priority: portrait > hair routine > product / video > loop.
// ============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { C, Stage, Badge, VTag, Eyebrow, Data, Display, Text, Bar, Tag, Img, QR, Halftone } from '../../ui/kit.jsx';
import { useLiveOffers, applyOffers, bannerOf } from '../../lib/offers.js';
import { withTvDefaults, loopVideos, featureActive, inWindow, formatPrice, sized } from '../../lib/displayDefaults.js';
import { syncCache } from '../../lib/mediaCache.js';
import { Clip, creditOf } from '../media.jsx';
import { resolveAppearance } from '../../lib/appearance.js';

const PORTRAIT_MS = 14000;
const HAIR_MS = 22000;
const BOOTH_STATUS_TIMEOUT_MS = 90000;
const isPortraitVideo = (v) => (v?.w && v?.h ? v.h > v.w : v?.source === 'instagram');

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
        const vid = hero || p.videoIds.map((id) => library.find((v) => v.id === id)).find((v) => v && !isPortraitVideo(v)) || library.find((v) => v.id === p.videoIds[0]);
        setTake({ kind: 'product', product: p, video: vid || null, until: t + config.productSeconds * 1000, key: t });
        break;
      }
      case 'closeProduct': setTake((k) => (k?.kind === 'product' ? null : k)); break;
      case 'playVideo': {
        const v = library.find((x) => x.id === c.videoId);
        if (v && on.videos) setTake({ kind: 'video', video: v, product: productById.get(v.productIds[0]) || null, until: t + 5 * 60000, key: t });
        break;
      }
      case 'stopVideo': setTake((k) => (k?.kind === 'video' ? null : k)); break;
      case 'hairRoutine': if (on.hair && c.routine) setTake({ kind: 'hair', routine: c.routine, until: t + HAIR_MS, key: t }); break;
      case 'boothStatus': setBooth({ state: c.state || 'idle', at: t }); break;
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

  return (
    <Stage w={1920} h={1080} bg={C.ch}>
      {/* the loop stays mounted (paused) under takeovers so it resumes in place */}
      {current && (
        <LoopFrame key={`${current.id}-${idx}`} video={current} videos={videos} idx={idx} product={productById.get(current.productIds[0])}
          playing={view === 'loop' && !paused} visible={view === 'loop'} config={config} featured={featureActive(config.feature)} onEnded={videos.length > 1 ? nextVideo : undefined} />
      )}
      {view === 'loop' && !current && <EmptyLoop />}
      {view === 'product' && <ProductTakeover key={take.key} take={take} config={config} look={look} banner={banner} onDone={() => setTake(null)} />}
      {view === 'video' && <VideoTakeover key={take.key} take={take} config={config} onDone={() => setTake(null)} />}
      {view === 'hair' && <HairTakeover key={take.key} routine={take.routine} look={look} />}
      {view === 'booth' && <BoothIdle portraits={portraits} boothUrl={config.boothQr ? bundle.boothUrl : null} now={now} look={look} />}
      {view === 'painting' && <Painting state={booth.state} />}
      {view === 'portrait' && <PortraitReveal key={fresh.portrait.id} portrait={fresh.portrait} />}
      {view === 'standby' && <Standby until={config.standby?.to} />}
      {config.badge && !['standby', 'booth', 'painting'].includes(view) && (
        <div style={{ position: 'absolute', top: 56, right: 56, pointerEvents: 'none' }}><Badge height={150} /></div>
      )}
    </Stage>
  );
}

// ---------- V01 / V03 loop ----------
function LoopFrame({ video, videos, idx, product, playing, visible, config, featured, onEnded }) {
  const portrait = isPortraitVideo(video);
  const n = videos.length;
  const name = product?.title?.replace(/\s+[-–|].*$/, '');
  if (portrait) {
    const side = (k) => videos[(idx + k + n) % n];
    return (
      <div style={{ position: 'absolute', inset: 0, visibility: visible ? 'visible' : 'hidden' }}>
        <div style={{ position: 'absolute', left: 96, top: 166, width: 380, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 24 }}>
          <Eyebrow color={C.or} size={18}>{featured ? 'Featured today' : 'From people who own it'}</Eyebrow>
          <Display size={name && name.length > 10 ? 64 : 88} color={C.wh}>{name || 'Real homes, real people.'}</Display>
          {video.credit && <Text size={24} color={C.dune} lh={1.4}>{video.credit}</Text>}
          {product && <div><Tag cat={product.category} h={34}>{name.split(' ')[0]}</Tag></div>}
        </div>
        <div style={{ position: 'absolute', right: 96, top: 166, display: 'flex', gap: 16, alignItems: 'center' }}>
          {n > 2 && <SideReel video={side(-1)} />}
          <Clip url={video.url} poster={video.thumb} playing={playing} muted={config.muted} volume={config.volume} onEnded={onEnded} loop={!onEnded} style={{ width: 420, height: 747 }} />
          {n > 1 && <SideReel video={side(1)} />}
        </div>
        <div style={{ position: 'absolute', left: 96, bottom: 166 }}><Progress n={Math.min(n, 9)} at={idx % Math.min(n, 9)} /></div>
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', inset: 0, visibility: visible ? 'visible' : 'hidden' }}>
      <Clip url={video.url} poster={video.thumb} playing={playing} muted={config.muted} volume={config.volume} onEnded={onEnded} loop={!onEnded} style={{ position: 'absolute', inset: 0 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to right, rgba(19,19,19,.78) 0%, rgba(19,19,19,.25) 42%, rgba(19,19,19,0) 60%)' }} />
      <div style={{ position: 'absolute', left: 0, top: 96 }}><VTag height={260} /></div>
      <div style={{ position: 'absolute', left: 120, bottom: 96, display: 'flex', flexDirection: 'column', gap: 22, maxWidth: 900 }}>
        {product && <Eyebrow color={C.or} size={18}>{[name, product.tagline].filter(Boolean).join(' · ')}</Eyebrow>}
        <Display size={112} color={C.wh}>{name || video.name}</Display>
        {product?.price ? <Text size={30} color={C.dune} lh={1}>{formatPrice(product.price)}</Text> : null}
        {n > 1 && <Progress n={Math.min(n, 9)} at={idx % Math.min(n, 9)} />}
      </div>
    </div>
  );
}
function SideReel({ video }) {
  return <div style={{ width: 420, height: 747, position: 'relative', opacity: 0.4 }}>{video.thumb ? <Img src={video.thumb} style={{ position: 'absolute', inset: 0, background: '#000' }} /> : <video src={`${video.url}#t=0.5`} muted preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</div>;
}
function Progress({ n, at }) {
  return <div style={{ display: 'flex', gap: 8 }}>{Array.from({ length: n }, (_, i) => <span key={i} style={{ width: i === at ? 56 : 18, height: 4, background: i === at ? C.wh : '#55554F', transition: 'width .4s' }} />)}</div>;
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

// ---------- V02 product takeover ----------
function ProductTakeover({ take, config, look, banner, onDone }) {
  const p = take.product; const v = take.video;
  const name = p.title.replace(/\s+[-–|].*$/, '');
  return (
    <div className="edt-fade" style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 1200, background: C.star }}>
        {v && !isPortraitVideo(v) && <Clip url={v.url} poster={v.thumb} playing muted={config.muted} volume={config.volume} onEnded={onDone} style={{ position: 'absolute', inset: 0, background: '#000' }} />}
        {(!v || isPortraitVideo(v)) && <Img src={sized(p.image, 1600)} fit="contain" style={{ position: 'absolute', top: 80, bottom: 80, right: 60, left: v ? 620 : 80, background: 'transparent', animation: 'edt-reveal 1s ease' }} />}
        {v && isPortraitVideo(v) && <Clip url={v.url} poster={v.thumb} playing muted={config.muted} volume={config.volume} onEnded={onDone} style={{ position: 'absolute', left: 96, top: 108, width: 486, height: 864 }} />}
      </div>
      <div style={{ position: 'absolute', left: 1200, right: 0, top: 0, bottom: 0, background: C.ch, padding: '96px 80px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 140 }}><Tag cat={p.category} h={34}>{name.split(' ')[0]}</Tag><Data color={C.dune} size={14}>Opened at the counter</Data></div>
        <Display size={name.length > 18 ? 76 : 104} color={C.wh}>{name}</Display>
        {p.tagline && <Text size={26} color={C.dune} lh={1.35}>{p.tagline}</Text>}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 'auto' }}>
          <Text size={48} weight={300} color={C.wh} lh={1}>{formatPrice(p.price)}</Text>
          {p.compareAt > p.price && <Text size={24} color={C.muteD} lh={1} style={{ textDecoration: 'line-through' }}>{formatPrice(p.compareAt)}</Text>}
        </div>
        {p.offerLabel ? <Bar h={44}>{p.offerLabel}</Bar> : banner ? <Bar h={44}>{[banner.title, banner.text].filter(Boolean).join(' · ')}</Bar> : look.texts.tvCta && <Bar h={44}>{look.texts.tvCta}</Bar>}
      </div>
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
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, background: C.or }} />
      <div style={{ position: 'absolute', left: 96, top: 96 }}><Bar h={52}>Just painted</Bar></div>
      <div style={{ position: 'absolute', left: 96, bottom: 96 }}><Data color={C.wh} size={16}>Painted at the counter</Data></div>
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
