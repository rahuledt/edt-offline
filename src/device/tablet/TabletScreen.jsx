// ============================================================
// Store tablet — attract loop → home → products / watch / SUKI hair
// test / anime portrait. Tapping a product or "Play on TV" drives the
// linked TV. Back to the attract loop after a quiet minute.
// ============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, LayoutGrid, Monitor, MonitorOff, Clapperboard, ScanSearch } from 'lucide-react';
import { C, MONO, Wordmark, Badge, Eyebrow, Data, Display, Text, Bar, Tag, Dot, Img, KitStyle } from '../../ui/kit.jsx';
import { withTabletDefaults, loopVideos, featureActive, sized } from '../../lib/displayDefaults.js';
import { syncCache } from '../../lib/mediaCache.js';
import { Clip } from '../media.jsx';
import { ProductGrid, ProductDetail, ProductVideos, Watch } from './Products.jsx';
import HairTest from './HairTest.jsx';
import Booth from './Booth.jsx';
import StaffPanel from './Staff.jsx';
import Attendance from './Attendance.jsx';
import { TopBar } from './chrome.jsx';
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

  const startView = config.startScreen && config.startScreen !== 'menu' && m[config.startScreen] ? config.startScreen : 'home';
  const restView = config.welcome === false ? startView : 'attract';
  const [route, setRoute] = useState(() => ({ view: restView, rest: true }));
  const [webOpen, setWebOpen] = useState(false); // website page shown over the app
  const [toast, setToast] = useState('');
  const [busyFlow, setBusyFlow] = useState(false); // hair analysis / portrait painting
  const [team, setTeam] = useState(false); // promoter check-in screen
  const lastTouch = useRef(Date.now());
  const tvProductRef = useRef(null);

  const go = useCallback((view, extra = {}) => setRoute({ view, ...extra }), []);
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
    setBusy(busyFlow || route.view === 'hair' || route.view === 'booth');
  }, [route, tv, busyFlow, reportStatus, setBusy]);

  // ---------- attract loop ----------
  const attract = useMemo(() => loopVideos({ loopId: config.attractLoopId, feature: config.feature, loops: bundle.loops, library }), [config.attractLoopId, config.feature, bundle.loops, library]);

  // Save the attract videos + product images on the tablet.
  useEffect(() => {
    syncCache([...attract.videos.slice(0, 12).map((v) => v.url), ...products.map((p) => sized(p.image, 720))].filter(Boolean));
  }, [attract.videos, products]);

  const productById = useMemo(() => new Map(applyOffers(bundle.allProducts || bundle.products || [], live).map((p) => [p.id, p])), [bundle.allProducts, bundle.products, live]);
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

  // Hidden team check-in: long-press the EDT logo (top-left) for 2 s.
  // Hidden staff panel: hold the top-right corner for 3 s.
  const holdT = useRef(null);
  const holdDown = (e) => {
    clearTimeout(holdT.current);
    if (e.clientX < 180 && e.clientY < 80) holdT.current = setTimeout(() => setTeam(true), 2000);
    else if (e.clientX > window.innerWidth - 160 && e.clientY < 80) holdT.current = setTimeout(openStaff, 3000);
  };
  const holdUp = () => clearTimeout(holdT.current);
  const ctx = { showWeb, sendToPhone, live, banner, products, library, productById, tv, go, openProduct, showOnTv, clearTv, playOnTv, say, config, store, look };

  let body;
  switch (route.view) {
    case 'attract': body = <Attract videos={attract.videos} productById={productById} featured={featured} look={look} banner={banner} onTouch={() => go(startView)} />; break;
    case 'compare': body = <Compare {...ctx} product={route.product} picks={route.picks} />; break;
    case 'products': body = <ProductGrid {...ctx} category={route.category || 'all'} />; break;
    case 'product': body = <ProductDetail {...ctx} product={route.product} tab={route.tab} />; break;
    case 'videos': body = <ProductVideos {...ctx} product={route.product} start={route.video} />; break;
    case 'watch': body = <Watch {...ctx} filter={route.filter || 'all'} start={route.video} />; break;
    case 'hair': body = <HairTest {...ctx} api={api} setBusyFlow={setBusyFlow} />; break;
    case 'booth': body = <Booth {...ctx} api={api} setBusyFlow={setBusyFlow} />; break;
    default: body = <Home {...ctx} modules={m} featured={featured} />;
  }

  return (
    <div onPointerDownCapture={holdDown} onPointerUpCapture={holdUp} onPointerCancelCapture={holdUp} style={{ position: 'absolute', inset: 0, background: C.wh, color: C.ch, overflow: 'hidden' }}>
      <KitStyle />
      <div key={route.view + (route.product?.id || '')} className="edt-fade" style={{ position: 'absolute', inset: 0 }}>{body}</div>
      {phoneFor && <SendToPhone product={phoneFor} offer={codeOfferFor(phoneFor, live)} api={api} store={store} onClose={() => setPhoneFor(null)} />}
      {team && <Attendance api={api} onClose={() => setTeam(false)} />}
      {staffOpen && <StaffPanel bundle={bundle} api={api} onClose={closeStaff} refresh={refresh} say={say} />}
      {toast && (
        <div className="edt-in" style={{ position: 'absolute', left: '50%', bottom: 28, transform: 'translateX(-50%)', zIndex: 60, background: C.ch, color: C.wh, padding: '14px 20px', ...MONO, fontSize: 13, textTransform: 'uppercase' }}>{toast}</div>
      )}
    </div>
  );
}

