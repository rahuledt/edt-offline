// "Send to my phone": the visitor types a name and mobile number and gets the
// product (and the store-only offer, when one is running) on WhatsApp. A small
// link shows a QR to scan instead. The sheet sits near the top of the screen so
// the tablet's keyboard doesn't cover it.
import React, { useEffect, useRef, useState } from 'react';
import { Check, QrCode, Smartphone, X } from 'lucide-react';
import { C, Eyebrow, Data, Display, Text, Bar, Btn, QR, Img, SANS } from '../../ui/kit.jsx';
import { usePortrait } from './chrome.jsx';
import { formatPrice, sized } from '../../lib/displayDefaults.js';

const field = { ...SANS, width: '100%', height: 60, padding: '0 16px', fontSize: 22, color: C.ch, background: C.wh, border: `1px solid ${C.ch}`, borderRadius: 0, outline: 'none', boxSizing: 'border-box' };

export default function SendToPhone({ product: p, offer, api, store, whatsapp, onClose }) {
  const [view, setView] = useState('form'); // form | sending | sent | qr
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [offersOk, setOffersOk] = useState(false);
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const idle = useRef(null);

  // Close by itself when nobody is using it: sooner once the message has gone.
  useEffect(() => {
    clearTimeout(idle.current);
    idle.current = setTimeout(onClose, view === 'sent' ? 7000 : 90000);
    return () => clearTimeout(idle.current);
  }, [view, name, phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const showQr = async (why = '') => {
    setNote(why); setView('qr');
    if (url) return;
    try { const r = await api('phoneLink', { productId: p.id }); setUrl(r.url); } catch (e) { setErr(e.message); }
  };

  const digits = phone.replace(/\D/g, '');
  const ready = name.trim().length >= 2 && /^[6-9]\d{9}$/.test(digits);
  const send = async () => {
    if (!ready) { setErr(name.trim().length < 2 ? 'Please enter your name' : 'Please enter a 10-digit mobile number'); return; }
    setErr(''); setView('sending'); document.activeElement?.blur?.();
    try {
      const r = await api('lead', { productId: p.id, name: name.trim(), phone: digits, offersOk });
      setUrl(r.url);
      if (r.whatsapp === 'sent') setView('sent');
      else showQr(whatsapp ? 'We couldn’t reach WhatsApp just now. Scan this instead — it opens the same page.' : '');
    } catch (e) { setErr(e.message); setView('form'); }
  };

  const V = usePortrait(); // upright: the product on top, the form under it
  const productRow = (dark) => (
    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
      <div style={{ width: 64, height: 64, background: C.star, position: 'relative', flex: 'none' }}><Img src={sized(p.image, 200)} fit="contain" style={{ position: 'absolute', inset: 6, background: 'transparent' }} /></div>
      <div><Text size={17} lh={1.2} color={dark ? C.wh : C.ch}>{p.title}</Text><Data color={dark ? C.dune : C.ch} size={12}>{formatPrice(p.price)}</Data></div>
    </div>
  );

  return (
    <div onClick={onClose} style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'rgba(19,19,19,.72)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: view === 'qr' || view === 'sent' ? 150 : 28 }}>
      <div className="edt-in" onClick={(e) => e.stopPropagation()} style={{ width: V ? 'calc(100% - 48px)' : 900, background: C.wh, display: 'flex', flexDirection: V ? 'column-reverse' : 'row', position: 'relative' }}>
        <div style={{ flex: V ? 'none' : 1, padding: V ? 28 : '28px 32px', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Smartphone size={20} /><Eyebrow color={C.ch}>Send to my phone</Eyebrow></div>

          {(view === 'form' || view === 'sending') && (
            <>
              <Display size={34}>{!whatsapp ? (offer ? 'Get your store offer' : 'Take it with you') : offer ? 'Get your store offer on WhatsApp' : 'Get it on WhatsApp'}</Display>
              <Text size={15} color={C.clay} lh={1.4}>{!whatsapp ? 'Leave your name and number, then scan the code to open this product on your phone.' : offer ? (offer.text || `An offer only for visitors of EDT ${store?.name || ''}. We’ll send it with the product link.`) : 'We’ll send this product’s page, with its price, to your WhatsApp.'}</Text>
              <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                <label style={{ flex: 1, minWidth: 0 }}><Data size={11} style={{ display: 'block', marginBottom: 6 }}>Your name</Data>
                  <input value={name} onChange={(e) => { setName(e.target.value.slice(0, 60)); setErr(''); }} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" style={field} />
                </label>
                <label style={{ flex: 1, minWidth: 0 }}><Data size={11} style={{ display: 'block', marginBottom: 6 }}>{whatsapp ? 'WhatsApp number' : 'Mobile number'}</Data>
                  <div style={{ display: 'flex' }}>
                    <span style={{ ...field, width: 70, flex: 'none', display: 'grid', placeItems: 'center', padding: 0, borderRight: 0, color: C.clay }}>+91</span>
                    <input value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); setErr(''); }} inputMode="numeric" type="tel" autoComplete="off" enterKeyHint="send" onKeyDown={(e) => { if (e.key === 'Enter') send(); }} style={field} />
                  </div>
                </label>
              </div>
              <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', padding: '4px 0' }}>
                <input type="checkbox" checked={offersOk} onChange={(e) => setOffersOk(e.target.checked)} style={{ width: 22, height: 22, accentColor: C.ch, flex: 'none' }} />
                <Text size={14} color={C.clay} lh={1.3}>Also send me EDT offers and news on WhatsApp</Text>
              </label>
              {err && <Text size={14} color={C.or}>{err}</Text>}
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 2 }}>
                <Btn kind="dark" h={60} style={{ flex: 1 }} disabled={view === 'sending'} onClick={send}>{view === 'sending' ? (whatsapp ? 'Sending…' : 'One moment…') : whatsapp ? 'Send on WhatsApp' : 'Show my code'}</Btn>
                <button type="button" onClick={() => showQr()} style={{ ...SANS, display: 'inline-flex', alignItems: 'center', gap: 8, background: 'none', border: 0, padding: '12px 4px', fontSize: 15, color: C.clay, textDecoration: 'underline', cursor: 'pointer' }}><QrCode size={16} />or just show the QR</button>
              </div>
              <Data size={11} color={C.clay}>{whatsapp ? 'We use your number to send this link. EDT keeps it with your name.' : 'EDT keeps your name and number.'}</Data>
            </>
          )}

          {view === 'sent' && (
            <>
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: C.lime, display: 'grid', placeItems: 'center' }}><Check size={30} /></div>
              <Display size={38}>Sent. Check your WhatsApp.</Display>
              <Text size={16} color={C.clay} lh={1.45}>{`We sent it to +91 ${digits.slice(0, 5)} ${digits.slice(5)}. It can take a few seconds to arrive.`}</Text>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 8 }}>
                <Btn kind="dark" h={56} style={{ width: 200 }} onClick={onClose}>Done</Btn>
                <button type="button" onClick={() => showQr('Scan this to open the same page.')} style={{ ...SANS, background: 'none', border: 0, padding: '12px 4px', fontSize: 15, color: C.clay, textDecoration: 'underline', cursor: 'pointer' }}>Didn’t get it? Show the QR</button>
              </div>
            </>
          )}

          {view === 'qr' && (
            <>
              <Display size={38}>{offer ? 'Scan for your store offer' : 'Take it with you'}</Display>
              {offer && <Bar h={34} style={{ alignSelf: 'flex-start' }}>{offer.title || 'Store offer'}</Bar>}
              <Text size={16} color={C.clay} lh={1.45}>{note || 'Scan with your phone camera to save this product, see the price and buy on edtworld.com whenever you’re ready.'}</Text>
              <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: `1px solid ${C.line}` }}>{productRow(false)}</div>
            </>
          )}
        </div>

        <div style={{ width: V ? 'auto' : view === 'qr' ? 340 : 300, background: C.ch, padding: V && view !== 'qr' ? '20px 72px 20px 28px' : 28, display: 'flex', flexDirection: V && view !== 'qr' ? 'row' : 'column', flexWrap: 'wrap', alignItems: V || view === 'qr' ? 'center' : 'stretch', justifyContent: V && view !== 'qr' ? 'space-between' : 'center', gap: 16 }}>
          {view === 'qr' ? (
            <>
              {url ? <QR url={url} size={V ? 300 : 240} /> : <div style={{ width: 240, height: 240, display: 'grid', placeItems: 'center', background: '#262624' }}><Data color={C.dune}>{err || 'Making your code…'}</Data></div>}
              <Data color={C.dune} size={11} style={{ textAlign: 'center' }}>Point your phone camera here</Data>
            </>
          ) : (
            <>
              {productRow(true)}
              {offer && <Bar h={32} style={{ alignSelf: 'flex-start' }}>{offer.title || 'Store offer'}</Bar>}
            </>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" style={{ position: 'absolute', top: 8, right: 8, width: 48, height: 48, display: 'grid', placeItems: 'center', background: 'transparent', border: 0, color: C.wh, cursor: 'pointer' }}><X size={22} /></button>
      </div>
    </div>
  );
}
