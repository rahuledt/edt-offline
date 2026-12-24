// ============================================================
// Store tablet — attract loop → home → products / watch / SUKI hair
// test / anime portrait. Tapping a product or "Play on TV" drives the
// linked TV. Back to the attract loop after a quiet minute.
// ============================================================
import { fadeLight, lightsSupported } from '../../lib/lights.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, LayoutGrid, Monitor, MonitorOff, Clapperboard, ScanSearch, Thermometer } from 'lucide-react';
import { C, MONO, SANS, Wordmark, Badge, Eyebrow, Data, Display, Text, Bar, Tag, Dot, Img, KitStyle, accentOf } from '../../ui/kit.jsx';
import { withTabletDefaults, loopVideos, featureActive, sized, isPortraitVideo, formatPrice } from '../../lib/displayDefaults.js';
import { syncCache } from '../../lib/mediaCache.js';
import { Clip } from '../media.jsx';
import SingleHome from './SingleHome.jsx';
import { ProductGrid, ProductDetail, ProductVideos, Watch, ProductPicture, OfferLine } from './Products.jsx';
import HairTest from './HairTest.jsx';
import HeatTest from './HeatTest.jsx';
import Booth from './Booth.jsx';
import StaffPanel from './Staff.jsx';
import Attendance from './Attendance.jsx';
import { TopBar, usePortrait } from './chrome.jsx';
import { openWeb } from '../openWeb.js';
import { track, flush } from '../track.js';
import { useLiveOffers, applyOffers, bannerOf, codeOfferFor } from '../../lib/offers.js';
import Compare from './Compare.jsx';
import SendToPhone from './SendToPhone.jsx';
import { resolveAppearance } from '../../lib/appearance.js';

