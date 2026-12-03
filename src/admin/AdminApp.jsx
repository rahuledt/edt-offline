// ============================================================
// EDT Offline dashboard — stores, screens, video library, loops,
// products, SUKI hair tests, portraits. Works on desktop and phone
// (promoters use it as a remote).
// ============================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Home, Store, Film, Shuffle, Package, ScanSearch, Camera, LogOut, User, Palette, BarChart3, Tag as TagIcon } from 'lucide-react';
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
import Insights from './Insights.jsx';
import Offers from './Offers.jsx';

const HIDDEN = ['team']; // not in the menu: open from the bottom of the sidebar
const NAV = [
  ['overview', 'Overview', Home], ['insights', 'Insights', BarChart3], ['devices', 'Stores & screens', Store], ['library', 'Video library', Film],
  ['loops', 'Loops', Shuffle], ['products', 'Products', Package], ['offers', 'Offers', TagIcon], ['look', 'Look & text', Palette], ['hair', 'Hair tests', ScanSearch], ['portraits', 'Portraits', Camera],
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
    supabase.from('staff').select('email').limit(1).then(({ data }) => setIsStaff(Boolean(data?.length)));
  }, [session]);

  if (!supabaseConfigured) return <Gate title="Connect Supabase." body="Add the Supabase keys in Vercel → Settings → Environment Variables, then redeploy." />;
  if (session === undefined || (session && isStaff === null)) return <Gate title="Loading…" />;
  if (!session) return <Login />;
  if (isStaff === false) {
    return <Gate title="Not on the staff list." body={`${session.user.email} can sign in but isn’t a staff member yet. Ask an admin to add this email.`} action={<Btn kind="dark" onClick={() => supabase.auth.signOut()}>Sign out</Btn>} />;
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
        <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></Field>
        <Field label="Password"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Btn kind="dark" h={52} type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
        <Data size={10}>Staff accounts are added by an admin</Data>
      </form>
      <div className="dash-hide-sm" style={{ flex: '1 1 520px', position: 'relative' }}><Img src="/brand/brand-07.jpg" style={{ position: 'absolute', inset: 0 }} /></div>
    </div>
  );
}

const TABLES = {
  stores: () => supabase.from('stores').select('*').order('name'),
  devices: () => supabase.from('devices').select('id, name, role, store_id, linked_tv_id, config, status, app_version, last_seen, claimed, booth_key, created_at').eq('claimed', true).order('name'),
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
          <div key={tab} className="edt-fade" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {tab === 'overview' && <Overview {...props} />}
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
          </div>
        )}
      </main>
      <span style={{ display: 'none', ...MONO }} />
    </div>
  );
}
