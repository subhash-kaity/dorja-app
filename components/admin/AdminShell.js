'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';

const STAFF_ROLES = ['admin', 'manager', 'support'];
const AdminContext = createContext(null);

export function useAdmin() {
  return useContext(AdminContext);
}

const LINKS = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/orders', label: 'Orders' },
  { href: '/admin/products', label: 'Products' },
  { href: '/admin/coupons', label: 'Coupons' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/settings', label: 'Settings' },
];

function LoginForm({ sb }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    if (mode === 'signin') {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setMessage(error.message);
    } else {
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) setMessage(error.message);
      else if (!data.session)
        setMessage('Account created. It must be approved before you can sign in. Tell your developer your email.');
    }
    setBusy(false);
  }

  return (
    <div className="login">
      <h1>Dorja Admin</h1>
      <form onSubmit={submit} className="form">
        <label htmlFor="email">Email</label>
        <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
        />
        <button className="btn primary" type="submit" disabled={busy}>
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
        {message ? <p className="msg">{message}</p> : null}
      </form>
      <button className="link" type="button" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
        {mode === 'signin' ? 'First time? Create an account' : 'Have an account? Sign in'}
      </button>
    </div>
  );
}

export default function AdminShell({ children }) {
  const pathname = usePathname();
  const [sb, setSb] = useState(null);
  const [state, setState] = useState({ loading: true, session: null, profile: null });

  useEffect(() => {
    const client = getBrowserSupabase();
    setSb(client);
    if (!client) {
      setState({ loading: false, session: null, profile: null });
      return undefined;
    }

    async function load(session) {
      if (!session) {
        setState({ loading: false, session: null, profile: null });
        return;
      }
      const { data } = await client
        .from('profiles')
        .select('id,full_name,email,phone,role,is_active')
        .eq('id', session.user.id)
        .maybeSingle();
      setState({ loading: false, session, profile: data });
    }

    client.auth.getSession().then(({ data }) => load(data.session));
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      load(session);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!sb && !state.loading) {
    return <div className="login"><p className="msg">Database is not connected. Check the Supabase variables in Vercel.</p></div>;
  }
  if (state.loading) return <div className="login"><p>Loading…</p></div>;
  if (!state.session) return <LoginForm sb={sb} />;

  const profile = state.profile;
  const allowed = profile && profile.is_active && STAFF_ROLES.includes(profile.role);

  if (!allowed) {
    return (
      <div className="login">
        <h1>No admin access</h1>
        <p>
          You are signed in as <b>{state.session.user.email}</b>, but this account is not an admin yet. Ask the owner to give
          it the admin role.
        </p>
        <button className="btn" type="button" onClick={() => sb.auth.signOut()}>Sign out</button>
      </div>
    );
  }

  return (
    <AdminContext.Provider value={{ sb, profile, isAdmin: profile.role === 'admin' }}>
      <div className="admin">
        <header className="admin-top">
          <strong>Dorja Admin</strong>
          <span className="who">{profile.email || state.session.user.email} · {profile.role}</span>
          <button className="btn small" type="button" onClick={() => sb.auth.signOut()}>Sign out</button>
        </header>
        <nav className="admin-nav" aria-label="Admin">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={pathname === l.href ? 'active' : ''}>
              {l.label}
            </Link>
          ))}
        </nav>
        <main className="admin-main">{children}</main>
      </div>
    </AdminContext.Provider>
  );
}
