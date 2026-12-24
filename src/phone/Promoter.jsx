// /p — the promoter's phone page.
// Sign in with mobile number + PIN, then:
//   Show      products to customers (photos, price, offer, points, videos, compare,
//             reviews, test reports) and send a product to a customer.
//   Today     check in / out with a selfie and location, today's report, target.
//   Month     sales by month and the attendance calendar.
//   Time off  week off and leave requests.
// Mobile first: one column with a bottom tab bar; from 900px wide the tabs move
// to the top and the product page sits side by side.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, BadgeCheck, Camera, CalendarDays, CalendarX, Check, ChevronLeft, ChevronRight, Columns3, FileText, Globe,
  LayoutGrid, LogOut, MapPin, Minus, Pencil, Plus, Search, Send, Share2, Sun, X,
} from 'lucide-react';
import { C, MONO, SANS, Wordmark, Data, Display, Text, Bar, Btn, Img, QR, Stars, KitStyle } from '../ui/kit.jsx';
import { formatPrice, sized, isPortraitVideo } from '../lib/displayDefaults.js';
import { useLiveOffers, applyOffers, bannerOf } from '../lib/offers.js';
import { canvasToWebp } from '../lib/webp.js';
import { blobToBase64 } from '../lib/deviceApi.js';

const TOKEN = 'edt-promoter-token';
const shortName = (p) => String(p.title || '').replace(/\s+[-–|].*$/, '');
const points = (p) => {
  if (p.bullets?.length) return p.bullets.slice(0, 6);
  return String(p.description || '').split(/\n|(?<=[.!])\s+/).map((s) => s.replace(/^[•\-–\s]+/, '').trim())
    .filter((s) => s.length > 12 && s.length < 160).slice(0, 5);
};
const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—');
const monthName = (m, long) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: long ? 'long' : 'short', year: 'numeric' });
const dShort = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const shiftMonth = (m, n) => { const d = new Date(`${m}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const num = (v) => Number(v || 0).toLocaleString('en-IN');
const isYes = (v) => ['yes', 'y', '✓', '✔', 'true'].includes(String(v).trim().toLowerCase());
const isNo = (v) => ['no', 'n', '✗', '✕', '×', 'false'].includes(String(v).trim().toLowerCase());

// ---------- server ----------
async function call(action, body = {}) {
  const token = localStorage.getItem(TOKEN);
  const r = await fetch('/api/promoter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, token, ...body }) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { localStorage.removeItem(TOKEN); window.dispatchEvent(new Event('edt-signed-out')); }
  if (!r.ok) throw new Error(d.error || 'Something went wrong — check your internet');
  return d;
}

// ---------- layout CSS (media queries can't live in inline styles) ----------
const CSS = `
.pp { min-height: 100dvh; background: ${C.wh}; color: ${C.ch}; -webkit-tap-highlight-color: transparent; }
.pp * { box-sizing: border-box; }
.pp button { font: inherit; color: inherit; }
.pp-head { position: sticky; top: 0; z-index: 20; background: rgba(255,255,255,.94); backdrop-filter: blur(10px); border-bottom: 1px solid ${C.line}; }
.pp-head-in { max-width: 1160px; margin: 0 auto; height: 56px; padding: 0 16px; display: flex; align-items: center; gap: 12px; }
.pp-wrap { max-width: 1160px; margin: 0 auto; padding: 16px 16px calc(96px + env(safe-area-inset-bottom)); }
.pp-tabs-top { display: none; }
.pp-tabs { position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; background: ${C.wh}; border-top: 1px solid ${C.line}; display: grid; grid-template-columns: repeat(4, 1fr); padding-bottom: env(safe-area-inset-bottom); }
.pp-tab { height: 60px; border: 0; background: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; cursor: pointer; color: ${C.clay}; position: relative; }
.pp-tab[aria-current="page"] { color: ${C.ch}; }
.pp-tab[aria-current="page"]::before { content: ''; position: absolute; top: 0; left: 28%; right: 28%; height: 2px; background: ${C.ch}; }
.pp-tab .pp-badge { position: absolute; top: 8px; left: calc(50% + 6px); min-width: 16px; height: 16px; border-radius: 8px; background: ${C.or}; color: #fff; font-size: 10px; display: grid; place-items: center; padding: 0 4px; }
.pp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 20px 14px; }
.pp-card { display: flex; flex-direction: column; gap: 8px; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; min-width: 0; }
.pp-pic { position: relative; width: 100%; aspect-ratio: 1/1; background: ${C.wh}; overflow: hidden; }
.pp-chips { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; margin: 0 -16px; padding: 0 16px; }
.pp-chips::-webkit-scrollbar, .pp-strip::-webkit-scrollbar, .pp-gal::-webkit-scrollbar { display: none; }
.pp-chip { flex: none; height: 36px; padding: 0 14px; border: 1px solid ${C.line}; background: ${C.wh}; cursor: pointer; ${'font-family'}: 'IBM Plex Mono', monospace; font-size: 12px; text-transform: uppercase; letter-spacing: .02em; }
.pp-chip[aria-pressed="true"] { background: ${C.ch}; color: ${C.wh}; border-color: ${C.ch}; }
.pp-search { display: flex; align-items: center; gap: 8px; height: 44px; border: 1px solid ${C.line}; padding: 0 12px; background: ${C.wh}; }
.pp-search input { flex: 1; border: 0; outline: 0; font-size: 16px; background: none; min-width: 0; }
.pp-detail { display: flex; flex-direction: column; gap: 18px; }
.pp-gal { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; margin: -16px -16px 0; background: ${C.star}; }
.pp-gal > div { flex: 0 0 100%; scroll-snap-align: center; aspect-ratio: 1/1; position: relative; }
.pp-dots { display: flex; gap: 6px; justify-content: center; margin-top: -8px; }
.pp-dots span { width: 6px; height: 6px; border-radius: 50%; background: ${C.line}; }
.pp-dots span[data-on="true"] { background: ${C.ch}; }
.pp-strip { display: flex; gap: 10px; overflow-x: auto; scrollbar-width: none; margin: 0 -16px; padding: 0 16px; }
.pp-sec { border-top: 1px solid ${C.line}; padding-top: 16px; display: flex; flex-direction: column; gap: 12px; }
.pp-act { position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; background: ${C.wh}; border-top: 1px solid ${C.line}; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); display: flex; gap: 8px; }
.pp-act > * { min-width: 0; }
.pp-cards { display: grid; gap: 12px; }
.pp-box { background: ${C.star}; padding: 16px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pp-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.pp-cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }
.pp-day { min-height: 54px; background: ${C.star}; padding: 5px 5px 4px; display: flex; flex-direction: column; justify-content: space-between; border-top: 3px solid transparent; min-width: 0; }
.pp-day .pp-dl { display: none; }
.pp-sheet-bg { position: fixed; inset: 0; z-index: 50; background: rgba(19,19,19,.5); display: flex; align-items: flex-end; justify-content: center; animation: ppFade .18s ease; }
.pp-sheet > * { flex-shrink: 0; }
.pp-sheet { background: ${C.wh}; width: 100%; max-height: 92dvh; overflow: auto; padding: 18px 16px calc(20px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 14px; animation: ppUp .22s ease; }
.pp-field { display: flex; flex-direction: column; gap: 6px; }
.pp-input { width: 100%; height: 48px; border: 1px solid ${C.line}; padding: 0 14px; font-size: 16px; background: ${C.wh}; border-radius: 0; outline: none; font-family: 'IBM Plex Sans', sans-serif; }
.pp-input:focus { border-color: ${C.ch}; }
textarea.pp-input { height: auto; min-height: 84px; padding: 12px 14px; resize: vertical; }
.pp-step { width: 40px; height: 40px; display: grid; place-items: center; border: 1px solid ${C.line}; background: ${C.wh}; cursor: pointer; flex: none; }
.pp-cmp { display: grid; }
.pp-cmp-row { display: grid; border-bottom: 1px solid ${C.line}; }
.pp-cmp-label { grid-column: 1 / -1; padding: 12px 0 4px; }
.pp-cmp-cell { padding: 6px 8px 12px; display: flex; align-items: center; min-width: 0; font-size: 14px; line-height: 1.35; }
.pp-player { position: fixed; inset: 0; z-index: 60; background: #000; display: flex; align-items: center; justify-content: center; }
.pp-hero { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; margin: -16px -16px 0; background: ${C.wh}; scrollbar-width: none; border-bottom: 1px solid ${C.line}; }
.pp-hero::-webkit-scrollbar { display: none; }
.pp-hero > button { flex: 0 0 100%; scroll-snap-align: center; aspect-ratio: 1/1; max-height: 62dvh; position: relative; }
.pp-dots span { cursor: pointer; }
.pp-info { display: flex; flex-direction: column; gap: 22px; min-width: 0; padding-bottom: 76px; }
.pp-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
.pp-tile { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; min-width: 0; }
.pp-tile-pic { position: relative; width: 100%; aspect-ratio: 4/3; background: ${C.star}; overflow: hidden; }
.pp-tile-pic[data-dark="true"] { background: ${C.ch}; }
.pp-play { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: rgba(255,255,255,.92); }
.pp-play::after { content: ''; position: absolute; left: 18px; top: 14px; border-left: 14px solid ${C.ch}; border-top: 9px solid transparent; border-bottom: 9px solid transparent; }
.pp-full { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; animation: ppFade .15s ease; }
.pp-full-bar { position: relative; z-index: 2; display: flex; align-items: center; gap: 10px; padding: calc(8px + env(safe-area-inset-top)) 12px 8px 16px; min-height: 60px; }
.pp-photos { flex: 1; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.pp-photos::-webkit-scrollbar, .pp-thumbs::-webkit-scrollbar { display: none; }
.pp-photos > div { flex: 0 0 100%; scroll-snap-align: center; position: relative; cursor: zoom-in; }
.pp-thumbs { display: flex; gap: 8px; overflow-x: auto; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid ${C.line}; scrollbar-width: none; }
.pp-reels { position: absolute; inset: 0; overflow-y: auto; scroll-snap-type: y mandatory; scrollbar-width: none; }
.pp-reels::-webkit-scrollbar { display: none; }
.pp-reel { position: relative; height: 100%; scroll-snap-align: start; scroll-snap-stop: always; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #000; }
.pp-full .pp-full-bar ~ .pp-reels { top: 0; }
.pp-full:has(.pp-reels) .pp-full-bar { position: absolute; left: 0; right: 0; top: 0; }
@keyframes ppUp { from { transform: translateY(24px); opacity: .6; } to { transform: none; opacity: 1; } }
@keyframes ppFade { from { opacity: 0; } to { opacity: 1; } }

@media (min-width: 600px) {
  .pp-head-in, .pp-wrap { padding-left: 24px; padding-right: 24px; }
  .pp-chips, .pp-strip { margin: 0 -24px; padding: 0 24px; }
  .pp-gal { margin: -16px -24px 0; }
  .pp-grid { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 28px 20px; }
  .pp-cards { grid-template-columns: 1fr 1fr; }
  .pp-cards .pp-wide { grid-column: 1 / -1; }
  .pp-hero { margin: -16px -24px 0; }
  .pp-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pp-day { min-height: 72px; padding: 7px; }
  .pp-day .pp-dl { display: block; }
  .pp-sheet-bg { align-items: center; padding: 24px; }
  .pp-sheet { max-width: 520px; padding: 24px; }
  .pp-cmp-row { grid-template-columns: 200px repeat(var(--n), minmax(0, 1fr)); }
  .pp-cmp-label { grid-column: auto; padding: 14px 12px 14px 0; display: flex; align-items: center; }
  .pp-cmp-cell { padding: 14px 12px; font-size: 15px; border-left: 1px solid ${C.line}; }
}
@media (min-width: 900px) {
  .pp-tabs { display: none; }
  .pp-tabs-top { display: flex; gap: 2px; margin-left: 24px; }
  .pp-tabs-top button { height: 56px; padding: 0 14px; border: 0; background: none; cursor: pointer; font-family: 'IBM Plex Mono', monospace; font-size: 12px; text-transform: uppercase; color: ${C.clay}; border-bottom: 2px solid transparent; display: flex; align-items: center; gap: 8px; }
  .pp-tabs-top button[aria-current="page"] { color: ${C.ch}; border-bottom-color: ${C.ch}; }
  .pp-wrap { padding: 28px 32px 48px; }
  .pp-head-in { padding: 0 32px; }
  .pp-detail { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 40px; align-items: start; }
  .pp-detail-pics { position: sticky; top: 84px; }
  .pp-hero { margin: 0; border: 1px solid ${C.line}; }
  .pp-hero > button { max-height: none; }
  .pp-info { padding-bottom: 0; }
  .pp-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pp-gal { margin: 0; }
  .pp-strip { margin: 0; padding: 0; flex-wrap: wrap; }
  .pp-act { position: static; padding: 0; border: 0; }
  .pp-cards { grid-template-columns: repeat(3, 1fr); }
  .pp-day { min-height: 84px; }
}
`;

// ============================================================
export default function Promoter() {
  const [signedIn, setSignedIn] = useState(() => Boolean(localStorage.getItem(TOKEN)));
  const [me, setMe] = useState(null);
  useEffect(() => {
    document.title = 'EDT · Promoter';
    const out = () => { setSignedIn(false); setMe(null); };
    window.addEventListener('edt-signed-out', out);
    return () => window.removeEventListener('edt-signed-out', out);
  }, []);
  useEffect(() => { if (signedIn && !me) call('me').then(setMe).catch(() => {}); }, [signedIn, me]);
  return (
    <div className="pp" style={SANS}>
      <KitStyle /><style>{CSS}</style>
      {!signedIn ? <SignIn onIn={(d) => { setMe(d.me); setSignedIn(true); }} />
        : !me ? <Loading /> : <Main me={me} setMe={setMe} signOut={() => { localStorage.removeItem(TOKEN); setSignedIn(false); setMe(null); }} />}
    </div>
  );
}

const Loading = () => <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}><Data>Loading…</Data></div>;

// ---------- sign in ----------
function SignIn({ onIn }) {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      // Saved with the sign-in, so the store is known without anyone typing it. Never blocks signing in.
      const where = await new Promise((ok) => {
        if (!navigator.geolocation) { ok({}); return; }
        const stop = setTimeout(() => ok({}), 12000);
        navigator.geolocation.getCurrentPosition((g) => { clearTimeout(stop); ok({ lat: g.coords.latitude, lng: g.coords.longitude, accuracy: g.coords.accuracy }); }, () => { clearTimeout(stop); ok({}); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
      });
      const r = await fetch('/api/promoter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', phone, pin, ...where }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not sign in');
      localStorage.setItem(TOKEN, d.token); onIn(d);
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <form onSubmit={submit} style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Wordmark height={22} />
        <div>
          <Data size={11}>EDT store team</Data>
          <Display size={38} style={{ marginTop: 6 }}>Sign in.</Display>
          <Text size={15} color={C.clay} lh={1.45} style={{ marginTop: 8 }}>Use your mobile number and the 4-digit PIN you use on the store tablet. Your location is saved when you sign in and check in, so your manager knows which store you’re at.</Text>
        </div>
        <label className="pp-field"><Data size={11}>Mobile number</Data>
          <input className="pp-input" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 15))} inputMode="tel" autoComplete="tel" placeholder="98200 00000" />
        </label>
        <label className="pp-field"><Data size={11}>PIN</Data>
          <input className="pp-input" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" autoComplete="current-password" placeholder="••••" style={{ letterSpacing: '0.4em', fontSize: 20 }} />
        </label>
        {err && <Text size={14} color={C.or}>{err}</Text>}
        <Btn kind="dark" h={52} type="submit" disabled={busy || phone.replace(/\D/g, '').length < 10 || pin.length !== 4}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
        <Data size={10}>Not set up yet? Ask your manager to add your number under Team in the dashboard.</Data>
      </form>
    </div>
  );
}

// ---------- shell ----------
const TABS = [['show', 'Show', LayoutGrid], ['today', 'Today', Sun], ['month', 'Month', CalendarDays], ['off', 'Time off', CalendarX]];

function Main({ me, setMe, signOut }) {
  const [tab, setTab] = useState('show');
  const [cat, setCat] = useState(null);
  const [open, setOpen] = useState(null); // { product, view: 'detail' | 'compare' }
  const [err, setErr] = useState('');
  const loadCat = useCallback(() => call('catalog').then((d) => { setCat(d); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { loadCat(); }, [loadCat]);
  // Fresh prices and offers when the page comes back after a while.
  const lastLoad = useRef(Date.now());
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > 10 * 60000) { lastLoad.current = Date.now(); loadCat(); call('me').then(setMe).catch(() => {}); } };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [loadCat, setMe]);
  const pick = (t) => { setTab(t); setOpen(null); window.scrollTo(0, 0); };
  const pending = me.leaves.filter((l) => l.status === 'pending').length;
  const first = me.promoter.name.split(' ')[0];
  const inProduct = tab === 'show' && open;
  return (
    <>
      <header className="pp-head">
        <div className="pp-head-in">
          {inProduct
            ? <button type="button" onClick={() => setOpen(open.view === 'compare' ? { ...open, view: 'detail' } : null)} style={{ display: 'flex', alignItems: 'center', gap: 6, border: 0, background: 'none', padding: '8px 0', cursor: 'pointer' }}><ArrowLeft size={18} /><Data color={C.ch} size={12}>{open.view === 'compare' ? shortName(open.product) : 'Products'}</Data></button>
            : <Wordmark height={16} />}
          <nav className="pp-tabs-top" aria-label="Sections">
            {TABS.map(([id, l, I]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => pick(id)}><I size={15} />{id === 'off' && pending ? `${l} · ${pending}` : l}</button>)}
          </nav>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div style={{ textAlign: 'right', minWidth: 0 }}>
              <Text size={13} weight={500} lh={1.1} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{first}</Text>
              <Data size={9} style={{ whiteSpace: 'nowrap' }}>{me.today.in ? `In since ${time(me.today.firstIn)}` : me.promoter.store || 'EDT'}</Data>
            </div>
            <button type="button" aria-label="Sign out" title="Sign out" onClick={() => { if (window.confirm('Sign out of this phone?')) signOut(); }} style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', border: `1px solid ${C.line}`, background: C.wh, cursor: 'pointer' }}><LogOut size={15} /></button>
          </div>
        </div>
      </header>
      <main className="pp-wrap">
        {tab === 'show' && (err && !cat ? <Problem text={err} retry={loadCat} /> : !cat ? <Data>Loading products…</Data>
          : <Show cat={cat} open={open} setOpen={setOpen} />)}
        {tab === 'today' && <Today me={me} setMe={setMe} />}
        {tab === 'month' && <Month me={me} setMe={setMe} />}
        {tab === 'off' && <TimeOff me={me} setMe={setMe} />}
      </main>
      {!inProduct && (
        <nav className="pp-tabs" aria-label="Sections">
          {TABS.map(([id, l, I]) => (
            <button key={id} type="button" className="pp-tab" aria-current={tab === id ? 'page' : undefined} onClick={() => pick(id)}>
              <I size={20} strokeWidth={tab === id ? 2.2 : 1.6} /><span style={{ ...MONO, fontSize: 10, textTransform: 'uppercase' }}>{l}</span>
              {id === 'off' && pending > 0 && <span className="pp-badge">{pending}</span>}
              {id === 'today' && !me.today.in && !me.today.lastOut && <span className="pp-badge" style={{ background: C.or }}>!</span>}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}

const Problem = ({ text, retry }) => (
  <div style={{ padding: '40px 0', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
    <Text color={C.clay}>{text}</Text>{retry && <Btn kind="light" h={44} onClick={retry}>Try again</Btn>}
  </div>
);

// ============================================================
// Show: products for customers
// ============================================================
function Show({ cat, open, setOpen }) {
  const live = useLiveOffers(cat.offers || []);
  const products = useMemo(() => applyOffers(cat.products || [], live), [cat.products, live]);
  const banner = bannerOf(live);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const cats = useMemo(() => ['all', ...new Set(products.map((p) => p.category).filter(Boolean))], [products]);
  const shown = products.filter((p) => (kind === 'all' || p.category === kind) && (!q || `${p.title} ${p.tagline || ''}`.toLowerCase().includes(q.toLowerCase())));
  useEffect(() => { window.scrollTo(0, 0); }, [open?.product?.id, open?.view]);
  if (open) {
    const p = products.find((x) => x.id === open.product.id) || open.product;
    return open.view === 'compare'
      ? <Compare product={p} />
      : <Detail product={p} library={cat.library || []} store={cat.store} whatsapp={cat.whatsapp} shopUrl={cat.shopUrl} onCompare={() => setOpen({ product: p, view: 'compare' })} />;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {banner && <div style={{ display: 'flex', alignItems: 'stretch', flexWrap: 'wrap' }}><Bar h={30}>{banner.title || 'Offer'}</Bar>{banner.subtitle && <span style={{ background: C.star, padding: '6px 10px', display: 'flex', alignItems: 'center' }}><Data color={C.ch} size={11}>{banner.subtitle}</Data></span>}</div>}
      <div>
        <Data size={11}>{cat.store ? `EDT ${cat.store.name} · ${products.length} products` : `${products.length} products`}</Data>
        <Display size={32} style={{ marginTop: 4 }}>On display today.</Display>
      </div>
      {products.length > 10 && <label className="pp-search"><Search size={16} color={C.clay} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" />{q && <button type="button" aria-label="Clear" onClick={() => setQ('')} style={{ border: 0, background: 'none', padding: 4 }}><X size={15} /></button>}</label>}
      {cats.length > 2 && <div className="pp-chips">{cats.map((c) => <button key={c} type="button" className="pp-chip" aria-pressed={kind === c} onClick={() => setKind(c)}>{c === 'all' ? 'All' : c === 'beauty' ? 'Beauty' : c === 'kitchen' ? 'Kitchen' : c}</button>)}</div>}
      {shown.length === 0 ? <Text color={C.clay}>{products.length ? 'No products match.' : 'No products are switched on yet.'}</Text> : (
        <div className="pp-grid">
          {shown.map((p) => (
            <button key={p.id} type="button" className="pp-card edt-press" onClick={() => setOpen({ product: p, view: 'detail' })}>
              <div className="pp-pic"><Img src={p.cutout || sized(p.image, 520)} fit="contain" pos={p.cutout ? 'center bottom' : 'center'} style={{ position: 'absolute', inset: p.cutout ? '6% 6% 0' : '6%', background: 'transparent' }} /></div>
              <Text size={16} weight={500} lh={1.2} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>{shortName(p)}</Text>
              <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', marginTop: -2 }}>
                <Data color={p.offerLabel ? C.or : C.ch} size={13}>{formatPrice(p.price)}</Data>
                {p.compareAt > p.price && <Data size={11} style={{ textDecoration: 'line-through' }}>{formatPrice(p.compareAt)}</Data>}
              </span>
              {p.offerLabel && <Data color={C.or} size={10} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>{p.offerLabel}</Data>}
              {p.tagline && <Text size={13} color={C.clay} lh={1.3} style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.tagline}</Text>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function useCountdown(endsAt) {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!Number.isFinite(end)) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [end]);
  if (!Number.isFinite(end)) return null;
  const left = Math.max(0, end - now); const two = (n) => String(n).padStart(2, '0');
  const d = Math.floor(left / 864e5); const h = Math.floor((left % 864e5) / 36e5); const m = Math.floor((left % 36e5) / 6e4); const s = Math.floor((left % 6e4) / 1e3);
  return d > 0 ? `${d}d ${two(h)}h` : `${two(h)}:${two(m)}:${two(s)}`;
}

// The product page is built for showing a customer: the product on white at the
// top, then big tiles for the proof a customer asks for — photos, real videos,
// test reports, the comparison and reviews — each opening full screen so the
// phone can be turned towards the customer.
function Detail({ product: p, library, store, whatsapp, shopUrl, onCompare }) {
  const hero = [...new Set([p.cutout, p.image, ...(p.images || [])].filter(Boolean))];
  const photos = [...new Set([...(p.images || []), p.image].filter(Boolean))];
  const [at, setAt] = useState(0);
  const gal = useRef(null);
  const onScroll = () => { const g = gal.current; if (g) setAt(Math.round(g.scrollLeft / g.clientWidth)); };
  const goPic = (k) => { const g = gal.current; if (g) g.scrollTo({ left: k * g.clientWidth, behavior: 'smooth' }); setAt(k); };
  const vids = (p.videoIds || []).map((id) => library.find((v) => v.id === id)).filter(Boolean);
  const reviews = p.reviews || [];
  const reports = (p.reports || []).filter((r) => r.pages?.length || r.pdf);
  const [full, setFull] = useState(null); // { kind: 'photos'|'videos'|'report'|'reports'|'reviews', start }
  const [send, setSend] = useState(false);
  const pts = points(p);
  const left = useCountdown(p.offerTimer ? p.offerEndsAt : null);
  const canCompare = (p.specs || []).some((r) => r.alt || r.alt2);
  const was = p.compareAt && p.compareAt > p.price ? formatPrice(p.compareAt) : null;
  const tiles = [
    photos.length > 0 && { id: 'photos', label: 'Photos', count: photos.length, img: sized(photos[Math.min(1, photos.length - 1)], 600), open: () => setFull({ kind: 'photos', start: 0 }) },
    vids.length > 0 && { id: 'videos', label: 'Real videos', count: vids.length, img: vids[0].thumb, play: true, open: () => setFull({ kind: 'videos', start: 0 }) },
    reports.length > 0 && { id: 'reports', label: reports.length === 1 ? 'Test report' : 'Test reports', count: reports.length, img: reports[0].pages?.[0], doc: true, open: () => setFull(reports.length === 1 ? { kind: 'report', report: reports[0] } : { kind: 'reports' }) },
    canCompare && { id: 'compare', label: 'Compare', sub: `vs ${p.compareLabel || 'the usual'}`, img: p.compareImage || null, cmp: true, open: onCompare },
    reviews.length > 0 && { id: 'reviews', label: 'Reviews', sub: p.rating ? `${p.rating.toFixed(1)} ★ · ${p.reviewCount}` : `${reviews.length}`, img: reviews.find((r) => r.photos?.[0])?.photos?.[0] || null, open: () => setFull({ kind: 'reviews' }) },
  ].filter(Boolean);
  return (
    <div className="pp-detail">
      <div className="pp-detail-pics">
        <div className="pp-hero" ref={gal} onScroll={onScroll}>
          {hero.map((u, k) => (
            <button key={u} type="button" aria-label="Open photos" onClick={() => setFull({ kind: 'photos', start: Math.max(0, photos.indexOf(u)) })} style={{ border: 0, padding: 0, background: C.wh, cursor: 'zoom-in' }}>
              <Img src={sized(u, 1000)} fit="contain" pos={u === p.cutout ? 'center bottom' : 'center'} style={{ position: 'absolute', inset: u === p.cutout ? '8% 6% 0' : '3%', background: 'transparent' }} />
              {k === 0 && hero.length > 1 && <span style={{ position: 'absolute', right: 10, bottom: 10, background: 'rgba(255,255,255,.9)', padding: '4px 8px', border: `1px solid ${C.line}` }}><Data color={C.ch} size={10}>{`1 / ${hero.length}`}</Data></span>}
            </button>
          ))}
        </div>
        {hero.length > 1 && <div className="pp-dots" aria-hidden>{hero.slice(0, 12).map((u, k) => <span key={u} data-on={k === Math.min(at, 11)} onClick={() => goPic(k)} />)}</div>}
      </div>

      <div className="pp-info">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {p.tagline && <Data size={11}>{p.tagline}</Data>}
          <Display size={p.title.length > 24 ? 32 : 40}>{shortName(p)}</Display>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <Text size={28} lh={1}>{formatPrice(p.price)}</Text>
            {was && <Text size={17} color={C.clay} lh={1} style={{ textDecoration: 'line-through' }}>{was}</Text>}
            <Data size={10}>Incl. taxes</Data>
          </div>
          {p.offerLabel && <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><Bar h={26}>{p.offerLabel}</Bar>{left && <Data color={C.or} size={11} style={{ fontVariantNumeric: 'tabular-nums' }}>{`Ends in ${left}`}</Data>}</div>}
          {p.rating ? <button type="button" onClick={() => reviews.length && setFull({ kind: 'reviews' })} style={{ display: 'flex', alignItems: 'center', gap: 8, border: 0, background: 'none', padding: 0, cursor: reviews.length ? 'pointer' : 'default', alignSelf: 'flex-start' }}><Stars value={p.rating} size={15} /><Data color={C.ch} size={11}>{`${p.rating.toFixed(1)} · ${p.reviewCount} reviews`}</Data></button> : null}
        </div>

        {tiles.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Data color={C.ch} size={11}>Show the customer</Data>
            <div className="pp-tiles">
              {tiles.map((t) => (
                <button key={t.id} type="button" className="pp-tile edt-press" onClick={t.open}>
                  <div className="pp-tile-pic" data-dark={Boolean(t.play)}>
                    {t.img ? <Img src={t.img} fit={t.doc || t.cmp ? 'contain' : 'cover'} pos={t.doc ? 'top' : 'center'} style={{ position: 'absolute', inset: t.doc || t.cmp ? 8 : 0, background: 'transparent' }} />
                      : t.cmp ? <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><Columns3 size={30} color={C.clay} /></span>
                        : t.id === 'reviews' ? <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><span style={{ ...SANS, fontSize: 40, fontWeight: 300 }}>{p.rating ? p.rating.toFixed(1) : '★'}</span></span> : null}
                    {t.play && <span className="pp-play" />}
                    {t.doc && <span style={{ position: 'absolute', left: 8, top: 8, background: C.ch, color: C.wh, padding: '3px 6px', display: 'flex', gap: 4, alignItems: 'center' }}><FileText size={11} /><Data color={C.wh} size={9}>PDF</Data></span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, width: '100%' }}>
                    <Text size={15} weight={500} lh={1.2} style={{ flex: 1, minWidth: 0 }}>{t.label}</Text>
                    <Data color={C.ch} size={11}>{t.count != null ? t.count : ''}</Data>
                  </div>
                  {t.sub && <Data size={10} style={{ marginTop: -4 }}>{t.sub}</Data>}
                </button>
              ))}
            </div>
          </div>
        )}

        {pts.length > 0 && (
          <div className="pp-sec">
            <Data color={C.ch} size={11}>Why it’s different</Data>
            {pts.map((t, k) => <div key={t} style={{ display: 'flex', gap: 12 }}><Data color={p.category === 'beauty' ? '#7C8A00' : C.or} size={12} style={{ paddingTop: 3 }}>{String(k + 1).padStart(2, '0')}</Data><Text size={15} lh={1.45}>{t}</Text></div>)}
          </div>
        )}

        {p.description && (
          <details className="pp-sec">
            <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}><Data color={C.ch} size={11}>Full details</Data><Plus size={16} /></summary>
            <Text size={14} color={C.clay} lh={1.6} style={{ whiteSpace: 'pre-line', marginTop: 10 }}>{p.description}</Text>
          </details>
        )}
        {p.handle && <a href={`${shopUrl}/products/${p.handle}`} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.ch, textDecoration: 'none' }}><Globe size={15} /><Data color={C.ch} size={11}>Open on edtworld.com</Data></a>}

        <div className="pp-act">
          <Btn kind="dark" h={52} style={{ flex: 1, padding: '0 12px' }} icon={<Send size={17} />} onClick={() => setSend(true)}>Send to customer</Btn>
        </div>
      </div>

      {full?.kind === 'photos' && <PhotoViewer photos={photos} start={full.start} title={shortName(p)} onClose={() => setFull(null)} />}
      {full?.kind === 'videos' && <Reels videos={vids} start={full.start} title={shortName(p)} onClose={() => setFull(null)} />}
      {full?.kind === 'reports' && <ReportList reports={reports} title={shortName(p)} onPick={(r) => setFull({ kind: 'report', report: r, back: 'reports' })} onClose={() => setFull(null)} />}
      {full?.kind === 'report' && <ReportPages report={full.report} onClose={() => setFull(full.back ? { kind: full.back } : null)} />}
      {full?.kind === 'reviews' && <ReviewsView product={p} reviews={reviews} onClose={() => setFull(null)} />}
      {send && <SendSheet product={p} store={store} whatsapp={whatsapp} onClose={() => setSend(false)} />}
    </div>
  );
}

// Full screen layer with a close button. Locks the page behind it.
function Full({ title, sub, dark, onClose, children, right }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; }; }, [onClose]);
  const fg = dark ? C.wh : C.ch;
  return (
    <div className="pp-full" style={{ background: dark ? '#000' : C.wh }} role="dialog" aria-label={title}>
      <div className="pp-full-bar" style={{ color: fg, background: dark ? 'linear-gradient(rgba(0,0,0,.6), rgba(0,0,0,0))' : C.wh, borderBottom: dark ? 0 : `1px solid ${C.line}` }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text size={16} weight={500} color={fg} lh={1.2} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</Text>
          {sub && <Data color={dark ? '#CFC8C0' : C.clay} size={10}>{sub}</Data>}
        </div>
        {right}
        <button type="button" aria-label="Close" onClick={onClose} style={{ width: 44, height: 44, flex: 'none', border: dark ? 0 : `1px solid ${C.line}`, borderRadius: dark ? '50%' : 0, background: dark ? 'rgba(255,255,255,.18)' : C.wh, color: fg, display: 'grid', placeItems: 'center', cursor: 'pointer' }}><X size={20} /></button>
      </div>
      {children}
    </div>
  );
}

// Swipe through photos; tap a photo to zoom in, drag to look around, tap again to zoom out.
function PhotoViewer({ photos, start, title, onClose }) {
  const strip = useRef(null);
  const [at, setAt] = useState(start);
  const [zoom, setZoom] = useState(false);
  useEffect(() => { const g = strip.current; if (g) g.scrollLeft = start * g.clientWidth; }, [start]);
  const onScroll = () => { const g = strip.current; if (g && !zoom) setAt(Math.round(g.scrollLeft / g.clientWidth)); };
  const go = (k) => { setZoom(false); const g = strip.current; if (g) g.scrollTo({ left: k * g.clientWidth, behavior: 'smooth' }); setAt(k); };
  return (
    <Full title={title} sub={`Photo ${at + 1} of ${photos.length}${zoom ? ' · tap to zoom out' : ' · tap to zoom'}`} onClose={onClose}>
      {zoom ? (
        <div style={{ flex: 1, overflow: 'auto', background: C.wh }} onClick={() => setZoom(false)}>
          <img src={sized(photos[at], 2000)} alt="" style={{ width: '220%', maxWidth: 'none', display: 'block' }} />
        </div>
      ) : (
        <div ref={strip} className="pp-photos" onScroll={onScroll}>
          {photos.map((u) => <div key={u} onClick={() => setZoom(true)}><Img src={sized(u, 1400)} fit="contain" style={{ position: 'absolute', inset: 8, background: 'transparent' }} /></div>)}
        </div>
      )}
      {photos.length > 1 && (
        <div className="pp-thumbs">
          {photos.map((u, k) => <button key={u} type="button" aria-label={`Photo ${k + 1}`} onClick={() => go(k)} style={{ width: 52, height: 52, flex: 'none', padding: 0, border: 0, outline: k === at ? `2px solid ${C.ch}` : `1px solid ${C.line}`, outlineOffset: -1, background: C.wh, position: 'relative', cursor: 'pointer' }}><Img src={sized(u, 160)} fit="cover" style={{ position: 'absolute', inset: 2 }} /></button>)}
        </div>
      )}
    </Full>
  );
}

// Customer videos, one at a time, full screen; swipe up for the next one.
function Reels({ videos, start, title, onClose }) {
  const box = useRef(null);
  const refs = useRef([]);
  const [at, setAt] = useState(start);
  const [muted, setMuted] = useState(false);
  useEffect(() => { const b = box.current; if (b) b.scrollTop = start * b.clientHeight; }, [start]);
  const onScroll = () => { const b = box.current; if (b) setAt(Math.round(b.scrollTop / b.clientHeight)); };
  useEffect(() => {
    refs.current.forEach((v, k) => {
      if (!v) return;
      if (k === at) {
        v.muted = muted;
        v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}); });
      } else { v.pause(); v.currentTime = 0; }
    });
  }, [at, muted]);
  const next = () => { const b = box.current; if (b && at < videos.length - 1) b.scrollTo({ top: (at + 1) * b.clientHeight, behavior: 'smooth' }); };
  return (
    <Full dark title={title} sub={`Real video ${at + 1} of ${videos.length}${videos.length > 1 ? ' · swipe up for the next' : ''}`} onClose={onClose}
      right={<button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Sound on' : 'Sound off'} style={{ ...MONO, height: 44, padding: '0 12px', borderRadius: 22, border: 0, background: 'rgba(255,255,255,.18)', color: C.wh, fontSize: 11, textTransform: 'uppercase', cursor: 'pointer', flex: 'none' }}>{muted ? 'Sound off' : 'Sound on'}</button>}>
      <div ref={box} className="pp-reels" onScroll={onScroll}>
        {videos.map((v, k) => (
          <div key={v.id} className="pp-reel">
            {v.thumb && <Img src={v.thumb} style={{ position: 'absolute', inset: -40, filter: 'blur(36px) brightness(.45)', transform: 'scale(1.1)' }} />}
            <video ref={(el) => { refs.current[k] = el; }} src={Math.abs(k - at) <= 1 ? v.url : undefined} poster={v.thumb || undefined} playsInline loop={videos.length === 1} onEnded={next} preload="metadata"
              onClick={(e) => { const el = e.currentTarget; if (el.paused) el.play().catch(() => {}); else el.pause(); }}
              style={{ position: 'relative', width: '100%', height: '100%', objectFit: 'contain' }} />
            {(v.credit || v.name) && <span style={{ position: 'absolute', left: 16, bottom: 'calc(20px + env(safe-area-inset-bottom))', right: 16 }}><Data color={C.wh} size={11}>{v.credit || v.name}</Data></span>}
          </div>
        ))}
      </div>
    </Full>
  );
}

function ReportList({ reports, title, onPick, onClose }) {
  return (
    <Full title={`${title} · test reports`} sub={`${reports.length} reports`} onClose={onClose}>
      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        <div className="pp-tiles">
          {reports.map((r) => (
            <button key={r.id} type="button" className="pp-tile edt-press" onClick={() => onPick(r)}>
              <div className="pp-tile-pic" style={{ aspectRatio: '3/4' }}><Img src={r.pages?.[0]} fit="cover" style={{ position: 'absolute', inset: 0, objectPosition: 'top' }} /></div>
              <Text size={15} weight={500} lh={1.25}>{r.title}</Text>
              {(r.lab || r.date) && <Data size={10}>{[r.lab, r.date].filter(Boolean).join(' · ')}</Data>}
            </button>
          ))}
        </div>
      </div>
    </Full>
  );
}

// Report pages, readable on a phone: tap a page to zoom in.
function ReportPages({ report: r, onClose }) {
  const [zoom, setZoom] = useState(false);
  return (
    <Full title={r.title} sub={[r.lab, r.date, r.pages?.length ? `${r.pages.length} page${r.pages.length === 1 ? '' : 's'}` : null, zoom ? 'tap to zoom out' : 'tap to zoom'].filter(Boolean).join(' · ')} onClose={onClose}
      right={r.pdf ? <a href={r.pdf} target="_blank" rel="noreferrer" style={{ ...MONO, height: 44, padding: '0 12px', border: `1px solid ${C.line}`, display: 'flex', alignItems: 'center', fontSize: 11, textTransform: 'uppercase', color: C.ch, textDecoration: 'none', flex: 'none' }}>PDF</a> : null}>
      <div onClick={() => setZoom((z) => !z)} style={{ flex: 1, overflow: 'auto', background: C.star, padding: 10, display: 'flex', flexDirection: 'column', alignItems: zoom ? 'flex-start' : 'center', gap: 10 }}>
        {(r.pages || []).map((u, k) => <img key={u} src={u} alt={`Page ${k + 1}`} style={{ width: zoom ? '200%' : '100%', maxWidth: zoom ? 'none' : 900, height: 'auto', background: C.wh, boxShadow: '0 1px 3px rgba(0,0,0,.12)', flex: 'none' }} />)}
        {!r.pages?.length && r.pdf && <a href={r.pdf} target="_blank" rel="noreferrer"><Btn kind="dark" h={48}>Open the PDF</Btn></a>}
      </div>
    </Full>
  );
}

function ReviewsView({ product: p, reviews, onClose }) {
  return (
    <Full title={`${shortName(p)} · reviews`} sub={p.rating ? `${p.rating.toFixed(1)} out of 5 · ${p.reviewCount} reviews on edtworld.com` : null} onClose={onClose}>
      <div style={{ flex: 1, overflow: 'auto' }}>
        <div style={{ maxWidth: 720, margin: '0 auto', padding: '8px 16px 32px' }}>
          {reviews.map((r) => (
            <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '16px 0', borderBottom: `1px solid ${C.line}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><Stars value={r.rating} size={14} /><Data color={C.ch} size={11}>{r.author}</Data>{r.verified && <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><BadgeCheck size={13} color={C.ok} /><Data size={10}>Verified buyer</Data></span>}</div>
              <Text size={16} lh={1.5} style={{ whiteSpace: 'pre-line' }}>{r.text}</Text>
              {r.photos?.length > 0 && <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>{r.photos.map((u) => <div key={u} style={{ width: 110, height: 110, flex: 'none', position: 'relative', background: C.star }}><Img src={u} style={{ position: 'absolute', inset: 0 }} /></div>)}</div>}
            </div>
          ))}
        </div>
      </div>
    </Full>
  );
}

