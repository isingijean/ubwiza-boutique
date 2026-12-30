import React, { useState, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Store, UserPlus, ArrowLeft } from 'lucide-react';
import Boutique from './Boutique';
import { APP_NAME, apiBaseUrl, assetBaseUrl } from './api/config';
import { createOfflineApi, setActiveBoutiqueSlug } from './api/offlineApi';
import { OfflineSyncProvider } from './sync/OfflineSync';
import './index.css';

const box = 'border border-slate-300 rounded-lg p-2.5 w-full text-sm';
const btn = 'bg-indigo-600 text-white rounded-lg p-2.5 font-semibold text-sm';
const btnOutline = 'border border-indigo-600 text-indigo-600 rounded-lg p-2.5 font-semibold text-sm';

// ─── Root ────────────────────────────────────────────────────────────────────
function Root() {
  const [user, setUser] = useState<any>(() => {
    try { return JSON.parse(sessionStorage.getItem('user') || 'null'); } catch { return null; }
  });
  const [screen, setScreen] = useState<'login' | 'register'>('login');
  const [showUsers, setShowUsers] = useState(false);
  const [error, setError] = useState('');

  const logout = () => { sessionStorage.clear(); setUser(null); setShowUsers(false); };
  const api = useMemo(() => createOfflineApi(logout), []);

  const handleLoginSuccess = (u: any) => {
    setActiveBoutiqueSlug(u.boutiqueSlug || '');
    sessionStorage.setItem('user', JSON.stringify(u));
    setUser(u);
  };

  if (user) {
    if (showUsers) return <Users api={api} back={() => setShowUsers(false)} />;
    return <Boutique user={user} api={api} onLogout={logout} onUsers={() => setShowUsers(true)} />;
  }
  if (screen === 'register') return <RegisterScreen onBack={() => setScreen('login')} onSuccess={() => setScreen('login')} />;
  return <LoginScreen api={api} onSuccess={handleLoginSuccess} onRegister={() => setScreen('register')} error={error} setError={setError} />;
}

// ─── Login ───────────────────────────────────────────────────────────────────
function LoginScreen({ api, onSuccess, onRegister, error, setError }: any) {
  const login = async (e: any) => {
    e.preventDefault(); setError('');
    try {
      const form = Object.fromEntries(new FormData(e.target));
      const u = await api('/login', form);
      onSuccess(u);
    } catch (x: any) { setError(x.message); }
  };
  return (
    <form onSubmit={login} className="max-w-xs mx-auto mt-16 p-4 space-y-3">
      <img src={`${assetBaseUrl}/logo.png`} alt={APP_NAME} className="h-32 w-full object-contain mb-2" />
      <h1 className="text-center text-lg font-bold text-slate-800">Sign in to your boutique</h1>
      <input name="username" placeholder="Username" className={box} required />
      <input name="password" type="password" placeholder="Password" className={box} required />
      {error && <p className="text-red-600 text-xs">{error}</p>}
      <button className={btn + ' w-full'}>Sign in</button>
      <button type="button" onClick={onRegister} className={btnOutline + ' w-full flex items-center justify-center gap-2'}>
        <Store size={15} /> Register a new boutique
      </button>
    </form>
  );
}

// ─── Boutique Registration ────────────────────────────────────────────────────
function RegisterScreen({ onBack, onSuccess }: { onBack: () => void; onSuccess: () => void }) {
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const submit = async (e: any) => {
    e.preventDefault(); setError(''); setDone('');
    const form = Object.fromEntries(new FormData(e.target)) as any;
    try {
      const res = await fetch(apiBaseUrl + '/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boutiqueName: form.boutiqueName,
          username: form.username,
          password: form.password,
          email: form.email,
          superadminSecret: form.superadminSecret,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Registration failed');
      setDone(`Boutique "${data.boutiqueName}" created! You can now sign in as "${data.username}".`);
      setTimeout(onSuccess, 2500);
    } catch (x: any) { setError(x.message); }
  };
  return (
    <form onSubmit={submit} className="max-w-xs mx-auto mt-10 p-4 space-y-3">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm text-indigo-600 underline mb-2">
        <ArrowLeft size={14} /> Back to login
      </button>
      <div className="flex items-center gap-2 mb-1">
        <UserPlus size={20} className="text-indigo-600" />
        <h1 className="text-lg font-bold text-slate-800">Register your boutique</h1>
      </div>
      <input name="boutiqueName" placeholder="Boutique name (e.g. Amahoro Fashion)" className={box} required />
      <input name="email" type="email" placeholder="Your email (optional)" className={box} />
      <input name="username" placeholder="Admin username" className={box} required />
      <input name="password" type="password" placeholder="Password (8+ characters)" minLength={8} className={box} required />
      <input name="superadminSecret" type="password" placeholder="Registration secret" className={box} required />
      <p className="text-xs text-slate-500">The registration secret is set by your system administrator.</p>
      {error && <p className="text-red-600 text-xs">{error}</p>}
      {done  && <p className="text-emerald-700 text-xs font-medium">{done}</p>}
      <button className={btn + ' w-full flex items-center justify-center gap-2'}><Store size={15} /> Create Boutique</button>
    </form>
  );
}

// ─── Users Management ────────────────────────────────────────────────────────
function Users({ api, back }: any) {
  const [list, setList] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => api('/users').then(setList).catch((e: any) => setMsg(e.message));
  useEffect(() => { load(); }, []);
  const send = async (body: any) => {
    try { await api('/users', body); setMsg('Account saved'); load(); } catch (e: any) { setMsg(e.message); }
  };
  return (
    <div className="max-w-md mx-auto p-4 space-y-3">
      <button onClick={back} className="underline text-sm">← Back to shop</button>
      <h1 className="text-xl font-bold">Accounts</h1>
      {list.map((u) => (
        <div key={u.id} className="flex justify-between items-center border-b py-2">
          <span className="text-sm">{u.username} <span className="text-xs text-slate-500">({u.role})</span>{!u.active && <span className="ml-1 text-xs text-red-500">disabled</span>}</span>
          <button className="text-xs underline" onClick={() => send({ ...u, active: !u.active })}>{u.active ? 'Disable' : 'Enable'}</button>
        </div>
      ))}
      <form className="space-y-2 pt-2" onSubmit={(e: any) => { e.preventDefault(); send(Object.fromEntries(new FormData(e.target))); }}>
        <p className="text-xs text-slate-500">Add an account or enter an existing username to reset its password.</p>
        <input name="username" placeholder="Username" className={box} required />
        <input name="password" type="password" placeholder="Password (8+ characters)" minLength={8} className={box} required />
        <select name="role" className={box}><option value="manager">Manager</option><option value="admin">Admin</option></select>
        <button className={btn}>Save account</button>
      </form>
      <p role="status" className="text-sm text-emerald-700">{msg}</p>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <OfflineSyncProvider>
    <Root />
  </OfflineSyncProvider>
);
