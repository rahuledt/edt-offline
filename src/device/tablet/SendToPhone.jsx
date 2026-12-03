// "Send to my phone": a QR the customer scans to keep the product on their
// phone, with the store-only offer code when one is running.
import React, { useEffect, useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { C, Eyebrow, Data, Display, Text, Bar, QR, Img } from '../../ui/kit.jsx';
import { formatPrice, sized } from '../../lib/displayDefaults.js';

export default function SendToPhone({ product: p, offer, api, store, onClose }) {
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let dead = false;
    api('phoneLink', { productId: p.id }).then((r) => { if (!dead) setUrl(r.url); }).catch((e) => { if (!dead) setErr(e.message); });
    const t = setTimeout(onClose, 90000);
    return () => { dead = true; clearTimeout(t); };
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div onClick={onClose} style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'rgba(19,19,19,.72)', display: 'grid', placeItems: 'center' }}>
      <div className="edt-in" onClick={(e) => e.stopPropagation()} style={{ width: 860, background: C.wh, display: 'flex' }}>
        <div style={{ flex: 1, padding: 36, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Smartphone size={20} /><Eyebrow color={C.ch}>Send to my phone</Eyebrow></div>
          <Display size={40}>{offer ? 'Scan for your store offer' : 'Take it with you'}</Display>
          {offer ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Bar h={34} style={{ alignSelf: 'flex-start' }}>{offer.title || 'Store offer'}</Bar>
              <Text size={16} color={C.clay} lh={1.45}>{offer.text || `An offer only for visitors of EDT ${store?.name || ''}. Scan, get your code, and buy on edtworld.com whenever you're ready.`}</Text>
            </div>
          ) : (
            <Text size={16} color={C.clay} lh={1.45}>Scan with your phone camera to save this product, see the price and buy on edtworld.com whenever you’re ready.</Text>
          )}
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginTop: 'auto', paddingTop: 16, borderTop: `1px solid ${C.line}` }}>
            <div style={{ width: 72, height: 72, background: C.star, position: 'relative', flex: 'none' }}><Img src={sized(p.image, 200)} fit="contain" style={{ position: 'absolute', inset: 6, background: 'transparent' }} /></div>
            <div><Text size={18} lh={1.2}>{p.title}</Text><Data color={C.ch} size={12}>{formatPrice(p.price)}</Data></div>
          </div>
        </div>
        <div style={{ width: 340, background: C.ch, padding: 32, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, position: 'relative' }}>
          <button type="button" onClick={onClose} aria-label="Close" style={{ position: 'absolute', top: 12, right: 12, width: 44, height: 44, display: 'grid', placeItems: 'center', background: 'transparent', border: 0, color: C.wh, cursor: 'pointer' }}><X size={22} /></button>
          {url ? <QR url={url} size={240} /> : <div style={{ width: 240, height: 240, display: 'grid', placeItems: 'center', background: '#262624' }}><Data color={C.dune}>{err || 'Making your code…'}</Data></div>}
          <Data color={C.dune} size={11} style={{ textAlign: 'center' }}>Point your phone camera here</Data>
        </div>
      </div>
    </div>
  );
}