// ---------- compare ----------
function Compare({ product: p }) {
  const alts = [['alt', p.compareLabel, p.compareImage], ['alt2', p.compareLabel2, p.compareImage2]]
    .filter(([k]) => (p.specs || []).some((r) => r[k]))
    .map(([k, title, image]) => ({ key: k, title: title || 'Typical alternative', image }));
  const cols = [{ key: 'value', title: shortName(p), image: p.cutout || sized(p.image, 400), self: true }, ...alts];
  const rows = (p.specs || []).filter((r) => r.label);
  const cell = (v, self) => {
    if (isYes(v)) return <span aria-label="Yes" style={{ width: 26, height: 26, borderRadius: '50%', background: self ? C.or : C.ch, display: 'inline-grid', placeItems: 'center' }}><Check size={15} color={C.wh} strokeWidth={3} /></span>;
    if (isNo(v)) return <span aria-label="No" style={{ width: 26, height: 26, display: 'inline-grid', placeItems: 'center' }}><X size={18} color={C.clay} strokeWidth={1.6} /></span>;
    return <span style={{ color: self ? C.ch : C.clay, fontWeight: self ? 500 : 400, overflowWrap: 'anywhere' }}>{v || '—'}</span>;
  };
  const n = cols.length;
  return (
    <div className="edt-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div><Data size={11}>Compare</Data><Display size={30} style={{ marginTop: 4 }}>{`${shortName(p)} vs the usual.`}</Display></div>
      <div className="pp-cmp" style={{ '--n': n }}>
        <div className="pp-cmp-row" style={{ position: 'sticky', top: 56, background: C.wh, zIndex: 2, borderBottom: `1px solid ${C.ch}`, gridTemplateColumns: undefined }}>
          <div className="pp-cmp-label" style={{ padding: 0 }} />
          {cols.map((c) => (
            <div key={c.key} className="pp-cmp-cell" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6, background: c.self ? '#FBF7F1' : 'transparent' }}>
              <div style={{ position: 'relative', width: '100%', aspectRatio: '1/1', maxHeight: 130 }}>{c.image ? <Img src={c.image} fit="contain" style={{ position: 'absolute', inset: 4, background: 'transparent' }} /> : <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><Data size={10}>Typical</Data></span>}</div>
              <Text size={14} weight={c.self ? 600 : 400} lh={1.2}>{c.title}</Text>
              {c.self && <Data color={C.ch} size={11}>{formatPrice(p.price)}</Data>}
            </div>
          ))}
        </div>
        {rows.map((r) => (
          <div key={r.label} className="pp-cmp-row">
            <div className="pp-cmp-label"><Text size={13} weight={600} lh={1.25} style={{ textTransform: 'uppercase', letterSpacing: '0.01em' }}>{r.label}</Text></div>
            {cols.map((c) => <div key={c.key} className="pp-cmp-cell" style={{ background: c.self ? '#FBF7F1' : 'transparent' }}>{cell(r[c.key], c.self)}</div>)}
          </div>
        ))}
      </div>
      {!rows.length && <Text color={C.clay}>No comparison details yet.</Text>}
      <style>{`@media (max-width: 599px) { .pp-cmp-row { grid-template-columns: repeat(${n}, minmax(0, 1fr)); } }`}</style>
    </div>
  );
}

