// ============================================================
// EDT Offline dashboard — stores, screens, video library, loops,
// products, SUKI hair tests, portraits. Works on desktop and phone
// (promoters use it as a remote).
// ============================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Home, Store, Film, Shuffle, Package, ScanSearch, Camera, LogOut, User, Palette, BarChart3, Tag as TagIcon, Sunrise, History as HistoryIcon } from 'lucide-react';
import { supabase, supabaseConfigured } from '../lib/supabaseClient.js';
import { C, MONO, Wordmark, Eyebrow, Data, Display, Text, Btn, Img, KitStyle } from '../ui/kit.jsx';
import { Field, Input, Notice } from './dui.jsx';
import { must } from './api.js';
import Overview from './Overview.jsx';
import Devices from './Devices.jsx';
import Library from './Library.jsx';
import Loops from './Loops.jsx';
import Products from './Products.jsx';
import HairTests from './HairTests.jsx';
import Portraits from './Portraits.jsx';
import Look from './Look.jsx';
import Team from './Team.jsx';
import Summary from './Summary.jsx';
import Insights from './Insights.jsx';
import Offers from './Offers.jsx';
import History from './History.jsx';

const HIDDEN = ['team']; // not in the menu: open from the bottom of the sidebar
const NAV = [
  ['overview', 'Overview', Home], ['summary', 'Daily summary', Sunrise], ['insights', 'Insights', BarChart3], ['devices', 'Stores & screens', Store], ['library', 'Video library', Film],
  ['loops', 'Loops', Shuffle], ['products', 'Products', Package], ['offers', 'Offers', TagIcon], ['look', 'Look & text', Palette], ['hair', 'Hair tests', ScanSearch], ['portraits', 'Portraits', Camera], ['history', 'Change history', HistoryIcon],
];

export default function AdminApp() {
  const [session, setSession] = useState(undefined);
  const [isStaff, setIsStaff] = useState(null);

  useEffect(() => {
    document.title = 'EDT Offline';
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setIsStaff(null); return; }
    supabase.rpc('is_staff').then(({ data }) => setIsStaff(Boolean(data)));
  }, [session]);

  if (!supabaseConfigured) return <Gate title="Connect Supabase." body="Add the Supabase keys in Vercel → Settings → Environment Variables, then redeploy." />;
  if (session === undefined || (session && isStaff === null)) return <Gate title="Loading…" />;
  if (!session) return <Login />;
  if (isStaff === false) {
    return <Gate title="EDT accounts only." body={`${session.user.email} can’t open the dashboard. Sign in with your @edtlife.com Google account.`} action={<Btn kind="dark" onClick={() => supabase.auth.signOut()}>Sign out</Btn>} />;
  }
  return <Dashboard email={session.user.email} />;
}

function Gate({ title, body, action }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: C.wh }}>
      <KitStyle />
      <div style={{ maxWidth: 480, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Wordmark height={22} />
        <Display size={44} style={{ marginTop: 24 }}>{title}</Display>
        {body && <Text color={C.clay}>{body}</Text>}
        {action}
      </div>
    </div>
  );
}

// D01
function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState(false);
  const google = async () => {
    setError(''); setBusy(true);
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      // hd: Google shows only @edtlife.com accounts. The database also checks the domain.
      options: { redirectTo: `${window.location.origin}/`, queryParams: { hd: 'edtlife.com', prompt: 'select_account' } },
    });
    if (err) { setError(err.message.includes('provider is not enabled') ? 'Google sign-in isn’t switched on in Supabase yet.' : err.message); setBusy(false); }
  };
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) setError(err.message);
    setBusy(false);
  };
  return (
    <div style={{ minHeight: '100vh', display: 'flex', background: C.wh }}>
      <KitStyle />
      <form onSubmit={submit} style={{ flex: '1 1 480px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20, padding: 'clamp(24px, 8vw, 120px)', maxWidth: 680, boxSizing: 'border-box' }}>
        <Wordmark height={24} />
        <Eyebrow style={{ marginTop: 28 }}>EDT Offline · Store dashboard</Eyebrow>
        <Display size={56} style={{ fontSize: 'clamp(40px, 6vw, 56px)' }}>Every screen,<br />one place.</Display>
        <Btn kind="dark" h={56} onClick={google} disabled={busy} icon={<GoogleG />}>{busy && !other ? 'Opening Google…' : 'Sign in with Google'}</Btn>
        <Data size={10}>Only @edtlife.com accounts</Data>
        {error && <Notice tone="error">{error}</Notice>}
        {!other ? (
          <button type="button" onClick={() => setOther(true)} style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: C.clay, textDecoration: 'underline', fontSize: 13 }}>Use email and password instead</button>
        ) : (
          <>
            <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></Field>
            <Field label="Password"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
            <Btn kind="light" h={52} type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
          </>
        )}
      </form>
      <div className="dash-hide-sm" style={{ flex: '1 1 520px', position: 'relative' }}><Img src="/brand/login-all-products.webp" pos="center 58%" style={{ position: 'absolute', inset: 0 }} /></div>
    </div>
  );
}

const TABLES = {
  stores: () => supabase.from('stores').select('*').order('name'),
  devices: () => supabase.from('devices').select('id, name, role, store_id, linked_tv_id, config, status, app_version, last_seen, claimed, booth_key, created_at, lat, lng, accuracy_m, located_at, test_first, alerts').eq('claimed', true).order('name'),
  media: () => supabase.from('media').select('*').order('created_at', { ascending: false }),
  products: () => supabase.from('products').select('*').order('sort').order('created_at'),
  loops: () => supabase.from('loops').select('*').order('created_at'),
  offers: () => supabase.from('offers').select('*').order('created_at', { ascending: false }),
};