// ---------- attract loop (T01) ----------
export function Attract({ videos, productById, featured, look, onTouch, banner }) {
  const [i, setI] = useState(0);
  const n = videos.length;
  const trio = n ? [0, 1, 2].map((k) => videos[(i + k) % n]) : [];
  const center = trio[1] || trio[0];
  const tags = [...new Set(trio.flatMap((v) => v?.productIds || []))].map((id) => productById.get(id)).filter(Boolean).slice(0, 3);

  useEffect(() => {
    if (n < 2) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % n), 9000);
    return () => clearInterval(t);
  }, [n]);

  const headline = featured ? featured.title : look.texts.attractHeadline;
  return (
    <div onClick={onTouch} style={{ position: 'absolute', inset: 0, background: C.ch, cursor: 'pointer' }}>
      {n ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: 2 }}>
          {trio.map((v, k) => (
            <Clip key={`${v.id}-${(i + k) % n}`} url={v.url} poster={v.thumb} loop muted playing style={{ flex: 1, height: '100%' }} />
          ))}
        </div>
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
export function Home({ modules, go, tv, products, library, store, featured, look, banner }) {
  const items = [
    modules.products && { id: 'products', title: 'Products', sub: `${products.length} on display · prices, details, videos`, icon: LayoutGrid },
    modules.watch && { id: 'watch', title: 'Watch', sub: `${library.length} videos from people who own them`, icon: Clapperboard },
    modules.hair && { id: 'hair', title: 'SUKI hair test', sub: '3 minutes · with the scope', icon: ScanSearch, accent: C.lime },
    modules.booth && { id: 'booth', title: 'Anime portrait', sub: 'Become an EDT illustration', icon: Camera },
  ].filter(Boolean);
  const hero = featured?.image ? sized(featured.image, 1200) : look.wallpapers.home;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TopBar tv={tv} />
      <div style={{ position: 'absolute', left: 32, top: 100, bottom: 32, width: 'calc(52% - 48px)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div className="edt-in" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {banner ? <OfferBanner offer={banner} /> : look.texts.homeEyebrow && <Eyebrow>{look.texts.homeEyebrow}</Eyebrow>}
          <Display size={60} style={{ whiteSpace: 'pre-line' }}>{look.texts.homeHeadline}</Display>
        </div>
        <div style={{ borderBottom: `1px solid ${C.line}` }}>
          {items.map((it, k) => {
            const Icon = it.icon;
            return (
              <button key={it.id} type="button" onClick={() => go(it.id)} className="edt-press edt-in"
                style={{ animationDelay: `${k * 60}ms`, width: '100%', display: 'flex', alignItems: 'center', gap: 20, padding: '18px 0', borderTop: `1px solid ${C.line}`, background: 'transparent', border: 0, borderTopStyle: 'solid', borderTopWidth: 1, borderTopColor: C.line, cursor: 'pointer', textAlign: 'left' }}>
                <Data color={C.or} size={13}>{String(k + 1).padStart(2, '0')}</Data>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Text size={26} lh={1.15}>{it.title}</Text>{it.accent && <Dot color={it.accent} size={9} />}</div>
                  <Text size={14} color={C.clay} lh={1.3}>{it.sub}</Text>
                </div>
                <Icon size={26} strokeWidth={1.5} />
                <ArrowRight size={22} strokeWidth={1.5} />
              </button>
            );
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '48%' }}>
        <Img src={hero} pos="35% center" style={{ position: 'absolute', inset: 0 }} fit={featured ? 'contain' : 'cover'} />
        {featured && <div style={{ position: 'absolute', left: 24, bottom: 24, display: 'flex', gap: 10, alignItems: 'center' }}><Bar h={30}>Featured today</Bar><Tag cat={featured.category}>{featured.title.split(' ')[0]}</Tag></div>}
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
