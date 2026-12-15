import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';

// EDT Offline — store app (store.edtlife.com)
//   /          → dashboard
//   /device    → the app on store TVs and tablets
//   /booth     → phone anime booth (from the TV's QR)
//   /routine   → SUKI routine on the visitor's phone (from the tablet's QR)
//   /promoter  → promoter's phone page (sign in, show products, check in, report, time off)
//   /go        → "send to my phone": product + store-only offer (tablet QR)
const Dashboard = lazy(() => import('./admin/AdminApp.jsx'));
const routes = {
  '': Dashboard,
  '/admin': Dashboard,
  '/device': lazy(() => import('./device/DeviceApp.jsx')),
  '/booth': lazy(() => import('./booth/PhoneBooth.jsx')),
  '/routine': lazy(() => import('./phone/Routine.jsx')),
  '/go': lazy(() => import('./phone/Go.jsx')),
  '/promoter': lazy(() => import('./phone/Promoter.jsx')),
};

const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
const Page = routes[path] || routes[''];

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#131313' }} />}>
      <Page />
    </Suspense>
  </React.StrictMode>
);