// ---------- send to customer ----------
function Sheet({ title, onClose, children }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; }; }, [onClose]);
  return (
    <div className="pp-sheet-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pp-sheet" role="dialog" aria-label={title}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Text size={20} lh={1.2} style={{ flex: 1 }}>{title}</Text>
          <button type="button" aria-label="Close" onClick={onClose} style={{ width: 40, height: 40, border: `1px solid ${C.line}`, background: C.wh, display: 'grid', placeItems: 'center', cursor: 'pointer', flex: 'none' }}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SendSheet({ product: p, whatsapp, onClose }) {
  const [mode, setMode] = useState('qr');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [ok, setOk] = useState(true);
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(null);
  useEffect(() => { call('lead', { productId: p.id, qrOnly: true }).then((d) => setUrl(d.url)).catch((e) => setErr(e.message)); }, [p.id]);
  const mobile = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const d = await call('lead', { productId: p.id, name, phone, offersOk: ok }); setUrl(d.url); setDone(d); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const waText = `Hi ${name.trim().split(' ')[0] || ''}, here is ${shortName(p)} from EDT, with the store offer: ${url}`;
  return (
    <Sheet title={`Send ${shortName(p)}`} onClose={onClose}>
      <div style={{ display: 'flex', border: `1px solid ${C.line}` }}>
        {[['qr', 'Show QR'], ['number', 'Their number']].map(([id, l]) => <button key={id} type="button" onClick={() => setMode(id)} style={{ ...MONO, flex: 1, height: 42, border: 0, fontSize: 12, textTransform: 'uppercase', background: mode === id ? C.ch : C.wh, color: mode === id ? C.wh : C.ch, cursor: 'pointer' }}>{l}</button>)}
      </div>
      {mode === 'qr' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '6px 0' }}>
          {url ? <QR url={url} size={Math.min(240, (typeof window !== 'undefined' ? window.innerWidth : 360) - 100)} /> : <div style={{ width: 220, height: 220, background: C.star }} />}
          <Text size={14} color={C.clay} lh={1.45} style={{ textAlign: 'center', maxWidth: 320 }}>The customer scans this with their phone camera to open {shortName(p)} with the store offer.</Text>
          {url && navigator.share && <Btn kind="light" h={44} icon={<Share2 size={16} />} onClick={() => navigator.share({ title: shortName(p), url }).catch(() => {})}>Share link</Btn>}
        </div>
      )}
      {mode === 'number' && (done ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Text size={16} lh={1.45}>{done.whatsapp === 'sent' ? `Sent on WhatsApp to ${mobile}.` : `Saved. ${whatsapp ? 'WhatsApp didn’t go through — ' : ''}Send it from your WhatsApp:`}</Text>
          {done.whatsapp !== 'sent' && <a href={`https://wa.me/91${mobile}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}><Btn kind="dark" h={50} icon={<Send size={16} />} style={{ width: '100%' }}>Open WhatsApp</Btn></a>}
          <Btn kind="light" h={44} onClick={() => { setDone(null); setName(''); setPhone(''); }}>Another customer</Btn>
        </div>
      ) : (
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="pp-field"><Data size={11}>Customer’s name</Data><input className="pp-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
          <label className="pp-field"><Data size={11}>Mobile number</Data><input className="pp-input" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 15))} inputMode="tel" autoComplete="off" placeholder="10 digits" /></label>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, accentColor: C.ch }} /><Text size={14} color={C.clay} lh={1.4}>The customer is happy to get offers from EDT on WhatsApp</Text></label>
          {err && <Text size={14} color={C.or}>{err}</Text>}
          <Btn kind="dark" h={50} type="submit" icon={<Send size={16} />} disabled={busy || name.trim().length < 2 || !/^[6-9]\d{9}$/.test(mobile)}>{busy ? 'Sending…' : whatsapp ? 'Send on WhatsApp' : 'Save and send'}</Btn>
          <Data size={10}>Saved as a lead under Insights, with your name.</Data>
        </form>
      ))}
      {mode === 'qr' && err && <Text size={14} color={C.or}>{err}</Text>}
    </Sheet>
  );
}

// ============================================================
// Today: check in / out, target, today's report
// ============================================================
function Target({ target, units, value }) {
  if (!target) return <Text size={14} color={C.clay}>No target set yet — your manager sets it in the dashboard.</Text>;
  const isValue = target.type === 'value';
  const got = isValue ? value : units;
  const pct = Math.min(100, Math.round((got / target.value) * 100));
  const left = Math.max(0, target.value - got);
  const show = (v) => (isValue ? formatPrice(v) : num(v));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ ...SANS, fontWeight: 300, fontSize: 40, letterSpacing: '-0.04em', lineHeight: 1 }}>{show(got)}</span>
        <Text size={15} color={C.clay} lh={1}>{`of ${show(target.value)}${isValue ? '' : ' units'}`}</Text>
        <Data color={pct >= 100 ? C.ok : C.ch} size={12} style={{ marginLeft: 'auto' }}>{`${pct}%`}</Data>
      </div>
      <div style={{ height: 8, background: C.line }}><div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? C.ok : C.or, transition: 'width .4s' }} /></div>
      <Data size={11}>{left ? `${show(left)}${isValue ? '' : ' more'} to reach this month’s target` : 'Target reached this month'}</Data>
    </div>
  );
}

function Today({ me, setMe }) {
  const [snap, setSnap] = useState(false);
  const [rep, setRep] = useState(false);
  const [done, setDone] = useState(null);
  const first = me.promoter.name.split(' ')[0];
  const r = me.today.report;
  const hour = new Date().getHours();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <Data size={11}>{dShort(me.today.day)}{me.promoter.store ? ` · EDT ${me.promoter.store}` : ''}</Data>
        <Display size={32} style={{ marginTop: 4 }}>{`Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${first}.`}</Display>
      </div>
      <div className="pp-cards">
        <div className="pp-box pp-wide" style={{ background: me.today.in ? C.star : C.ch, color: me.today.in ? C.ch : C.wh }}>
          <Data color={me.today.in ? C.clay : C.dune} size={11}>Attendance</Data>
          <Text size={20} color={me.today.in ? C.ch : C.wh} lh={1.25}>
            {done ? `${done.kind === 'in' ? 'Checked in' : 'Checked out'} at ${time(done.at)}${done.late ? ' · after shift start' : ''}`
              : me.today.in ? `In since ${time(me.today.firstIn)}` : me.today.lastOut ? `Checked out at ${time(me.today.lastOut)}` : 'Not checked in yet'}
          </Text>
          {me.promoter.shiftStart && <Data color={me.today.in ? C.clay : C.dune} size={10}>{`Shift starts ${me.promoter.shiftStart}`}</Data>}
          <Btn kind={me.today.in ? 'dark' : 'lime'} h={52} icon={<Camera size={18} />} onClick={() => setSnap(true)} style={{ marginTop: 4 }}>{me.today.in ? 'Check out' : 'Check in'}</Btn>
        </div>
        <div className="pp-box">
          <Data size={11}>{`Your target · ${monthName(me.month.key, true)}`}</Data>
          <Target target={me.promoter.target} units={me.month.units} value={me.month.value} />
        </div>
        <div className="pp-box">
          <Data size={11}>Today’s report</Data>
          <Text size={16} lh={1.35}>{r ? `${r.units} unit${r.units === 1 ? '' : 's'} · ${r.interactions} people${r.competitor_notes ? ' · competitor notes' : ''}` : 'Not filled in yet'}</Text>
          <Btn kind={r ? 'light' : 'dark'} h={46} icon={<Pencil size={15} />} onClick={() => setRep(true)}>{r ? 'Edit report' : 'Fill in'}</Btn>
        </div>
        <div className="pp-box">
          <Data size={11}>This month</Data>
          <div className="pp-stats">
            <Stat k="Units" v={num(me.month.units)} />
            <Stat k="People" v={num(me.month.interactions)} />
            <Stat k="Days" v={num(me.month.days)} />
          </div>
          <Data size={10}>{formatPrice(me.month.value) || '₹0'} sold</Data>
        </div>
      </div>
      {snap && <Selfie checkingOut={me.today.in} onClose={() => setSnap(false)} onDone={(d) => { setSnap(false); setDone(d); setMe(d.me); if (d.kind === 'out') setRep(true); }} />}
      {rep && <ReportSheet me={me} onClose={() => setRep(false)} onSaved={(m) => { setMe(m); setRep(false); }} />}
    </div>
  );
}

const Stat = ({ k, v }) => <div><div style={{ ...SANS, fontWeight: 300, fontSize: 26, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{v}</div><Data size={10}>{k}</Data></div>;

// Camera + location for checking in from a phone. Browsers only show their
// "Allow" prompt after a tap on the page, and stay quiet once a site was blocked,
// so the request is made from a button and every failure says how to fix it.
const UA = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const IN_APP = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|; wv\)/i.test(UA);
const IOS = /iPhone|iPad|iPod/i.test(UA);
const unblockHelp = (what) => (IOS
  ? `${what} is blocked. On iPhone: Settings → Safari (or Chrome) → ${what} → Allow, and Settings → Privacy → Location Services → on. Then come back and tap Try again.`
  : `${what} is blocked for this site. Tap the icon left of store.edtlife.com in the address bar → Permissions → ${what} → Allow. Then tap Try again.`);

function Selfie({ checkingOut, onClose, onDone }) {
  const video = useRef(null); const stream = useRef(null); const where = useRef(null);
  const [cam, setCam] = useState('idle'); // idle | starting | on | denied | missing | busy | off
  const [geo, setGeo] = useState('idle'); // idle | finding | ok | denied | unavailable | off
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');

  const findMe = useCallback(() => {
    if (!navigator.geolocation) { setGeo('off'); return; }
    setGeo('finding');
    navigator.geolocation.getCurrentPosition(
      (pos) => { where.current = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }; setGeo('ok'); },
      (e) => setGeo(e.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  }, []);
  const startCam = useCallback(() => {
    if (!navigator.mediaDevices?.getUserMedia) { setCam('off'); return; }
    setCam('starting');
    stream.current?.getTracks().forEach((t) => t.stop());
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } }, audio: false })
      .then((s) => { stream.current = s; setCam('on'); requestAnimationFrame(() => { if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}); } }); })
      .catch((e) => setCam(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? 'missing' : e?.name === 'NotReadableError' ? 'busy' : 'off'));
  }, []);
  // Both prompts from the same tap.
  const allow = () => { setErr(''); findMe(); startCam(); };

  // Already allowed before? Start straight away, no tap needed.
  useEffect(() => {
    let dead = false;
    const q = (name) => (navigator.permissions?.query ? navigator.permissions.query({ name }).then((r) => r.state).catch(() => 'prompt') : Promise.resolve('prompt'));
    Promise.all([q('camera'), q('geolocation')]).then(([c, g]) => {
      if (dead) return;
      if (g === 'granted') findMe(); else if (g === 'denied') setGeo('denied');
      if (c === 'granted') startCam(); else if (c === 'denied') setCam('denied');
    });
    return () => { dead = true; stream.current?.getTracks().forEach((t) => t.stop()); };
  }, [findMe, startCam]);
  useEffect(() => { if (cam === 'on' && video.current && stream.current && !video.current.srcObject) { video.current.srcObject = stream.current; video.current.play().catch(() => {}); } }, [cam]);

  const send = async (blob) => {
    if (!where.current) { setErr('Your location is needed to check in from your phone.'); return; }
    setBusy(true); setErr('');
    try { onDone(await call('attend', { imageBase64: await blobToBase64(blob), mime: blob.type, ...where.current })); } catch (x) { setErr(x.message); setBusy(false); }
  };
  const square = (src, w, h, mirror) => {
    const side = Math.min(w, h); const out = Math.min(720, side);
    const c = document.createElement('canvas'); c.width = out; c.height = out;
    const g = c.getContext('2d'); if (mirror) { g.translate(out, 0); g.scale(-1, 1); }
    g.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
    return canvasToWebp(c, 0.8);
  };
  const shoot = () => { const v = video.current; if (v?.videoWidth) square(v, v.videoWidth, v.videoHeight, true).then(send); };
  // No live camera in the page: the phone's own camera app (front camera).
  const fromFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const img = new Image(); img.onload = () => square(img, img.width, img.height, false).then(send); img.src = URL.createObjectURL(f);
  };

  const needTap = cam === 'idle' || (geo === 'idle' && cam !== 'on');
  const camNote = { denied: unblockHelp('Camera'), missing: 'No front camera found. Use the button below to take the photo with your camera app.', busy: 'Another app is using the camera. Close it, then tap Try again.', off: 'This browser can’t open the camera here. Use the button below to take the photo with your camera app.' }[cam];
  const geoNote = { denied: unblockHelp('Location'), unavailable: 'Your phone couldn’t find your location. Turn on Location in your phone’s quick settings, then tap Try again.', off: 'This browser can’t share your location. Open the page in Chrome or Safari.' }[geo];

  return (
    <Sheet title={checkingOut ? 'Check out' : 'Check in'} onClose={onClose}>
      {IN_APP && (
        <div style={{ background: '#FFF1E8', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Text size={14} lh={1.4}>This looks like the WhatsApp or Instagram browser, which can’t use the camera or location. Open the link in Chrome or Safari.</Text>
          <Btn kind="light" h={40} onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/promoter`).catch(() => {}); }}>Copy the link</Btn>
        </div>
      )}
      <div style={{ position: 'relative', width: 'min(70vw, 280px)', aspectRatio: '1/1', margin: '0 auto', borderRadius: '50%', overflow: 'hidden', background: C.ch, flex: 'none' }}>
        <video ref={video} playsInline muted autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: cam === 'on' ? 'block' : 'none' }} />
        {cam !== 'on' && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}><div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}><Camera size={30} color={C.dune} /><Data color={C.dune} size={10}>{cam === 'starting' ? 'Starting camera…' : cam === 'idle' ? 'Camera' : 'Camera not on'}</Data></div></div>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Row ok={cam === 'on'} wait={cam === 'starting'} label={cam === 'on' ? 'Camera on' : cam === 'starting' ? 'Opening camera…' : 'Camera'} />
        <Row ok={geo === 'ok'} wait={geo === 'finding'} label={geo === 'ok' ? 'Location found' : geo === 'finding' ? 'Finding your location…' : 'Location'} />
      </div>
      {needTap ? (
        <>
          <Text size={14} color={C.clay} lh={1.45}>Your photo, the time and where you are are saved for your attendance. Tap below, then choose <b>Allow</b> for the camera and for location.</Text>
          <Btn kind="lime" h={52} icon={<MapPin size={17} />} onClick={allow}>Allow camera and location</Btn>
        </>
      ) : (
        <>
          {camNote && <Text size={13} color={C.or} lh={1.45}>{camNote}</Text>}
          {geoNote && <Text size={13} color={C.or} lh={1.45}>{geoNote}</Text>}
          {(cam === 'denied' || cam === 'busy' || geo === 'denied' || geo === 'unavailable') && <Btn kind="light" h={44} onClick={allow}>Try again</Btn>}
          {err && <Text size={14} color={C.or}>{err}</Text>}
          {cam === 'on'
            ? <Btn kind={checkingOut ? 'dark' : 'lime'} h={52} icon={<Camera size={18} />} disabled={busy || geo !== 'ok'} onClick={shoot}>{busy ? 'Saving…' : geo === 'finding' ? 'Finding location…' : checkingOut ? 'Take photo and check out' : 'Take photo and check in'}</Btn>
            : cam !== 'starting' && (
              <label style={{ display: 'block', flex: 'none' }}>
                <input type="file" accept="image/*" capture="user" onChange={fromFile} style={{ display: 'none' }} disabled={busy || geo !== 'ok'} />
                <span style={{ ...MONO, height: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: geo === 'ok' ? C.ch : C.line, color: C.wh, fontSize: 13, textTransform: 'uppercase', cursor: geo === 'ok' ? 'pointer' : 'default' }}><Camera size={18} />{busy ? 'Saving…' : 'Take photo with camera app'}</span>
              </label>
            )}
        </>
      )}
    </Sheet>
  );
}