function Dashboard({ email }) {
  const known = (h) => NAV.some(([id]) => id === h) || HIDDEN.includes(h);
  const [tab, setTab] = useState(() => (known(window.location.hash.slice(1)) ? window.location.hash.slice(1) : 'overview'));
  const [data, setData] = useState({ stores: [], devices: [], media: [], products: [], loops: [], offers: [] });
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (which = Object.keys(TABLES)) => {
    try {
      const results = await Promise.all(which.map((k) => TABLES[k]()));
      setData((cur) => { const next = { ...cur }; which.forEach((k, i) => { next[k] = must(results[i]); }); return next; });
      setError('');
    } catch (e) { setError(e.message); }
    setLoaded(true);
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (window.location.hash.slice(1) !== tab) window.location.hash = tab; window.scrollTo(0, 0); }, [tab]);
  useEffect(() => {
    const on = () => { const h = window.location.hash.slice(1); if (known(h)) setTab(h); };
    window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on);
  }, []);

  // Live device status.
  useEffect(() => {
    let t = null;
    const ch = supabase.channel('dash-devices')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devices' }, () => { clearTimeout(t); t = setTimeout(() => load(['devices']), 400); })
      .subscribe();
    const poll = setInterval(() => load(['devices']), 30000);
    return () => { supabase.removeChannel(ch); clearInterval(poll); clearTimeout(t); };
  }, [load]);

  const props = { data, reload: load, go: setTab };
  return (
    <div className="dash" style={{ minHeight: '100vh', background: C.wh, color: C.ch }}>
      <KitStyle />
      <style>{`
        .dash { display: grid; grid-template-columns: 232px 1fr; }
        .dash-side { position: sticky; top: 0; height: 100vh; }
        .dash-main { padding: 36px 40px 80px; min-width: 0; }
        @media (max-width: 860px) {
          .dash { grid-template-columns: 1fr; }
          .dash-side { position: sticky; top: 0; height: auto; z-index: 20; flex-direction: row !important; align-items: center; overflow-x: auto; padding: 10px 12px !important; gap: 4px !important; }
          .dash-side .dash-brand, .dash-side .dash-user, .dash-side .dash-label { display: none !important; }
          .dash-side .dash-nav { white-space: nowrap; height: 40px !important; }
          .dash-main { padding: 22px 16px 80px; }
          .dash-hide-sm { display: none !important; }
          .dash-sheet { width: 100vw !important; }
        }
      `}</style>
      <aside className="dash-side" style={{ background: C.ch, padding: '24px 16px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div className="dash-brand" style={{ padding: '0 12px 24px' }}><Wordmark height={18} color={C.wh} /></div>
        <Data className="dash-label" color={C.muteD} size={10} style={{ padding: '0 12px 8px', display: 'block' }}>EDT Offline</Data>
        {NAV.map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className="dash-nav edt-press"
            style={{ display: 'flex', alignItems: 'center', gap: 12, height: 42, padding: '0 12px', border: 0, cursor: 'pointer', textAlign: 'left', background: tab === id ? '#242422' : 'transparent', color: tab === id ? C.wh : C.dune, fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 14, letterSpacing: '-0.035em', flex: 'none' }}>
            <Icon size={17} />{label}
          </button>
        ))}
        <button type="button" className="dash-user" onClick={() => setTab('team')} style={{ marginTop: 'auto', background: 'transparent', border: 0, textAlign: 'left', padding: '8px 12px', cursor: 'pointer', color: tab === 'team' ? C.wh : C.muteD, fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, textTransform: 'uppercase' }}>Team attendance</button>
        <div className="dash-user" style={{ padding: 12, borderTop: `1px solid ${C.lineD}`, display: 'flex', alignItems: 'center', gap: 10 }}>
          <User size={18} color={C.dune} />
          <div style={{ flex: 1, minWidth: 0 }}><Text size={13} color={C.wh} weight={500} lh={1.2} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</Text><Data color={C.muteD} size={10}>Staff</Data></div>
          <button type="button" aria-label="Sign out" title="Sign out" onClick={() => supabase.auth.signOut()} style={{ background: 'transparent', border: 0, cursor: 'pointer', padding: 4 }}><LogOut size={16} color={C.dune} /></button>
        </div>
      </aside>
      <main className="dash-main">
        {error && <div style={{ marginBottom: 16 }}><Notice tone="error">{error}</Notice></div>}
        {!loaded ? <Data>Loading…</Data> : (
          <PageGuard key={tab}>
          <div className="edt-fade" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {tab === 'overview' && <Overview {...props} />}
            {tab === 'summary' && <Summary {...props} />}
            {tab === 'devices' && <Devices {...props} />}
            {tab === 'library' && <Library {...props} />}
            {tab === 'loops' && <Loops {...props} />}
            {tab === 'products' && <Products {...props} />}
            {tab === 'hair' && <HairTests {...props} />}
            {tab === 'portraits' && <Portraits {...props} />}
            {tab === 'look' && <Look {...props} />}
            {tab === 'team' && <Team {...props} />}
            {tab === 'insights' && <Insights {...props} />}
            {tab === 'offers' && <Offers {...props} />}
            {tab === 'history' && <History {...props} />}
          </div>
          </PageGuard>
        )}
      </main>
      <span style={{ display: 'none', ...MONO }} />
    </div>
  );
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

// If one page breaks, say so on that page instead of blanking the whole dashboard.
class PageGuard extends React.Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return <Notice tone="error">{`This page hit a problem and couldn’t show: ${this.state.err.message || this.state.err}. Other pages still work — tell Claude what you clicked.`}</Notice>;
  }
}
