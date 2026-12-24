// Tablet · products, product detail, product videos, watch feed (T03–T06).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, ChevronDown, ChevronUp, Clapperboard, Columns3, FileText, Globe, Monitor, Smartphone, X, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { C, MONO, Eyebrow, Data, Display, Text, Bar, Tag, Btn, Chip, Img, QR, Stars } from '../../ui/kit.jsx';
import { formatPrice, sized } from '../../lib/displayDefaults.js';
import { Clip, Thumb, fmtDuration, creditOf } from '../media.jsx';
import { TopBar, Back, usePortrait } from './chrome.jsx';
import { canOpenWeb } from '../openWeb.js';
import { track } from '../track.js';

const shortName = (p) => p.title.replace(/\s+[-–|].*$/, '');
const points = (p) => {
  if (p.bullets?.length) return p.bullets.slice(0, 4);
  return String(p.description || '').split(/\n|(?<=[.!])\s+/).map((s) => s.replace(/^[•\-–\s]+/, '').trim())
    .filter((s) => s.length > 12 && s.length < 140).slice(0, 4);
};

// Time left on an offer: "2d 04h", or "03:12:45" on the last day.
export function useCountdown(endsAt) {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  const [now, setNow] = useState(Date.now());
  const last = Number.isFinite(end) && end - now < 864e5;
  useEffect(() => {
    if (!Number.isFinite(end)) return undefined;
    const t = setInterval(() => setNow(Date.now()), last ? 1000 : 30000);
    return () => clearInterval(t);
  }, [end, last]);
  if (!Number.isFinite(end)) return null;
  const left = Math.max(0, end - now);
  const two = (n) => String(n).padStart(2, '0');
  const d = Math.floor(left / 864e5); const h = Math.floor((left % 864e5) / 36e5); const m = Math.floor((left % 36e5) / 6e4); const sec = Math.floor((left % 6e4) / 1e3);
  return d > 0 ? `${d}d ${two(h)}h` : `${two(h)}:${two(m)}:${two(sec)}`;
}

// The offer under a price: its label, and the countdown when the offer has one switched on.
export function OfferLine({ product: p, size = 11, h = 22 }) {
  const left = useCountdown(p.offerTimer ? p.offerEndsAt : null);
  if (!p.offerLabel) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Bar h={h}>{p.offerLabel}</Bar>
      {left && <Data color={C.or} size={size} style={{ fontVariantNumeric: 'tabular-nums' }}>{`Ends in ${left}`}</Data>}
    </div>
  );
}

// The product on white: its cut-out standing on a thin floor line, or the main photo when there's no cut-out.
export function ProductPicture({ product: p, width = 560, style, children }) {
  return (
    <div style={{ position: 'relative', ...style }}>
      <Img src={p.cutout || sized(p.image, width)} fit="contain" pos="center bottom" style={{ position: 'absolute', inset: p.cutout ? '8% 8% 0' : '6%', background: 'transparent' }} />
      {children}
    </div>
  );
}

