import React, { useState, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Store, UserPlus, ArrowLeft, Building2, ToggleLeft, ToggleRight, LogOut, PlusCircle, Shield } from 'lucide-react';
import Boutique from './Boutique';
import { APP_NAME, apiBaseUrl, assetBaseUrl } from './api/config';
import { createOfflineApi, setActiveBoutiqueSlug } from './api/offlineApi';
import { OfflineSyncProvider } from './sync/OfflineSync';
import './index.css';

const box = 'border border-slate-300 rounded-lg p-2.5 w-full text-sm';
const btn = 'bg-indigo-600 text-white rounded-lg p-2.5 font-semibold text-sm';
const btnOutline = 'border border-indigo-600 text-indigo-600 rounded-lg p-2.5 font-semibold text-sm';

// ─── Root ─────────────────────────────────────────────────────────────────────
function Root() {
  const [user, setUser] = useState<any>(() => {
    try { return JSON.parse(sessionStorage.getItem('user') || 'null'); } catch { return null; }
  });
  const [screen, setScreen] = useState<'login' | 'register'>('login');
  const [showUsers, setShowUsers] = useState(false);

  const logout = () => { sessionStorage.clear(); setUser(null); setShowUsers(false); };
  const api = useMemo(() => createOfflineApi(logout), []);

  const handleLoginSuccess = (u: any) => {
    setActiveBoutiqueSlug(u.boutiqueSlug || '');
    sessionStorage.setItem('user', JSON.stringify(u));
    setUser(u);
  };

  if (user) {
    // Superadmin goes to the platform dashboard
    if (user.role === 'superadmin') return <SuperAdminDashboard user={user} onLogout={logout} />;
    if (showUsers) return <Users api={api} back={() => setShowUsers(false)} />;
    return <Boutique user={user} api={api} onLogout={logout} onUsers={() => setShowUsers(true)} />;
  }
  if (screen === 'register') return <RegisterScreen onBack={() => setScreen('login')} onSuccess={() => setScreen('login')} />;
  return <LoginScreen api={api} onSuccess={handleLoginSuccess} onRegister={() => setScreen('register')} />;
}

// ─── Shared login (all roles) ─────────────────────────────────────────────────
function LoginScreen({ api, onSuccess, onRegister }: any) {
  const [error, setError] = useState('');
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
      <h1 className="text-center text-lg font-bold text-slate-800">Sign in</h1>
      <p className="text-center text-xs text-slate-500">Boutique admin, manager, or superadmin — same login</p>
      <input name="username" placeholder="Username" className={box} required autoFocus />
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
      setDone(`Boutique "${data.boutiqueName}" created! Sign in as "${data.username}".`);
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

// ─── SuperAdmin Dashboard ─────────────────────────────────────────────────────
function SuperAdminDashboard({ user, onLogout }: { user: any; onLogout: () => void }) {
  const [boutiques, setBoutiques] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const authHeader = { Authorization: `Bearer ${user.token}` };

  const load = async () => {
    try {
      const res = await fetch(apiBaseUrl + '/api/superadmin/boutiques', { headers: authHeader });
      const data = await res.json();
      if (res.ok) setBoutiques(data);
    } catch { setMsg('Could not load boutiques'); }
  };

  useEffect(() => { load(); }, []);

  const toggle = async (id: number) => {
    try {
      const res = await fetch(apiBaseUrl + `/api/superadmin/boutiques/${id}/toggle`, {
        method: 'POST', headers: authHeader,
      });
      const data = await res.json();
      if (res.ok) { setMsg(`${data.name} is now ${data.active ? 'active' : 'disabled'}`); load(); }
      else setMsg(data.detail || 'Error');
    } catch { setMsg('Request failed'); }
    setTimeout(() => setMsg(''), 3000);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Shield size={22} className="text-indigo-600" />
          <div>
            <h1 className="text-lg font-bold text-slate-900">Platform Admin</h1>
            <p className="text-xs text-slate-500">Signed in as <strong>{user.username}</strong></p>
          </div>
        </div>
        <button onClick={onLogout} className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-red-600">
          <LogOut size={15} /> Sign out
        </button>
      </header>

      <main className="max-w-3xl mx-auto p-6 space-y-6">
        {/* Status toast */}
        {msg && <div className="rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-sm px-4 py-2">{msg}</div>}

        {/* Boutiques list */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800">All Boutiques ({boutiques.length})</h2>
            <button onClick={() => setShowCreate(v => !v)} className="flex items-center gap-1.5 text-sm bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-700">
              <PlusCircle size={14} /> New Boutique
            </button>
          </div>

          {showCreate && (
            <CreateBoutiqueForm
              token={user.token}
              onSuccess={() => { setShowCreate(false); load(); setMsg('Boutique created!'); }}
              onCancel={() => setShowCreate(false)}
            />
          )}

          {boutiques.length === 0 && !showCreate && (
            <p className="p-5 text-sm text-slate-500">No boutiques yet. Create one above.</p>
          )}

          <ul className="divide-y divide-slate-100">
            {boutiques.map((b) => (
              <li key={b.id} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <Building2 size={15} className="text-slate-400" />
                    <span className="font-medium text-sm text-slate-800">{b.name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${b.active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
                      {b.active ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 ml-5">
                    slug: <code>{b.slug}</code> · {b.userCount} user{b.userCount !== 1 ? 's' : ''}
                    {b.ownerEmail && ` · ${b.ownerEmail}`}
                  </p>
                </div>
                <button
                  onClick={() => toggle(b.id)}
                  title={b.active ? 'Disable this boutique' : 'Enable this boutique'}
                  className={`p-1.5 rounded-lg transition-colors ${b.active ? 'text-emerald-600 hover:bg-red-50 hover:text-red-600' : 'text-slate-400 hover:bg-emerald-50 hover:text-emerald-600'}`}
                >
                  {b.active ? <ToggleRight size={22} /> : <ToggleLeft size={22} />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}

function CreateBoutiqueForm({ token, onSuccess, onCancel }: { token: string; onSuccess: () => void; onCancel: () => void }) {
  const [error, setError] = useState('');
  const submit = async (e: any) => {
    e.preventDefault(); setError('');
    const form = Object.fromEntries(new FormData(e.target)) as any;
    try {
      const res = await fetch(apiBaseUrl + '/api/superadmin/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'Failed');
      onSuccess();
    } catch (x: any) { setError(x.message); }
  };
  return (
    <form onSubmit={submit} className="p-5 bg-slate-50 border-b border-slate-200 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <input name="boutiqueName" placeholder="Boutique name" className={box} required />
        <input name="email" type="email" placeholder="Owner email (optional)" className={box} />
        <input name="username" placeholder="First admin username" className={box} required />
        <input name="password" type="password" placeholder="Password (8+ chars)" minLength={8} className={box} required />
      </div>
      {error && <p className="text-red-600 text-xs">{error}</p>}
      <div className="flex gap-2">
        <button className={btn}>Create</button>
        <button type="button" onClick={onCancel} className={btnOutline}>Cancel</button>
      </div>
    </form>
  );
}

// ─── Boutique Users Management ────────────────────────────────────────────────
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
          <span className="text-sm">{u.username} <span className="text-xs text-slate-500">({u.role})</span>
            {!u.active && <span className="ml-1 text-xs text-red-500">disabled</span>}
          </span>
          <button className="text-xs underline" onClick={() => send({ ...u, active: !u.active })}>
            {u.active ? 'Disable' : 'Enable'}
          </button>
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