const Row = ({ ok, wait, label }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
    <span style={{ width: 18, height: 18, borderRadius: '50%', background: ok ? '#5E9E2F' : wait ? C.line : 'transparent', border: ok || wait ? 0 : `1.5px solid ${C.clay}`, display: 'grid', placeItems: 'center', flex: 'none' }}>{ok && <Check size={12} color={C.wh} strokeWidth={3} />}</span>
    <Data color={ok ? C.ch : C.clay} size={11}>{label}</Data>
  </div>
);

function ReportSheet({ me, onClose, onSaved }) {
  const old = me.today.report;
  const [qty, setQty] = useState(() => Object.fromEntries((old?.sales || []).map((s) => [s.productId, s.qty])));
  const [people, setPeople] = useState(old ? String(old.interactions) : '');
  const [competitor, setCompetitor] = useState(old?.competitor_notes || '');
  const [notes, setNotes] = useState(old?.notes || '');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const bump = (id, d) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(500, (q[id] || 0) + d)) }));
  const units = Object.values(qty).reduce((a, b) => a + b, 0);
  const value = me.products.reduce((a, p) => a + (qty[p.id] || 0) * (p.price || 0), 0);
  const save = async () => {
    setBusy(true); setErr('');
    try { onSaved(await call('report', { sales: Object.entries(qty).filter(([, n]) => n > 0).map(([productId, n]) => ({ productId, qty: n })), interactions: Number(people) || 0, competitor, notes })); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Sheet title={`Today’s report · ${dShort(me.today.day)}`} onClose={onClose}>
      <Data size={11}>How many of each did you sell today?</Data>
      <div>
        {me.products.map((p) => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${C.line}` }}>
            <div style={{ width: 40, height: 40, position: 'relative', background: C.star, flex: 'none' }}>{p.image && <Img src={sized(p.image, 120)} fit="contain" style={{ position: 'absolute', inset: 3, background: 'transparent' }} />}</div>
            <div style={{ flex: 1, minWidth: 0 }}><Text size={15} lh={1.2} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</Text><Data size={10}>{formatPrice(p.price)}</Data></div>
            <button type="button" className="pp-step" aria-label={`One less ${p.title}`} onClick={() => bump(p.id, -1)} disabled={!qty[p.id]} style={{ opacity: qty[p.id] ? 1 : 0.35 }}><Minus size={16} /></button>
            <span style={{ ...SANS, width: 30, textAlign: 'center', fontSize: 22, fontWeight: 300, color: qty[p.id] ? C.ch : C.clay }}>{qty[p.id] || 0}</span>
            <button type="button" className="pp-step" aria-label={`One more ${p.title}`} onClick={() => bump(p.id, 1)}><Plus size={16} /></button>
          </div>
        ))}
      </div>
      <Data color={C.ch} size={11}>{`${units} unit${units === 1 ? '' : 's'} · ${formatPrice(value) || '₹0'}`}</Data>
      <label className="pp-field"><Data size={11}>People you spoke to today</Data><input className="pp-input" value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" /></label>
      <label className="pp-field"><Data size={11}>Competitors — what did you see or hear?</Data><textarea className="pp-input" value={competitor} onChange={(e) => setCompetitor(e.target.value)} placeholder="Their offers, prices, what customers compared us with…" /></label>
      <label className="pp-field"><Data size={11}>Anything else (optional)</Data><textarea className="pp-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Stock, display, customer feedback…" /></label>
      {err && <Text size={14} color={C.or}>{err}</Text>}
      <Btn kind="dark" h={52} icon={<Check size={17} />} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save report'}</Btn>
    </Sheet>
  );
}

// ============================================================
// Month: sales and attendance
// ============================================================
const STATUS = { present: ['Present', '#5E9E2F'], late: ['Late', C.or], weekoff: ['Week off', '#4F7FE0'], leave: ['Leave', '#9B6BE0'], absent: ['Absent', '#A39A90'], pending: ['Asked', '#C6BAAC'] };

function Month({ me, setMe }) {
  const m = me.month.key; const today = me.today.day;
  const [busy, setBusy] = useState(false);
  const go = async (n) => { setBusy(true); try { setMe(await call('me', { month: shiftMonth(m, n) })); } catch { /* keep */ } setBusy(false); };
  const cells = useMemo(() => {
    const att = new Map(me.month.attendance.map((a) => [a.day, a]));
    const off = (d, st) => me.leaves.find((l) => l.status === st && l.from_date <= d && l.to_date >= d);
    const first = new Date(`${m}-01T12:00:00Z`); const lead = (first.getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const out = Array.from({ length: lead }, () => null);
    for (let k = 1; k <= count; k += 1) {
      const d = `${m}-${String(k).padStart(2, '0')}`; const a = att.get(d); const ok = off(d, 'approved'); const ask = off(d, 'pending');
      let status = null;
      if (a?.in) status = a.late ? 'late' : 'present'; else if (ok) status = ok.kind; else if (ask) status = 'pending'; else if (d < today) status = 'absent';
      out.push({ d, k, a, status });
    }
    return out;
  }, [me, m, today]);
  const tally = (s) => cells.filter((c) => c?.status === s).length;
  const hours = Math.round(me.month.attendance.reduce((n, a) => n + a.minutes, 0) / 60);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, opacity: busy ? 0.55 : 1, transition: 'opacity .2s' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button type="button" className="pp-step" aria-label="Previous month" onClick={() => go(-1)}><ChevronLeft size={18} /></button>
        <Display size={26} style={{ flex: 1, textAlign: 'center' }}>{monthName(m, true)}</Display>
        <button type="button" className="pp-step" aria-label="Next month" onClick={() => go(1)} disabled={m >= today.slice(0, 7)} style={{ opacity: m >= today.slice(0, 7) ? 0.3 : 1 }}><ChevronRight size={18} /></button>
      </div>
      <div className="pp-cards">
        <div className="pp-box">
          <Data size={11}>Target</Data>
          <Target target={m === today.slice(0, 7) ? me.promoter.target : null} units={me.month.units} value={me.month.value} />
        </div>
        <div className="pp-box">
          <Data size={11}>Sales</Data>
          <div className="pp-stats"><Stat k="Units" v={num(me.month.units)} /><Stat k="People" v={num(me.month.interactions)} /><Stat k="Hours" v={num(hours)} /></div>
          <Data size={10}>{`${formatPrice(me.month.value) || '₹0'} · ${me.month.days} day${me.month.days === 1 ? '' : 's'} reported`}</Data>
        </div>
        <div className="pp-box">
          <Data size={11}>By product</Data>
          {me.month.byProduct.length ? me.month.byProduct.map((p) => (
            <div key={p.productId} style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><Text size={14} style={{ flex: 1, minWidth: 0 }}>{p.title}</Text><Data color={C.ch} size={12}>{num(p.qty)}</Data></div>
          )) : <Text size={14} color={C.clay}>Nothing reported yet.</Text>}
        </div>
      </div>
      <div>
        <div className="pp-cal" style={{ marginBottom: 4 }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Data key={i} size={10} style={{ textAlign: 'center' }}>{d}</Data>)}</div>
        <div className="pp-cal">
          {cells.map((c, i) => (c ? (
            <div key={c.d} className="pp-day" style={{ borderTopColor: c.status ? STATUS[c.status][1] : 'transparent', outline: c.d === today ? `1.5px solid ${C.ch}` : 0, outlineOffset: -1.5 }} title={c.status ? STATUS[c.status][0] : ''}>
              <Text size={14} color={c.status === 'absent' ? C.clay : C.ch} lh={1}>{c.k}</Text>
              <div style={{ minWidth: 0 }}>
                {c.status && <Data className="pp-dl" color={STATUS[c.status][1]} size={9} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{STATUS[c.status][0]}</Data>}
                {c.a?.in && <Data size={9} className="pp-dl" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{`${time(c.a.in).replace(' ', '')}${c.a.out ? `–${time(c.a.out).replace(' ', '')}` : ''}`}</Data>}
              </div>
            </div>
          ) : <span key={`x${i}`} />))}
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
        {[['present', tally('present') + tally('late')], ['late', tally('late')], ['weekoff', tally('weekoff')], ['leave', tally('leave')], ['absent', tally('absent')]].map(([s, n]) => (
          <span key={s} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, background: STATUS[s][1] }} /><Data color={C.ch} size={11}>{`${STATUS[s][0]} · ${n}`}</Data></span>
        ))}
      </div>
      {me.history.length > 1 && (
        <div className="pp-sec">
          <Data color={C.ch} size={11}>Month by month</Data>
          {me.history.map((h) => <div key={h.month} style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><Text size={14} style={{ flex: 1 }}>{monthName(h.month)}</Text><Data color={C.ch} size={12}>{`${num(h.units)} units`}</Data><Data size={11} style={{ width: 90, textAlign: 'right' }}>{formatPrice(h.value) || '₹0'}</Data></div>)}
        </div>
      )}
    </div>
  );
}

// ============================================================
// Time off
// ============================================================
const LEAVE = { pending: ['Waiting for approval', C.clay], approved: ['Approved', '#5E9E2F'], rejected: ['Not approved', C.or] };

function TimeOff({ me, setMe }) {
  const [form, setForm] = useState(null);
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const open = (k) => { setForm(k); setFrom(''); setTo(''); setReason(''); setErr(''); };
  const send = async (body) => { setBusy(true); setErr(''); try { setMe(await call('leave', body)); setForm(null); } catch (x) { setErr(x.message); } setBusy(false); };
  const range = (l) => (l.from_date === l.to_date ? dShort(l.from_date) : `${dShort(l.from_date)} – ${dShort(l.to_date)}`);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div><Data size={11}>Time off</Data><Display size={32} style={{ marginTop: 4 }}>Ask for a day off.</Display></div>
      <div className="pp-cards">
        <button type="button" className="pp-box edt-press" onClick={() => open('weekoff')} style={{ border: 0, textAlign: 'left', cursor: 'pointer' }}><CalendarDays size={20} /><Text size={17} lh={1.2}>Add my week off</Text><Data size={10}>One day off each week (Mon–Sun)</Data></button>
        <button type="button" className="pp-box edt-press" onClick={() => open('leave')} style={{ border: 0, textAlign: 'left', cursor: 'pointer' }}><Plus size={20} /><Text size={17} lh={1.2}>Apply for leave</Text><Data size={10}>One or more days, with a reason</Data></button>
      </div>
      <div className="pp-sec">
        <Data color={C.ch} size={11}>My requests</Data>
        {me.leaves.length ? me.leaves.map((l) => (
          <div key={l.id} style={{ display: 'flex', gap: 12, alignItems: 'center', paddingBottom: 12, borderBottom: `1px solid ${C.line}` }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Text size={15} lh={1.3}>{`${l.kind === 'weekoff' ? 'Week off' : 'Leave'} · ${range(l)}`}</Text>
              <Data color={LEAVE[l.status]?.[1]} size={10}>{[LEAVE[l.status]?.[0], l.reason, l.decision_note && `Manager: ${l.decision_note}`].filter(Boolean).join(' · ')}</Data>
            </div>
            {l.status === 'pending' && <Btn kind="light" h={36} disabled={busy} onClick={() => send({ cancelId: l.id })}>Cancel</Btn>}
          </div>
        )) : <Text size={14} color={C.clay}>No requests yet. Your manager approves them from the dashboard.</Text>}
      </div>
      {form && (
        <Sheet title={form === 'weekoff' ? 'Week off' : 'Leave'} onClose={() => setForm(null)}>
          <label className="pp-field"><Data size={11}>{form === 'weekoff' ? 'Day' : 'From'}</Data><input className="pp-input" type="date" value={from} min={me.today.day} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); }} /></label>
          {form === 'leave' && <>
            <label className="pp-field"><Data size={11}>To</Data><input className="pp-input" type="date" value={to} min={from || me.today.day} onChange={(e) => setTo(e.target.value)} /></label>
            <label className="pp-field"><Data size={11}>Reason</Data><textarea className="pp-input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          </>}
          {err && <Text size={14} color={C.or}>{err}</Text>}
          <Btn kind="dark" h={52} disabled={busy || !from} onClick={() => send({ kind: form, from, to: form === 'weekoff' ? from : to || from, reason })}>{busy ? 'Sending…' : 'Send for approval'}</Btn>
        </Sheet>
      )}
    </div>
  );
}