// ---------- grid (T03) ----------
export function ProductGrid({ products, library, tv, go, openProduct, category }) {
  const cats = useMemo(() => ['all', ...new Set(products.map((p) => p.category))], [products]);
  const shown = products.filter((p) => category === 'all' || p.category === category);
  const P = usePortrait();
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TopBar tv={tv} left={<Back label="Home" onClick={() => go('home')} />} />
      <div style={{ position: 'absolute', left: 32, right: 32, top: 92, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}><Eyebrow>{`Products · ${shown.length}`}</Eyebrow><Display size={48}>On display today.</Display></div>
        {cats.length > 2 && <div style={{ display: 'flex', gap: 8 }}>{cats.map((c) => <Chip key={c} on={c === category} onClick={() => go('products', { category: c })}>{c === 'all' ? 'All' : c === 'beauty' ? 'Beauty' : 'Kitchen'}</Chip>)}</div>}
      </div>
      <div className="edt-scroll" style={{ position: 'absolute', left: 0, right: 0, top: 186, bottom: 0, padding: '0 32px 32px' }}>
        {shown.length === 0 ? <Text color={C.clay}>No products are switched on for this tablet yet — turn some on in the dashboard.</Text> : (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${P ? 2 : 4}, minmax(0,1fr))`, gap: P ? '36px 24px' : '28px 28px' }}>
            {shown.map((p, k) => {
              return (
                <button key={p.id} type="button" onClick={() => openProduct(p)} className="edt-press edt-in"
                  style={{ animationDelay: `${Math.min(k, 8) * 40}ms`, display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left', background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}>
                  <ProductPicture product={p} width={560} style={{ width: '100%', aspectRatio: '1/1' }} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                    <Text size={17} weight={500} lh={1.2} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shortName(p)}</Text>
                    <span style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>{p.offerLabel && <Data size={11} style={{ textDecoration: 'line-through' }}>{formatPrice(p.compareAt)}</Data>}<Data color={p.offerLabel ? C.or : C.ch} size={13}>{formatPrice(p.price)}</Data></span>
                  </div>
                  <OfferLine product={p} />
                  {p.rating ? <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Stars value={p.rating} size={12} /><Data size={10}>{`${p.rating.toFixed(1)} · ${p.reviewCount}`}</Data></div> : null}
                  {p.tagline && <Text size={13} color={C.clay} lh={1.3}>{p.tagline}</Text>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- detail (T04) ----------
export function ProductDetail({ product: p, library, tv, go, clearTv, config, showWeb, sendToPhone, products = [] }) {
  const pics = [p.cutout, ...p.images].filter(Boolean);
  const [img, setImg] = useState(pics[0] || p.image);
  const [tab, setTab] = useState('overview');
  const [report, setReport] = useState(null);
  const openReport = (r) => { track('report', { productId: p.id }); setReport(r); };
  const pickTab = (id) => { if (id === 'reviews') track('reviews', { productId: p.id }); setTab(id); };
  const reviews = p.reviews || [];
  const canCompare = (p.specs || []).length > 0;
  const till = p.offerEndsAt ? new Date(p.offerEndsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : null;
  const reports = p.reports || [];
  const vids = p.videoIds.map((id) => library.find((v) => v.id === id)).filter(Boolean);
  const pts = points(p);
  const compare = p.compareAt && p.compareAt > p.price ? formatPrice(p.compareAt) : null;
  const V = usePortrait(); // upright tablet: picture on top, details below
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={V ? { position: 'absolute', left: 0, right: 0, top: 0, height: '40%', background: C.wh, borderBottom: `1px solid ${C.line}` }
        : { position: 'absolute', left: 0, top: 0, bottom: 0, width: '48%', background: C.wh, borderRight: `1px solid ${C.line}` }}>
        <Img key={img} src={sized(img, 1200)} fit="contain" pos={img === p.cutout ? 'center bottom' : 'center'} style={{ position: 'absolute', inset: V ? '76px 40px 96px' : '80px 40px 112px', background: 'transparent' }} />
        {pics.length > 1 && (
          <div className="edt-scroll" style={{ position: 'absolute', left: 24, right: 24, bottom: 24, display: 'flex', gap: 10 }}>
            {pics.map((u) => (
              <button key={u} type="button" onClick={() => setImg(u)} className="edt-press" style={{ width: 64, height: 64, flex: 'none', padding: 0, border: 0, outline: u === img ? `2px solid ${C.ch}` : `1px solid ${C.line}`, outlineOffset: -1, background: C.wh, cursor: 'pointer' }}>
                <Img src={sized(u, 160)} fit="contain" style={{ width: '100%', height: '100%', background: C.wh }} />
              </button>
            ))}
          </div>
        )}
      </div>
      <TopBar tv={tv} left={<div style={{ background: C.wh, paddingRight: 10 }}><Back label="Products" onClick={() => { clearTv(); go('products'); }} /></div>} />
      <div className="edt-in" style={V ? { position: 'absolute', left: 32, right: 32, top: 'calc(40% + 28px)', bottom: 32, display: 'flex', flexDirection: 'column', gap: 18 }
        : { position: 'absolute', left: 'calc(48% + 48px)', right: 32, top: 96, bottom: 32, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {p.tagline && <Data>{p.tagline}</Data>}
        <Display size={p.title.length > 28 ? 44 : 56}>{shortName(p)}</Display>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
          <Text size={28} lh={1}>{formatPrice(p.price)}</Text>
          {compare && <Text size={18} color={C.clay} lh={1} style={{ textDecoration: 'line-through' }}>{compare}</Text>}
          <Data size={11}>Incl. taxes</Data>
        </div>
        {(p.offerLabel || p.rating) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: -6 }}>
            {p.offerLabel && (p.offerTimer ? <OfferLine product={p} size={12} h={28} /> : <Bar h={28}>{till ? `${p.offerLabel} · till ${till}` : p.offerLabel}</Bar>)}
            {p.rating ? <button type="button" onClick={() => reviews.length && pickTab('reviews')} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 0, background: 'transparent', border: 0, cursor: reviews.length ? 'pointer' : 'default' }}><Stars value={p.rating} size={16} /><Data color={C.ch} size={12}>{`${p.rating.toFixed(1)} · ${p.reviewCount} reviews`}</Data></button> : null}
          </div>
        )}
        <div style={{ display: 'flex', borderBottom: `1px solid ${C.line}` }}>
          {[['overview', 'Overview'], ['videos', `Videos · ${vids.length}`], reviews.length > 0 && ['reviews', 'Reviews'], reports.length > 0 && ['reports', `Test reports · ${reports.length}`], ['details', 'Details']].filter(Boolean).map(([id, l]) => (
            <button key={id} type="button" onClick={() => pickTab(id)} style={{ ...MONO, padding: '10px 0 12px', marginRight: 24, background: 'transparent', border: 0, borderBottom: `2px solid ${tab === id ? C.ch : 'transparent'}`, color: tab === id ? C.ch : C.clay, fontWeight: 500, fontSize: 13, textTransform: 'uppercase', cursor: 'pointer' }}>{l}</button>
          ))}
        </div>
        <div className="edt-scroll" style={{ flex: 1, minHeight: 0 }}>
          {tab === 'overview' && (pts.length ? pts.map((t, k) => (
            <div key={t} style={{ display: 'flex', gap: 14, padding: '11px 0', borderTop: k ? `1px solid ${C.line}` : 0 }}><Data color={accentFor(p)} size={12}>{String(k + 1).padStart(2, '0')}</Data><Text size={16} lh={1.4}>{t}</Text></div>
          )) : <Text color={C.clay}>Ask our team about {shortName(p)}.</Text>)}
          {tab === 'videos' && (vids.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8 }}>
              {vids.map((v) => (
                <button key={v.id} type="button" onClick={() => go('videos', { product: p, video: v.id })} className="edt-press" style={{ position: 'relative', aspectRatio: '9/16', padding: 0, border: 0, cursor: 'pointer' }}>
                  <Thumb video={v} style={{ position: 'absolute', inset: 0 }} />
                  <span style={{ position: 'absolute', left: 6, bottom: 6 }}><Data color={C.wh} size={10}>{fmtDuration(v.duration)}</Data></span>
                </button>
              ))}
            </div>
          ) : <Text color={C.clay}>No customer videos for this product yet.</Text>)}
          {tab === 'reports' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
              {reports.map((r) => (
                <button key={r.id} type="button" onClick={() => openReport(r)} className="edt-press" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 0, border: 0, background: 'transparent', textAlign: 'left', cursor: 'pointer' }}>
                  <div style={{ position: 'relative', aspectRatio: '3/4', background: C.star, border: `1px solid ${C.line}`, overflow: 'hidden' }}>
                    <Img src={r.pages[0]} fit="cover" style={{ position: 'absolute', inset: 0, objectPosition: 'top' }} />
                    <span style={{ position: 'absolute', left: 8, top: 8, display: 'flex', alignItems: 'center', gap: 5, background: C.ch, color: C.wh, padding: '4px 7px' }}><FileText size={12} /><Data color={C.wh} size={9}>{`${r.pages.length} pg`}</Data></span>
                  </div>
                  <Text size={14} lh={1.3}>{r.title}</Text>
                  {(r.lab || r.date) && <Data size={10}>{[r.lab, r.date].filter(Boolean).join(' · ')}</Data>}
                </button>
              ))}
            </div>
          )}
          {tab === 'reviews' && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {reviews.map((r, k) => (
                <div key={r.id} style={{ display: 'flex', gap: 14, padding: '14px 0', borderTop: k ? `1px solid ${C.line}` : 0 }}>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Stars value={r.rating} size={13} /><Data color={C.ch} size={11}>{r.author}</Data>{r.verified && <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><BadgeCheck size={13} color={C.ok} /><Data size={10}>Verified buyer</Data></span>}</div>
                    <Text size={15} lh={1.45} style={{ whiteSpace: 'pre-line' }}>{r.text}</Text>
                  </div>
                  {r.photos?.[0] && <div style={{ width: 84, height: 84, flex: 'none', position: 'relative', background: C.star }}><Img src={r.photos[0]} style={{ position: 'absolute', inset: 0 }} /></div>}
                </div>
              ))}
              <Data size={10} style={{ marginTop: 8 }}>{`From edtworld.com · ${p.reviewCount} reviews in total`}</Data>
            </div>
          )}
          {tab === 'details' && <Text size={15} color={C.clay} lh={1.6} style={{ whiteSpace: 'pre-line' }}>{p.description || 'Details coming soon.'}</Text>}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {sendToPhone && <Btn kind="dark" h={56} style={{ flex: '1.6 1 0', minWidth: 0, padding: '0 12px' }} icon={<Smartphone size={18} />} onClick={() => sendToPhone(p)}>Send to my phone</Btn>}
          {canCompare && <Btn kind="light" h={56} style={{ flex: '1 1 0', minWidth: 0, padding: '0 10px' }} icon={<Columns3 size={17} />} onClick={() => { track('compare', { productId: p.id }); go('compare', { product: p }); }}>Compare</Btn>}
          {vids.length > 0 && <Btn kind="light" h={56} style={{ flex: '1 1 0', minWidth: 0, padding: '0 10px' }} icon={<Clapperboard size={17} />} onClick={() => go('videos', { product: p })}>Videos</Btn>}
          {p.handle && showWeb && canOpenWeb() && <Btn kind="light" h={56} style={{ flex: '1 1 0', minWidth: 0, padding: '0 10px' }} icon={<Globe size={17} />} onClick={() => showWeb(p)}>Website</Btn>}
        </div>
      </div>
      {tv && config.sendToTv && <div style={{ position: 'absolute', right: 32, top: 64, display: 'none' }}><Monitor size={14} /></div>}
      {report && <ReportViewer report={report} product={p} onClose={() => setReport(null)} />}
    </div>
  );
}
// Full-screen reader for a test report: pages scroll down; tap a page to zoom.
function ReportViewer({ report: r, product: p, onClose }) {
  const [zoom, setZoom] = useState(false);
  const [page, setPage] = useState(1);
  const box = useRef(null);
  const onScroll = () => {
    const el = box.current; if (!el) return;
    const kids = [...el.querySelectorAll('[data-page]')];
    const mid = el.scrollTop + el.clientHeight / 3;
    const k = kids.findIndex((c) => c.offsetTop + c.offsetHeight > mid);
    setPage(k < 0 ? kids.length : k + 1);
  };
  return (
    <div className="edt-in" style={{ position: 'absolute', inset: 0, zIndex: 40, background: '#2A2A27', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 72, flex: 'none', background: C.ch, display: 'flex', alignItems: 'center', gap: 18, padding: '0 16px 0 24px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text size={18} color={C.wh} lh={1.2} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</Text>
          <Data color={C.dune} size={10}>{[shortName(p), r.lab, r.date, `Page ${page} of ${r.pages.length}`].filter(Boolean).join(' · ')}</Data>
        </div>
        <Data color={C.dune} size={10}>{zoom ? 'Tap the page to zoom out' : 'Tap a page to zoom'}</Data>
        <button type="button" onClick={onClose} className="edt-press" style={{ height: 48, display: 'flex', alignItems: 'center', gap: 8, padding: '0 18px', background: C.wh, border: 0, cursor: 'pointer' }}><X size={18} /><Data color={C.ch} size={11}>Close</Data></button>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div ref={box} onScroll={onScroll} className="edt-scroll" style={{ flex: 1, overflow: 'auto', padding: 24, display: 'flex', flexDirection: 'column', alignItems: zoom ? 'flex-start' : 'center', gap: 16 }}>
          {r.pages.map((u, k) => (
            <img key={u} data-page={k + 1} src={u} alt={`Page ${k + 1}`} onClick={() => setZoom((z) => !z)} loading={k > 1 ? 'lazy' : 'eager'}
              style={{ width: zoom ? 1600 : 'min(820px, 100%)', maxWidth: 'none', height: 'auto', background: C.wh, boxShadow: '0 2px 12px rgba(0,0,0,.35)', cursor: zoom ? 'zoom-out' : 'zoom-in', flex: 'none' }} />
          ))}
        </div>
        {r.pdf && (
          <div style={{ width: 220, flex: 'none', background: C.ch, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            <QR url={r.pdf} size={180} />
            <Data color={C.dune} size={10} style={{ textAlign: 'center' }}>Scan to get the PDF on your phone</Data>
          </div>
        )}
      </div>
    </div>
  );
}

const accentFor = (p) => (p.category === 'beauty' ? C.clay : C.or);

// ---------- product videos (T05) ----------
export function ProductVideos({ product: p, library, tv, go, openProduct, playOnTv, start }) {
  const vids = p.videoIds.map((id) => library.find((v) => v.id === id)).filter(Boolean);
  const [cur, setCur] = useState(Math.max(0, vids.findIndex((v) => v.id === start)));
  const v = vids[cur];
  const V = usePortrait();
  const rail = useRef([]);
  useEffect(() => { rail.current[cur]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }, [cur]);
  // Upright: the whole video, big, in the middle; the other videos in a strip to scroll at the bottom.
  if (V) {
    return (
      <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
        <TopBar dark tv={tv} left={<Back dark label={shortName(p)} onClick={() => go('product', { product: p })} />} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 88, bottom: 0, display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, padding: '0 32px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}><Tag cat={p.category}>{shortName(p).split(' ')[0]}</Tag><Display size={34} color={C.wh}>{vids.length === 1 ? 'One real kitchen.' : `${vids.length} real videos.`}</Display></div>
            {tv && v && <Btn kind="white" h={48} icon={<Monitor size={16} />} onClick={() => playOnTv(v)}>Play on TV</Btn>}
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', justifyContent: 'center', padding: '0 32px', position: 'relative' }}>
            {v ? <Player video={v} fit="contain" onEnded={() => setCur((c) => (c + 1) % vids.length)} style={{ position: 'relative', height: '100%', aspectRatio: '9 / 16', maxWidth: '100%', overflow: 'hidden' }} /> : null}
            {vids.length > 1 && <>
              <button type="button" aria-label="Previous video" onClick={() => setCur((c) => (c - 1 + vids.length) % vids.length)} style={{ ...navBtn, left: 24 }}><ChevronUp size={24} color={C.wh} style={{ transform: 'rotate(-90deg)' }} /></button>
              <button type="button" aria-label="Next video" onClick={() => setCur((c) => (c + 1) % vids.length)} style={{ ...navBtn, right: 24 }}><ChevronDown size={24} color={C.wh} style={{ transform: 'rotate(-90deg)' }} /></button>
            </>}
          </div>
          {vids.length > 1 && (
            <div className="edt-scroll" style={{ display: 'flex', gap: 10, overflowX: 'auto', overflowY: 'hidden', padding: '2px 32px', flex: 'none' }}>
              {vids.map((x, k) => (
                <button key={x.id} ref={(el) => { rail.current[k] = el; }} type="button" onClick={() => setCur(k)} className="edt-press" aria-label={`Video ${k + 1}`}
                  style={{ position: 'relative', flex: 'none', width: 104, aspectRatio: '9/16', padding: 0, border: 0, cursor: 'pointer', opacity: k === cur ? 1 : 0.7 }}>
                  <Thumb video={x} style={{ position: 'absolute', inset: 0 }} />
                  {k === cur && <span style={{ position: 'absolute', inset: 0, border: `3px solid ${C.or}`, zIndex: 1, pointerEvents: 'none' }} />}
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 6, display: 'flex', justifyContent: 'flex-end', background: 'linear-gradient(to top, rgba(0,0,0,.6), transparent)' }}><Data color={C.wh} size={10}>{fmtDuration(x.duration)}</Data></div>
                </button>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', borderTop: `1px solid ${C.lineD}`, padding: '16px 32px 0', flex: 'none' }}>
            <Img src={sized(p.image, 160)} fit="contain" style={{ width: 56, height: 56, background: C.wh }} />
            <div style={{ flex: 1 }}><Text size={16} weight={500} color={C.wh} lh={1.2}>{shortName(p)}</Text><Data color={C.dune} size={11}>{formatPrice(p.price)}</Data></div>
            <Btn kind="ondark" h={44} onClick={() => openProduct(p)}>View product</Btn>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <TopBar dark tv={tv} left={<Back dark label={shortName(p)} onClick={() => go('product', { product: p })} />} />
      {v ? <Player video={v} onEnded={() => setCur((c) => (c + 1) % vids.length)} style={{ position: 'absolute', left: 32, top: 96, bottom: 32, width: 394 }} /> : null}
      <div style={{ position: 'absolute', left: 458, right: 32, top: 96, bottom: 32, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}><Tag cat={p.category}>{shortName(p).split(' ')[0]}</Tag><Display size={42} color={C.wh}>{vids.length === 1 ? 'One real kitchen.' : `${vids.length} real videos.`}</Display></div>
          {tv && v && <Btn kind="white" h={48} icon={<Monitor size={16} />} onClick={() => playOnTv(v)}>Play on TV</Btn>}
        </div>
        <div className="edt-scroll" style={{ flex: 1, minHeight: 0 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0,1fr))', gap: 8 }}>
            {vids.map((x, k) => (
              <button key={x.id} type="button" onClick={() => setCur(k)} className="edt-press" style={{ position: 'relative', aspectRatio: '9/16', padding: 0, border: 0, cursor: 'pointer', outline: k === cur ? `2px solid ${C.or}` : 'none', outlineOffset: -2 }}>
                <Thumb video={x} style={{ position: 'absolute', inset: 0 }} />
                <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 8, display: 'flex', justifyContent: 'flex-end', background: 'linear-gradient(to top, rgba(0,0,0,.6), transparent)' }}><Data color={C.wh} size={10}>{fmtDuration(x.duration)}</Data></div>
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', borderTop: `1px solid ${C.lineD}`, paddingTop: 16 }}>
          <Img src={sized(p.image, 160)} fit="contain" style={{ width: 56, height: 56, background: C.wh }} />
          <div style={{ flex: 1 }}><Text size={16} weight={500} color={C.wh} lh={1.2}>{shortName(p)}</Text><Data color={C.dune} size={11}>{formatPrice(p.price)}</Data></div>
          <Btn kind="ondark" h={44} onClick={() => openProduct(p)}>View product</Btn>
        </div>
      </div>
    </div>
  );
}

// Big vertical player with play/pause + sound.
function Player({ video, onEnded: next, style, fit = 'cover' }) {
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true); // muted by default; tap the speaker for sound
  const [prog, setProg] = useState(0);
  useEffect(() => { setPlaying(true); setProg(0); track('video_play', { mediaId: video.id }); }, [video.id]);
  const onEnded = () => { track('video_done', { mediaId: video.id }); next?.(); };
  return (
    <div style={{ background: '#000', ...style }}>
      {fit === 'contain' && video.thumb && <Img src={video.thumb} style={{ position: 'absolute', inset: -30, filter: 'blur(28px) brightness(.5)' }} />}
      <Clip key={video.id} url={video.url} poster={video.thumb} playing={playing} muted={muted} fit={fit} onEnded={onEnded} onProgress={setProg} style={{ position: 'absolute', inset: 0 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18, background: 'linear-gradient(to top, rgba(0,0,0,.85), transparent)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Data color={C.dune} size={11}>{[creditOf(video), video.source === 'instagram' ? 'Instagram' : null].filter(Boolean).join(' · ')}</Data>
        <div style={{ height: 3, background: '#3A3A36' }}><div style={{ width: `${Math.round(prog * 100)}%`, height: '100%', background: C.wh }} /></div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)} style={iconBtn}>{playing ? <Pause size={22} color={C.wh} /> : <Play size={22} color={C.wh} />}</button>
          <button type="button" aria-label={muted ? 'Sound on' : 'Mute'} onClick={() => setMuted(!muted)} style={iconBtn}>{muted ? <VolumeX size={22} color={C.wh} /> : <Volume2 size={22} color={C.wh} />}</button>
        </div>
      </div>
    </div>
  );
}
const navBtn = { position: 'absolute', top: '50%', marginTop: -26, width: 52, height: 52, borderRadius: '50%', border: 0, background: 'rgba(255,255,255,.16)', display: 'grid', placeItems: 'center', cursor: 'pointer', zIndex: 2 };
const iconBtn = { width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 0, cursor: 'pointer', padding: 0 };

// ---------- watch feed (T06) ----------
export function Watch({ library, products, productById, tv, go, openProduct, playOnTv, filter, start }) {
  const groups = useMemo(() => products.filter((p) => p.videoIds.length).map((p) => ({ p, n: p.videoIds.length })), [products]);
  const list = useMemo(() => (filter === 'all' ? library : library.filter((v) => v.productIds.includes(filter))), [library, filter]);
  const [cur, setCur] = useState(Math.max(0, list.findIndex((v) => v.id === start)));
  useEffect(() => { if (cur >= list.length) setCur(0); }, [list.length, cur]);
  const v = list[cur];
  const p = v ? productById.get(v.productIds[0]) : null;
  const swipe = useRef(null);
  const next = (d) => setCur((c) => (list.length ? (c + d + list.length) % list.length : 0));
  const V = usePortrait(); // upright: filters on top, video in the middle, product below

  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ch }}>
      <TopBar dark tv={tv} left={<Back dark label="Home" onClick={() => go('home')} />} />
      <div className="edt-scroll" style={V ? { position: 'absolute', left: 32, right: 32, top: 88, height: 52, display: 'flex', flexDirection: 'row', gap: 6, overflowX: 'auto', overflowY: 'hidden' }
        : { position: 'absolute', left: 32, top: 100, bottom: 32, width: 220, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {!V && <Eyebrow color={C.dune} style={{ marginBottom: 10 }}>Watch</Eyebrow>}
        {[{ id: 'all', name: 'All', n: library.length }, ...groups.map((g) => ({ id: g.p.id, name: shortName(g.p), n: g.n }))].map((g) => (
          <button key={g.id} type="button" onClick={() => go('watch', { filter: g.id })} className="edt-press"
            style={{ ...MONO, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 48, padding: '0 14px', textAlign: 'left', border: V && filter !== g.id ? '1px solid #3A3A36' : 0, cursor: 'pointer', background: filter === g.id ? C.wh : 'transparent', color: filter === g.id ? C.ch : C.dune, fontWeight: 500, fontSize: 12, textTransform: 'uppercase' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</span><span style={{ opacity: 0.7 }}>{g.n}</span>
          </button>
        ))}
      </div>

      <div style={V ? { position: 'absolute', left: 32, right: 96, top: 156, bottom: 300 } : { position: 'absolute', left: 284, top: 96, bottom: 32, width: 394 }}
        onPointerDown={(e) => { swipe.current = e.clientY; }}
        onPointerUp={(e) => { if (swipe.current !== null && Math.abs(e.clientY - swipe.current) > 60) next(e.clientY < swipe.current ? 1 : -1); swipe.current = null; }}>
        {v ? <Player video={v} onEnded={() => next(1)} style={{ position: 'absolute', inset: 0 }} /> : (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${C.lineD}` }}><Text color={C.dune} size={15}>No videos yet — add some in the dashboard.</Text></div>
        )}
      </div>
      {list.length > 1 && (
        <div style={{ position: 'absolute', ...(V ? { right: 32, top: 156 } : { left: 694, top: 96 }), display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" aria-label="Previous video" onClick={() => next(-1)} style={{ ...iconBtn, border: `1px solid #3A3A36` }}><ChevronUp size={22} color={C.wh} /></button>
          <button type="button" aria-label="Next video" onClick={() => next(1)} style={{ ...iconBtn, border: `1px solid #3A3A36` }}><ChevronDown size={22} color={C.wh} /></button>
          <Data color={C.muteD} size={10} style={{ textAlign: 'center' }}>{`${cur + 1}/${list.length}`}</Data>
        </div>
      )}

      <div style={V ? { position: 'absolute', left: 32, right: 32, bottom: 32, height: 248, display: 'flex', flexDirection: 'column', gap: 10 }
        : { position: 'absolute', right: 32, top: 100, width: 330, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {p ? (
          <div className="edt-in" key={p.id} style={V ? { background: C.wh, padding: 16, display: 'grid', gridTemplateColumns: '150px 1fr', gridTemplateRows: 'auto auto 1fr', columnGap: 18, rowGap: 8 } : { background: C.wh, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Img src={p.cutout || sized(p.image, 640)} fit="contain" style={V ? { width: 150, height: 150, gridRow: '1 / 4', background: C.wh } : { width: '100%', height: 210, background: C.wh }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}><Text size={20} weight={500} lh={1.2}>{shortName(p)}</Text><Data color={C.ch} size={13}>{formatPrice(p.price)}</Data></div>
            {p.tagline && <Text size={14} color={C.clay} lh={1.4}>{p.tagline}</Text>}
            {p.category === 'beauty'
              ? <Btn kind="lime" h={48} style={{ width: '100%' }} onClick={() => go('hair')}>Take the hair test</Btn>
              : <Btn kind="dark" h={48} style={{ width: '100%' }} onClick={() => openProduct(p)}>View product</Btn>}
          </div>
        ) : v ? <Text color={C.dune}>{v.caption || v.name}</Text> : null}
        {tv && v && <Btn kind="ondark" h={48} icon={<Monitor size={16} />} onClick={() => playOnTv(v)}>Play on TV</Btn>}
        {list.length > 1 && <Data color={C.muteD} size={11}>Swipe up for the next video</Data>}
      </div>
    </div>
  );
}