export default function TabletScreen({ bundle, reportStatus, setBusy, api, staffOpen, closeStaff, openStaff, refresh }) {
  const config = withTabletDefaults(bundle.config);
  const live = useLiveOffers(bundle.offers);
  const products = useMemo(() => applyOffers(bundle.products || [], live), [bundle.products, live]);
  const banner = bannerOf(live);
  const library = bundle.library || [];
  const tv = bundle.linkedTv;
  const store = bundle.device?.store;
  const m = config.modules;
  const look = bundle.appearance || resolveAppearance({}, {}, store?.name);

  // 'suki' = the SUKI Care home screen (shown wherever the menu would be).
  const sukiHome = config.startScreen === 'suki';
  // 'single' = one product, full screen, with the other EDT products in a strip.
  const singleHome = config.startScreen === 'single';
  const startView = config.startScreen && config.startScreen !== 'menu' && !sukiHome && !singleHome && m[config.startScreen] ? config.startScreen : 'home';
  const restView = config.welcome === false ? startView : 'attract';
  const [route, setRoute] = useState(() => ({ view: restView, rest: true }));
  const [webOpen, setWebOpen] = useState(false); // website page shown over the app
  const [toast, setToast] = useState('');
  const [busyFlow, setBusyFlow] = useState(false); // hair analysis / portrait painting
  const [team, setTeam] = useState(false); // promoter check-in screen
  const lastTouch = useRef(Date.now());
  const tvProductRef = useRef(null);

  const go = useCallback((view, extra = {}) => setRoute({ view, ...extra }), []);
  // Test hook: lets the screenshot checks open any screen directly.
  useEffect(() => { if (window.__edtTest) window.__edtGo = (view, extra) => setRoute({ view, ...(extra || {}) }); });
  const say = useCallback((t) => { setToast(t); setTimeout(() => setToast(''), 3500); }, []);

  // ---------- TV ----------
  const send = useCallback(async (cmd) => {
    if (!tv) return false;
    try { await api('command', { cmd }); return true; } catch (e) { say(e.message); return false; }
  }, [api, tv, say]);
  const showOnTv = useCallback((p) => {
    if (!config.sendToTv || !p) return;
    tvProductRef.current = p.id;
    send({ type: 'showProduct', productId: p.id });
  }, [config.sendToTv, send]);
  const clearTv = useCallback(() => {
    if (!tvProductRef.current) return;
    tvProductRef.current = null;
    send({ type: 'closeProduct' });
  }, [send]);
  const playOnTv = useCallback(async (video) => {
    if (!tv) { say('No TV is linked to this tablet'); return; }
    if (await send({ type: 'playVideo', videoId: video.id })) say(`Playing on ${tv.name}`);
  }, [tv, send, say]);

  // ---------- idle → attract ----------
  useEffect(() => {
    const touch = () => { lastTouch.current = Date.now(); };
    window.addEventListener('pointerdown', touch, true);
    const t = setInterval(() => {
      if (busyFlow || staffOpen || team || webOpen) { lastTouch.current = Date.now(); return; }
      if (!route.rest && Date.now() - lastTouch.current > config.idleSeconds * 1000) {
        clearTv(); setRoute({ view: restView, rest: true });
      }
    }, 2000);
    return () => { window.removeEventListener('pointerdown', touch, true); clearInterval(t); };
  }, [route.rest, restView, config.idleSeconds, busyFlow, staffOpen, team, webOpen, clearTv]);

  // A tap that changes the screen must not also land on the new screen
  // (a "ghost" tap on whatever sits under the finger) — ignore taps for a moment.
  const navAt = useRef(0);
  useEffect(() => { navAt.current = Date.now(); }, [route]);
  useEffect(() => {
    const block = (e) => { if (Date.now() - navAt.current < 400) { e.preventDefault(); e.stopPropagation(); } };
    window.addEventListener('click', block, true);
    return () => window.removeEventListener('click', block, true);
  }, []);

  // Welcome screen switched off (or on) from the dashboard while the tablet sits idle.
  useEffect(() => { setRoute((r) => (r.rest || r.view === 'attract' ? { view: restView, rest: true } : r)); }, [restView]);

  const showWeb = useCallback((p) => {
    if (!p?.handle) return;
    const shop = bundle.shopUrl || 'https://edtworld.com';
    setWebOpen(true); track('web', { productId: p.id });
    openWeb(`${shop}/products/${p.handle}`, p.title, config.idleSeconds, () => { setWebOpen(false); lastTouch.current = Date.now(); });
  }, [bundle.shopUrl, config.idleSeconds]);

  useEffect(() => {
    reportStatus({ view: route.view, product: route.product?.title || null, linkedTv: tv?.name || null });
    setBusy(busyFlow || route.view === 'hair' || route.view === 'booth' || route.view === 'heat');
  }, [route, tv, busyFlow, reportStatus, setBusy]);

  // ---------- attract loop ----------
  const attract = useMemo(() => loopVideos({ loopId: config.attractLoopId, feature: config.feature, loops: bundle.loops, library }), [config.attractLoopId, config.feature, bundle.loops, library]);
  // Reels: every vertical video, only for the products picked for this tablet.
  const reelKey = JSON.stringify(config.reelProductIds || []);
  const reels = useMemo(() => {
    const ids = config.reelProductIds || [];
    return library.filter((v) => isPortraitVideo(v) && (!ids.length || (v.productIds || []).some((id) => ids.includes(id))));
  }, [library, reelKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The app holds the screen the way this tablet is mounted.
  useEffect(() => { try { window.EDTApp?.setOrientation?.(config.orientation || 'auto'); } catch { /* older app */ } }, [config.orientation]);
  // Screen brightness set from the dashboard (the app only; a browser can't change it).
  useEffect(() => { try { window.EDTApp?.setBrightness?.(config.screenBrightness == null ? -1 : Number(config.screenBrightness)); } catch { /* older app */ } }, [config.screenBrightness]);

  // Save the attract videos + product images on the tablet.
  useEffect(() => {
    syncCache([...attract.videos.slice(0, 12).map((v) => v.url), ...products.map((p) => sized(p.image, 720))].filter(Boolean));
  }, [attract.videos, products]);

  const productById = useMemo(() => new Map(applyOffers(bundle.allProducts || bundle.products || [], live).map((p) => [p.id, p])), [bundle.allProducts, bundle.products, live]);
  // Bluetooth lights under the products: the open product's light glows up, the rest stay dim.
  // A product counts as open on its page, its compare screen and its videos.
  const litId = ['product', 'compare', 'videos'].includes(route.view) ? route.product?.id || null : null;
  const lightsKey = JSON.stringify([config.lights, config.lightDefault, config.lightIdle, config.lightActive]);
  useEffect(() => {
    const list = (config.lights || []).filter((l) => l.address && l.productId);
    // Let go of anything that isn't a saved light (e.g. devices tried from the dashboard).
    const keep = () => { try { window.EDTApp?.bleKeep?.((config.lights || []).map((l) => l.address).join(',')); } catch { /* older app */ } };
    keep(); const t = setTimeout(keep, 30000);
    if (!list.length || !lightsSupported()) return () => clearTimeout(t);
    const idle = config.lightIdle ?? 10;
    const resting = config.lightDefault ?? idle; // nothing open: every light at the default level
    for (const l of list) fadeLight(l, !litId ? resting : l.productId === litId ? (config.lightActive ?? 100) : idle);
    return () => clearTimeout(t);
  }, [litId, lightsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const openProduct = (p) => { showOnTv(p); track('product', { productId: p.id }); go('product', { product: productById.get(p.id) || p }); };

  // Insights: a visit starts with the first touch after the welcome/start
  // screen and ends when the tablet goes back to it.
  const visitStart = useRef(null);
  useEffect(() => {
    if (!route.rest && !visitStart.current) visitStart.current = Date.now();
    if (route.rest && visitStart.current) {
      const secs = Math.round((Date.now() - visitStart.current) / 1000 - config.idleSeconds);
      visitStart.current = null;
      if (secs > 2) { track('session', { value: secs }); flush(); }
    }
  }, [route.rest, config.idleSeconds]);

  const [phoneFor, setPhoneFor] = useState(null); // product for "send to my phone"
  const sendToPhone = (p) => { track('send_phone', { productId: p.id }); setPhoneFor(p); };
  const featured = featureActive(config.feature) ? productById.get(config.feature.productId) : null;
  const singleProduct = singleHome ? (productById.get(config.singleProductId) || products[0] || null) : null;

  // Hidden team check-in: long-press the EDT logo (top-left) for 2 s.
  // Hidden staff panel: hold the top-right corner for 3 s.
  const holdT = useRef(null);
  const holdShow = useRef(null);
  const [holding, setHolding] = useState(null); // { kind, ms } while a corner is being held
  const holdUp = () => { clearTimeout(holdT.current); clearTimeout(holdShow.current); setHolding(null); };
  const holdDown = (e) => {
    holdUp();
    if (team || staffOpen) return;
    const begin = (kind, ms, fn) => {
      holdT.current = setTimeout(() => { setHolding(null); fn(); }, ms);
      // The hint appears after a moment, so a normal tap never flashes it.
      holdShow.current = setTimeout(() => setHolding({ kind, ms: ms - 350 }), 350);
    };
    if (e.clientX < 180 && e.clientY < 80) begin('team', 2000, () => setTeam(true));
    else if (e.clientX > window.innerWidth - 160 && e.clientY < 80) begin('staff', 3000, openStaff);
  };
  const ctx = { showWeb, sendToPhone, live, banner, products, library, productById, tv, go, openProduct, showOnTv, clearTv, playOnTv, say, config, store, look };

  let body;
  switch (route.view) {
    case 'attract': body = <Attract style={config.welcomeStyle} reels={reels} products={products} videos={attract.videos} productById={productById} featured={featured} look={look} banner={banner} onTouch={() => go(startView)} />; break;
    case 'compare': body = <Compare {...ctx} product={route.product} picks={route.picks} />; break;
    case 'products': body = <ProductGrid {...ctx} category={route.category || 'all'} />; break;
    case 'product': body = <ProductDetail {...ctx} product={route.product} tab={route.tab} />; break;
    case 'videos': body = <ProductVideos {...ctx} product={route.product} start={route.video} />; break;
    case 'watch': body = <Watch {...ctx} filter={route.filter || 'all'} start={route.video} />; break;
    case 'hair': body = <HairTest {...ctx} api={api} setBusyFlow={setBusyFlow} />; break;
    case 'booth': body = <Booth {...ctx} api={api} setBusyFlow={setBusyFlow} />; break;
    case 'heat': body = <HeatTest {...ctx} api={api} setBusyFlow={setBusyFlow} />; break;
    default: body = singleHome && singleProduct ? <SingleHome {...ctx} modules={m} product={singleProduct} others={[...productById.values()].filter((x) => x.id !== singleProduct.id)} picture={config.singlePicture || ''} />
      : sukiHome ? <SukiHome {...ctx} modules={m} /> : <Home {...ctx} modules={m} featured={featured} />;
  }

  return (
    <div onPointerDownCapture={holdDown} onPointerUpCapture={holdUp} onPointerCancelCapture={holdUp} style={{ position: 'absolute', inset: 0, background: C.wh, color: C.ch, overflow: 'hidden' }}>
      <KitStyle />
      <div key={route.view + (route.product?.id || '')} className="edt-fade" style={{ position: 'absolute', inset: 0 }}>{body}</div>
      {phoneFor && <SendToPhone product={phoneFor} offer={codeOfferFor(phoneFor, live)} api={api} store={store} whatsapp={Boolean(bundle.whatsapp)} onClose={() => setPhoneFor(null)} />}
      {holding && <HoldHint kind={holding.kind} ms={holding.ms} />}
      {team && <Attendance api={api} onClose={() => setTeam(false)} />}
      {staffOpen && <StaffPanel bundle={bundle} api={api} onClose={closeStaff} refresh={refresh} say={say} />}
      {toast && (
        <div className="edt-in" style={{ position: 'absolute', left: '50%', bottom: 28, transform: 'translateX(-50%)', zIndex: 60, background: C.ch, color: C.wh, padding: '14px 20px', ...MONO, fontSize: 13, textTransform: 'uppercase' }}>{toast}</div>
      )}
    </div>
  );
}

// ---------- attract loop (T01) ----------
// The welcome screen, in the style picked for this tablet (Stores & screens → tablet → Welcome screen).
export function Attract({ style = 'video', products = [], reels = [], ...rest }) {
  const withPic = products.filter((p) => p.cutout || p.image);
  const upright = usePortrait();
  if (style === 'reels' && reels.length) return <AttractReels reels={reels} {...rest} />;
  // An upright screen plays one video at a time, full screen, sliding up to the
  // next when it ends (vertical videos first).
  // The chosen loop decides what plays (Reels uses its own pick of products).
  if (upright && (style === 'video' || style === 'videoCard' || style === 'reels')) {
    const vids = rest.videos || [];
    const tall = vids.filter(isPortraitVideo);
    const list = style === 'reels' && reels.length ? reels : (tall.length ? tall : vids);
    if (list.length) return <AttractReels reels={list} {...rest} />;
  }
  const offerOn = products.find((p) => p.offerLabel);
  if (style === 'products' && withPic.length) return <AttractProducts products={withPic} {...rest} />;
  if (style === 'offer' && (offerOn || rest.banner)) return <AttractOffer product={offerOn} {...rest} />;
  if (style === 'still') return <AttractStill {...rest} />;
  if (style === 'videoCard' && rest.videos.length) return <AttractVideoCard {...rest} />;
  return <AttractVideo {...rest} />;
}

const TouchCta = ({ look, dark = true }) => (
  <span style={{ ...MONO, display: 'inline-flex', alignItems: 'center', gap: 10, height: 48, padding: '0 18px', background: dark ? C.or : C.ch, color: dark ? C.ch : C.wh, fontSize: 14, fontWeight: 500, textTransform: 'uppercase' }}>
    {look.texts.attractCta}<ArrowRight size={18} strokeWidth={1.5} />
  </span>
);
const Dashes = ({ n, at, dark = true }) => (
  <div style={{ display: 'flex', gap: 6 }}>
    {Array.from({ length: Math.min(n, 8) }, (_, k) => <span key={k} style={{ width: k === at % Math.min(n, 8) ? 28 : 10, height: 3, background: k === at % Math.min(n, 8) ? (dark ? C.wh : C.ch) : (dark ? '#5A5A54' : C.line), transition: 'width .3s' }} />)}
  </div>
);
function useCycle(n, ms) {
  const [i, setI] = useState(0);
  useEffect(() => { if (n < 2) return undefined; const t = setInterval(() => setI((x) => (x + 1) % n), ms); return () => clearInterval(t); }, [n, ms]);
  return n ? i % n : 0;
}

// 6 · Reels: customers' vertical videos, one at a time, full screen. Made for a
// tablet mounted upright; on a horizontal tablet the reel sits in the middle.
function AttractReels({ reels, productById, look, onTouch }) {
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState(null); // the reel sliding out
  const v = reels[i % reels.length];
  const p = (v?.productIds || []).map((id) => productById.get(id)).find(Boolean);
  const next = () => { setPrev(i % reels.length); setI((x) => (x + 1) % reels.length); };
  useEffect(() => { if (prev === null) return undefined; const t = setTimeout(() => setPrev(null), 700); return () => clearTimeout(t); }, [prev]);
  const old = prev === null ? null : reels[prev];
  // A reel that never ends (or won't play) still moves on after a minute.
  useEffect(() => { const t = setTimeout(next, Math.max(15, Math.min(90, (v?.duration || 30) + 2)) * 1000); return () => clearTimeout(t); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  const portrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
  return (
    <div onClick={onTouch} style={{ position: 'absolute', inset: 0, background: '#000', cursor: 'pointer', overflow: 'hidden' }}>
      <style>{'@keyframes edt-reel-in { from { transform: translateY(100%) } to { transform: none } } @keyframes edt-reel-out { from { transform: none } to { transform: translateY(-100%) } }'}</style>
      {old && old.id !== v.id && (
        <div key={`out-${prev}`} style={{ position: 'absolute', inset: 0, animation: 'edt-reel-out .65s cubic-bezier(.4,0,.2,1) both' }}>
          {old.thumb && <Img src={old.thumb} fit={portrait ? 'cover' : 'contain'} style={{ position: 'absolute', inset: 0, background: '#000' }} />}
        </div>
      )}
      <div key={`in-${i}`} style={{ position: 'absolute', inset: 0, animation: prev !== null ? 'edt-reel-in .65s cubic-bezier(.4,0,.2,1) both' : 'none' }}>
        {v.thumb && <Img src={v.thumb} style={{ position: 'absolute', inset: -40, filter: 'blur(40px) brightness(.5)', transform: 'scale(1.1)' }} />}
        <Clip key={v.id} url={v.url} poster={v.thumb} muted playing loop={reels.length < 2} onEnded={reels.length > 1 ? next : undefined} fit={portrait ? 'cover' : 'contain'} style={{ position: 'absolute', inset: 0, background: 'transparent' }} />
      </div>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(19,19,19,.8) 0%, rgba(19,19,19,0) 35%), linear-gradient(to bottom, rgba(19,19,19,.5) 0%, rgba(19,19,19,0) 14%)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: 32, left: 32 }}><Wordmark height={20} color={C.wh} /></div>
      <div style={{ position: 'absolute', top: 30, right: 32 }}><Dashes n={reels.length} at={i} /></div>
      <div style={{ position: 'absolute', left: 32, right: 32, bottom: 36, display: 'flex', flexDirection: portrait ? 'column' : 'row', alignItems: portrait ? 'stretch' : 'flex-end', justifyContent: 'space-between', gap: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {v.credit && <Data color={C.dune} size={12}>{v.credit}</Data>}
          {p && (
            <div key={p.id} className="edt-fade" style={{ display: 'flex', alignItems: 'center', gap: 14, alignSelf: 'flex-start', background: 'rgba(19,19,19,.82)', padding: '10px 18px 10px 10px', maxWidth: '100%' }}>
              <div style={{ width: 64, height: 64, flex: 'none', position: 'relative', background: C.wh }}><Img src={p.cutout || sized(p.image, 200)} fit="contain" style={{ position: 'absolute', inset: 4, background: 'transparent' }} /></div>
              <div style={{ minWidth: 0 }}>
                <Text size={22} color={C.wh} lh={1.15}>{String(p.title || '').replace(/\s+[-–|].*$/, '')}</Text>
                <Data color={C.dune} size={11}>{[formatPrice(p.price), p.offerLabel].filter(Boolean).join(' · ')}</Data>
              </div>
            </div>
          )}
        </div>
        <div style={{ alignSelf: portrait ? 'stretch' : 'auto', display: 'flex' }}><TouchCta look={look} /></div>
      </div>
    </div>
  );
}

// 3 · A still picture (Look & text → Attract wallpaper), with the headline.
function AttractStill({ look, onTouch, banner, featured }) {
  return (
    <div onClick={onTouch} style={{ position: 'absolute', inset: 0, background: C.ch, cursor: 'pointer' }}>
      <Img src={look.wallpapers.attract} style={{ position: 'absolute', inset: 0 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(19,19,19,.9) 0%, rgba(19,19,19,.15) 50%, rgba(19,19,19,0) 70%)' }} />
      <div style={{ position: 'absolute', top: 32, left: 32 }}><Wordmark height={20} color={C.wh} /></div>
      <div style={{ position: 'absolute', left: 32, right: 32, bottom: 36, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 720 }}>
          {banner && <OfferBanner offer={banner} dark />}
          <Display size={64} color={C.wh} style={{ whiteSpace: 'pre-line' }}>{featured ? featured.title : look.texts.attractHeadline}</Display>
        </div>
        <TouchCta look={look} />
      </div>
    </div>
  );
}

// 2 · The video loop with a small card for the product in each video.
function AttractVideoCard({ videos, productById, look, onTouch }) {
  const i = useCycle(videos.length, 15000);
  const v = videos[i];
  const p = (v?.productIds || []).map((id) => productById.get(id)).find(Boolean);
  return (
    <div onClick={onTouch} style={{ position: 'absolute', inset: 0, background: '#000', cursor: 'pointer' }}>
      {isPortraitVideo(v) && v.thumb && <Img src={v.thumb} style={{ position: 'absolute', inset: -40, filter: 'blur(40px) brightness(.55)', transform: 'scale(1.1)' }} />}
      <Clip key={v.id} url={v.url} poster={isPortraitVideo(v) ? null : v.thumb} loop muted playing fit={isPortraitVideo(v) ? 'contain' : 'cover'} className="edt-fade" style={{ position: 'absolute', inset: 0, background: 'transparent' }} />
      <div style={{ position: 'absolute', top: 32, left: 32 }}><Wordmark height={20} color={C.wh} /></div>
      <div style={{ position: 'absolute', top: 28, right: 32 }}><TouchCta look={look} /></div>
      {p && (
        <div key={p.id} className="edt-fade" style={{ position: 'absolute', left: 32, bottom: 32, display: 'flex', alignItems: 'stretch', background: 'rgba(19,19,19,.88)', maxWidth: 640 }}>
          <div style={{ width: 6, flex: 'none', background: accentOf(p.category) }} />
          <div style={{ width: 112, height: 112, flex: 'none', position: 'relative', background: C.star }}><Img src={p.cutout || sized(p.image, 300)} fit="contain" style={{ position: 'absolute', inset: p.cutout ? 8 : 0, background: 'transparent' }} /></div>
          <div style={{ padding: '0 32px 0 22px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6, minWidth: 0 }}>
            <Display size={38} color={C.wh}>{String(p.title || '').replace(/\s+[-–|].*$/, '')}</Display>
            <Text size={17} color={C.dune} lh={1.3} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[p.tagline, formatPrice(p.price)].filter(Boolean).join(' · ')}</Text>
          </div>
        </div>
      )}
    </div>
  );
}

// 4 · One product at a time, on white.
function AttractProducts({ products, look, onTouch }) {
  const i = useCycle(products.length, 6000);
  const p = products[i];
  return (
    <div onClick={onTouch} style={{ position: 'absolute', inset: 0, background: C.wh, cursor: 'pointer' }}>
      <div style={{ position: 'absolute', top: 32, left: 32 }}><Wordmark height={20} /></div>
      <div key={p.id} className="edt-in" style={{ position: 'absolute', right: 40, top: 80, bottom: 80, width: 640 }}>
        <ProductPicture product={p} width={1200} style={{ position: 'absolute', inset: 0 }} />
      </div>
      <div key={`t${p.id}`} className="edt-in" style={{ position: 'absolute', left: 32, top: 200, width: 540, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Data>{`${i + 1} of ${products.length} on display`}</Data>
        <Display size={p.title.length > 14 ? 72 : 110} style={{ lineHeight: 0.92 }}>{String(p.title || '').replace(/\s+[-–|].*$/, '')}</Display>
        {p.tagline && <Text size={24} color={C.clay} lh={1.3}>{p.tagline}</Text>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Text size={34} lh={1.1}>{formatPrice(p.price)}</Text>
          {p.compareAt > p.price && <Text size={20} color={C.clay} style={{ textDecoration: 'line-through' }}>{formatPrice(p.compareAt)}</Text>}
          <OfferLine product={p} size={12} h={26} />
        </div>
      </div>
      <div style={{ position: 'absolute', left: 32, right: 32, bottom: 36, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Dashes n={products.length} at={i} dark={false} />
        <TouchCta look={look} dark={false} />
      </div>
    </div>
  );
}

// 5 · The running offer as a poster, with a countdown when it has an end time.
function AttractOffer({ product: p, banner, look, onTouch }) {
  const left = useCountdownParts(p ? p.offerEndsAt : banner?.endsAt);
  const name = p ? String(p.title || '').replace(/\s+[-–|].*$/, '') : '';
  return (
    <div onClick={onTouch} style={{ position: 'absolute', inset: 0, background: C.or, cursor: 'pointer' }}>
      <div style={{ position: 'absolute', top: 32, left: 32 }}><Wordmark height={20} /></div>
      {p && <div style={{ position: 'absolute', right: 20, top: 90, bottom: 120, width: 600 }}><Img src={p.cutout || sized(p.image, 1200)} fit="contain" style={{ position: 'absolute', inset: 0, background: 'transparent' }} /></div>}
      <div style={{ position: 'absolute', left: 32, top: 150, width: p ? 620 : 1100, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Data color={C.ch} size={13}>{p ? `${p.offerLabel} · in store` : (banner.title || 'In store')}</Data>
        <Display size={p ? 92 : 96} style={{ lineHeight: 0.92, whiteSpace: 'pre-line' }}>{p ? `${name} at\n${formatPrice(p.price)}` : (banner.text || banner.title)}</Display>
        {p && p.compareAt > p.price && <Text size={24}><span style={{ textDecoration: 'line-through' }}>{formatPrice(p.compareAt)}</span>{` · save ${formatPrice(p.compareAt - p.price)}`}</Text>}
        {left && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            <Data color={C.ch} size={12}>Ends in</Data>
            <div style={{ display: 'flex', gap: 10 }}>
              {left.map(([v, u]) => (
                <div key={u} style={{ width: 96, height: 96, background: C.ch, color: C.wh, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                  <span style={{ ...SANS, fontWeight: 300, fontSize: 44, lineHeight: 1, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>{v}</span>
                  <Data color={C.dune} size={11}>{u}</Data>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', right: 32, bottom: 36 }}><TouchCta look={look} dark={false} /></div>
    </div>
  );
}
function useCountdownParts(endsAt) {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!Number.isFinite(end)) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [end]);
  if (!Number.isFinite(end)) return null;
  const left = Math.max(0, end - now); const two = (n) => String(n).padStart(2, '0');
  return [[two(Math.floor(left / 864e5)), 'days'], [two(Math.floor((left % 864e5) / 36e5)), 'hrs'], [two(Math.floor((left % 36e5) / 6e4)), 'min'], [two(Math.floor((left % 6e4) / 1e3)), 'sec']];
}

// 1 · The video loop: three tall videos side by side, or one at a time.
function AttractVideo({ videos, productById, featured, look, onTouch, banner }) {
  const [i, setI] = useState(0);
  // Three tall videos side by side when there are at least three portrait
  // videos; otherwise one video at a time, full screen. Never the same video
  // twice on screen.
  const tall = useMemo(() => videos.filter(isPortraitVideo), [videos]);
  const strips = tall.length >= 3;
  const list = strips ? tall : videos;
  const n = list.length;
  const trio = !n ? [] : strips ? [0, 1, 2].map((k) => list[(i + k) % n]) : [list[i % n]];
  const center = trio[1] || trio[0];
  const tags = [...new Set(trio.flatMap((v) => v?.productIds || []))].map((id) => productById.get(id)).filter(Boolean).slice(0, 3);

  useEffect(() => {
    if (n < 2) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % n), strips ? 9000 : 15000);
    return () => clearInterval(t);
  }, [n, strips]);
  useEffect(() => { if (i >= n && n) setI(0); }, [i, n]);

  const headline = featured ? featured.title : look.texts.attractHeadline;
  return (
    <div onClick={onTouch} style={{ position: 'absolute', inset: 0, background: C.ch, cursor: 'pointer' }}>
      {n ? (
        strips ? (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 2 }}>
            {[0, 1, 2].map((k) => (
              <div key={k} style={{ position: 'relative', overflow: 'hidden', background: '#000' }}>
                <Clip key={trio[k].id} url={trio[k].url} poster={trio[k].thumb} loop muted playing className="edt-fade" style={{ position: 'absolute', inset: 0 }} />
              </div>
            ))}
          </div>
        ) : (
          <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
            {isPortraitVideo(center) && center.thumb && <Img src={center.thumb} style={{ position: 'absolute', inset: -40, filter: 'blur(40px) brightness(.55)', transform: 'scale(1.1)' }} />}
            <Clip key={center.id} url={center.url} poster={isPortraitVideo(center) ? null : center.thumb} loop muted playing fit={isPortraitVideo(center) ? 'contain' : 'cover'} className="edt-fade"
              style={{ position: 'absolute', inset: 0, background: 'transparent' }} />
          </div>
        )
      ) : (
        <Img src={look.wallpapers.attract} style={{ position: 'absolute', inset: 0 }} />
      )}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(19,19,19,.92) 0%, rgba(19,19,19,.2) 45%, rgba(19,19,19,0) 70%)' }} />
      <div style={{ position: 'absolute', top: 32, left: 32 }}><Wordmark height={20} color={C.wh} /></div>
      <div style={{ position: 'absolute', top: 32, right: 32, height: 110 }}><Badge height={110} /></div>
      <div style={{ position: 'absolute', left: 32, right: 32, bottom: 36, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 680 }}>
          {banner ? <OfferBanner offer={banner} dark /> : tags.length > 0 && <div style={{ display: 'flex', gap: 8 }}>{tags.map((p) => <Tag key={p.id} cat={p.category}>{p.title.split(' ')[0]}</Tag>)}</div>}
          <Display size={56} color={C.wh} style={{ whiteSpace: 'pre-line' }}>{headline}</Display>
          {center?.credit && <Data color={C.dune} size={12}>{center.credit}</Data>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 14 }}>
          <Bar h={44}>{look.texts.attractCta}</Bar>
          {n > 1 && (
            <div style={{ display: 'flex', gap: 6 }}>
              {Array.from({ length: Math.min(n, 6) }, (_, k) => <span key={k} style={{ width: k === i % Math.min(n, 6) ? 28 : 10, height: 3, background: k === i % Math.min(n, 6) ? C.wh : '#5A5A54', transition: 'width .3s' }} />)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- home (T02) ----------
// Products first: a row of products to tap straight into, the other activities underneath.
export function Home({ modules, go, tv, products, library, store, featured, look, banner, openProduct }) {
  const acts = [
    modules.watch && { id: 'watch', title: 'Watch', sub: `${(library || []).length} videos from people who own them`, icon: Clapperboard },
    modules.hair && { id: 'hair', title: 'SUKI hair test', sub: '3 minutes · with the scope', icon: ScanSearch, accent: C.lime },
    modules.heat && { id: 'heat', title: 'SUKI heat test', sub: 'See the heat on a thermal camera', icon: Thermometer, accent: C.lime },
    modules.booth && { id: 'booth', title: 'Anime portrait', sub: 'Become an EDT illustration', icon: Camera },
  ].filter(Boolean);
  const shelf = modules.products ? [featured, ...products.filter((p) => p.id !== featured?.id)].filter(Boolean) : [];
  const P = usePortrait();
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TopBar tv={tv} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 92, bottom: P ? 24 : 32, display: 'flex', flexDirection: 'column', gap: P ? 22 : 28 }}>
      <div className="edt-in" style={{ flex: 'none', padding: '0 32px', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: P ? 16 : 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {banner ? <OfferBanner offer={banner} /> : <Eyebrow>{look.texts.homeEyebrow || `EDT · ${store?.name || ''}`}</Eyebrow>}
          <Display size={P ? 'clamp(40px, 7vw, 56px)' : 48} style={{ whiteSpace: 'pre-line' }}>{look.texts.homeHeadline}</Display>
        </div>
        {modules.products && (
          <button type="button" onClick={() => go('products')} className="edt-press" style={{ ...MONO, flex: 'none', display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 20px', background: C.ch, color: C.wh, border: 0, fontSize: 13, fontWeight: 500, textTransform: 'uppercase', cursor: 'pointer' }}>
            {`All ${products.length} products`}<ArrowRight size={18} strokeWidth={1.5} />
          </button>
        )}
      </div>
      {shelf.length > 0 && (
        <div className="edt-scroll" style={P
          ? { flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gridAutoRows: 'calc(50% - 12px)', gap: '24px 20px', padding: '0 32px', overflowY: 'auto' }
          : { flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: '0 32px', overflowX: 'auto', overflowY: 'hidden' }}>
          {shelf.map((p, k) => (
            <button key={p.id} type="button" onClick={() => openProduct(p)} className="edt-press edt-in"
              style={{ animationDelay: `${Math.min(k, 6) * 50}ms`, flex: 'none', width: P ? 'auto' : 260, height: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12, padding: 0, background: 'transparent', border: 0, textAlign: 'left', cursor: 'pointer' }}>
              <ProductPicture product={p} width={560} style={{ width: '100%', flex: 1, minHeight: 0 }}>
              </ProductPicture>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <Text size={19} weight={500} lh={1.2} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(p.title || '').replace(/\s+[-–|].*$/, '')}</Text>
                <Text size={15} color={C.clay} lh={1.2} style={{ flex: 'none' }}>{formatPrice(p.price)}</Text>
              </div>
              {p.offerLabel ? <div style={{ marginTop: -4 }}><OfferLine product={p} /></div>
                : <Text size={14} color={C.clay} lh={1.3} style={{ marginTop: -6, minHeight: 18, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.tagline || ' '}</Text>}
            </button>
          ))}
        </div>
      )}
      {acts.length > 0 && (
        <div style={{ flex: 'none', padding: '0 32px', display: P ? 'grid' : 'flex', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {acts.map((it, k) => {
            const Icon = it.icon;
            return (
              <button key={it.id} type="button" onClick={() => go(it.id)} className="edt-press edt-in"
                style={{ animationDelay: `${200 + k * 60}ms`, flex: '1 1 0', minWidth: 0, display: 'flex', alignItems: 'center', gap: 14, height: 84, padding: '0 20px', border: `1px solid ${C.line}`, background: C.wh, textAlign: 'left', cursor: 'pointer' }}>
                <Icon size={26} strokeWidth={1.5} style={{ flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Text size={20} lh={1.15}>{it.title}</Text>{it.accent && <Dot color={it.accent} size={8} />}</div>
                  <Text size={13} color={C.clay} lh={1.3} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.sub}</Text>
                </div>
                <ArrowRight size={20} strokeWidth={1.5} style={{ flex: 'none' }} />
              </button>
            );
          })}
        </div>
      )}
      {!shelf.length && !acts.length && <div style={{ padding: '0 32px' }}><Text color={C.clay}>Nothing is switched on for this tablet yet — turn on modules in the dashboard.</Text></div>}
      </div>
    </div>
  );
}

// ---------- SUKI Care home ----------
// A home screen for a SUKI station: the hair test front and centre, with the
// heat test, the product, its comparison and customers' videos around it.
export function SukiHome({ modules, go, tv, products, library, look, banner, openProduct }) {
  const P = usePortrait();
  const suki = products.find((p) => /suki/i.test(p.title || '')) || products.find((p) => p.category === 'beauty');
  const vids = suki ? (library || []).filter((v) => (v.productIds || []).includes(suki.id)) : [];
  const t = look.texts || {};
  // The two tests lead, side by side; everything else about SUKI sits under them.
  const tests = [
    modules.hair && { id: 'hair', title: 'Hair test', long: 'Take the hair test · 3 min', sub: '3 minutes · find your routine', icon: ScanSearch, on: true },
    modules.heat && { id: 'heat', title: 'Heat test', long: 'See the heat test', sub: 'SUKI vs a regular dryer', icon: Thermometer },
  ].filter(Boolean);
  const tiles = [
    suki && { id: 'product', title: 'Meet SUKI', sub: [formatPrice(suki.price), suki.offerLabel].filter(Boolean).join(' · '), icon: ArrowRight, go: () => openProduct(suki) },
    suki && (suki.specs || []).length > 0 && { id: 'compare', title: 'How SUKI compares', sub: 'Next to fixed-heat and international dryers', icon: LayoutGrid, go: () => go('compare', { product: suki }) },
    modules.watch && vids.length > 0 && { id: 'watch', title: 'Real hair, real people', sub: `${vids.length} videos from SUKI owners`, icon: Clapperboard, go: () => go('watch', { filter: suki.id }) },
  ].filter(Boolean);
  const pic = look.wallpapers?.suki; // Look & text → SUKI Care home picture; empty = the cut-out
  const hero = (
    <div style={{ position: 'relative', background: C.wh, overflow: 'hidden', ...(P ? { flex: '1 1 0', minHeight: 0 } : { flex: '0 0 40%' }) }}>
      {pic ? <Img src={sized(pic, 1400)} style={{ position: 'absolute', inset: 0 }} />
        : suki && <Img src={suki.cutout || sized(suki.image, 1200)} fit="contain" pos="center bottom" style={{ position: 'absolute', inset: P ? '24px 32px 20px' : '40px 40px 24px', background: 'transparent' }} />}
      {suki?.offerLabel && <div style={{ position: 'absolute', left: 24, top: 24 }}><OfferLine product={suki} /></div>}
    </div>
  );
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ch, color: C.wh }}>
      <TopBar dark tv={tv} right={modules.products ? <button type="button" onClick={() => go('products')} className="edt-press" style={{ ...MONO, height: 36, padding: '0 14px', background: 'transparent', color: C.wh, border: '1px solid #3A3A36', fontSize: 11, textTransform: 'uppercase', cursor: 'pointer' }}>All products</button> : null} />
      <div style={{ position: 'absolute', left: 32, right: 32, top: P ? 84 : 92, bottom: P ? 24 : 32, display: 'flex', flexDirection: P ? 'column' : 'row', gap: P ? 24 : 32 }}>
        {P && hero}
        <div className="edt-in" style={{ flex: P ? 'none' : 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {banner ? <OfferBanner offer={banner} dark /> : <Eyebrow color={C.lime}>{t.sukiEyebrow || 'SUKI · The Care-Dryer™'}</Eyebrow>}
          <Display size={P ? 'clamp(44px, 7.6vw, 60px)' : 54} color={C.wh} style={{ whiteSpace: 'pre-line' }}>{t.sukiHeadline || 'Every hair is different.\nSo is the care.'}</Display>
          <Text size={17} color={C.dune} lh={1.45} style={{ maxWidth: 520 }}>{t.sukiSub || 'Three minutes, a hair scope and seven questions: get the SUKI routine made for your hair.'}</Text>
          {tests.length > 0 && (
            <div style={{ display: 'flex', gap: 12, marginTop: P ? 0 : 6 }}>
              {tests.map((it) => {
                const Icon = it.icon;
                return (
                  <button key={it.id} type="button" onClick={() => go(it.id)} className="edt-press" style={{ flex: '1 1 0', minWidth: 0, display: 'flex', alignItems: 'center', gap: 14, height: 88, padding: '0 20px', background: it.on ? C.lime : C.wh, color: C.ch, border: 0, textAlign: 'left', cursor: 'pointer' }}>
                    <Icon size={28} strokeWidth={1.6} style={{ flex: 'none' }} />
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ ...MONO, fontSize: 16, fontWeight: 600, textTransform: 'uppercase' }}>{tests.length > 1 ? it.title : it.long}</span>
                      <Text size={14} color={C.clay} lh={1.2}>{it.sub}</Text>
                    </span>
                    <ArrowRight size={22} style={{ flex: 'none' }} />
                  </button>
                );
              })}
            </div>
          )}
          <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: tiles.length > 2 ? (P ? `repeat(${Math.min(3, tiles.length)}, 1fr)` : '1fr 1fr') : `repeat(${Math.max(1, tiles.length)}, 1fr)`, gap: 12 }}>
            {tiles.map((it, k) => {
              const Icon = it.icon;
              return (
                <button key={it.id} type="button" onClick={it.go} className="edt-press edt-in"
                  style={{ animationDelay: `${150 + k * 60}ms`, minWidth: 0, display: 'flex', flexDirection: P && tiles.length > 2 ? 'column' : 'row', alignItems: P && tiles.length > 2 ? 'flex-start' : 'center', gap: P && tiles.length > 2 ? 10 : 14, minHeight: 84, padding: P && tiles.length > 2 ? '14px 14px' : '14px 18px', border: '1px solid #3A3A36', background: 'rgba(255,255,255,.04)', color: C.wh, textAlign: 'left', cursor: 'pointer' }}>
                  <Icon size={24} strokeWidth={1.5} color={C.lime} style={{ flex: 'none' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text size={P && tiles.length > 2 ? 17 : 19} color={C.wh} lh={1.2}>{it.title}</Text>
                    <Text size={13} color={C.dune} lh={1.3} style={{ marginTop: 2 }}>{it.sub}</Text>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        {!P && hero}
      </div>
    </div>
  );
}

// Store offer banner (Offers page → Banner), on the welcome and home screens.
export function OfferBanner({ offer, dark }) {
  const till = offer.endsAt ? new Date(offer.endsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : null;
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', alignSelf: 'flex-start', maxWidth: 640 }}>
      <Bar h={36} style={{ flex: 'none' }}>{offer.title || 'Store offer'}</Bar>
      {(offer.text || till) && <div style={{ display: 'flex', alignItems: 'center', padding: '0 12px', background: dark ? 'rgba(255,255,255,.12)' : C.star }}><Data color={dark ? C.wh : C.ch} size={11}>{[offer.text, till && `till ${till}`].filter(Boolean).join(' · ')}</Data></div>}
    </div>
  );
}

// Shown while a hidden corner is being held, so staff see it's about to open.
function HoldHint({ kind, ms }) {
  const [go, setGo] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setGo(true)); return () => cancelAnimationFrame(t); }, []);
  const right = kind === 'staff';
  return (
    <div className="edt-fade" style={{ position: 'absolute', top: 84, [right ? 'right' : 'left']: 24, zIndex: 80, width: 300, background: C.ch, color: C.wh, padding: '14px 16px', pointerEvents: 'none', animationDuration: '.15s' }}>
      <Data color={C.wh} size={11}>{right ? 'Keep holding · staff panel' : 'Keep holding · team check-in'}</Data>
      <div style={{ height: 4, background: '#3A3A36', marginTop: 10 }}>
        <div style={{ height: '100%', width: go ? '100%' : '0%', background: right ? C.or : C.lime, transition: `width ${ms}ms linear` }} />
      </div>
    </div>
  );
}
