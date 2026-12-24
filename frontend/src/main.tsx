import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import Boutique from './Boutique';
import './index.css';

const box = 'border border-slate-300 rounded-lg p-2.5 w-full';
const btn = 'bg-indigo-600 text-white rounded-lg p-2.5 font-semibold';
const env = import.meta.env;
const appName = env.VITE_APP_NAME || 'Ubwiza Boutique';
const renderBackendUrl = 'https://ubwiza-boutique.onrender.com';
const apiBaseUrl = (env.VITE_API_URL || (env.PROD ? renderBackendUrl : '')).replace(/\/$/, '');
const assetBaseUrl = (env.VITE_ASSET_URL || (env.PROD ? renderBackendUrl : '')).replace(/\/$/, '');

function Root() {
  const [user, setUser] = useState<any>(() => JSON.parse(sessionStorage.getItem('user') || 'null'));
  const [showUsers, setShowUsers] = useState(false);
  const [error, setError] = useState('');
  const logout = () => { sessionStorage.clear(); setUser(null); setShowUsers(false); };
  const api = async (path: string, body?: any, method = 'GET') => {
    const r = await fetch(apiBaseUrl + '/api' + path, {
      method: body && method === 'GET' ? 'POST' : method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user?.token}` },
      body: body && JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && user) logout();
    if (!r.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Server error');
    return data;
  };
  const login = async (e: any) => {
    e.preventDefault(); setError('');
    try {
      const u = await api('/login', Object.fromEntries(new FormData(e.target)));
      sessionStorage.setItem('user', JSON.stringify(u)); setUser(u);
    } catch (x: any) { setError(x.message); }
  };
  if (!user) return (
    <form onSubmit={login} className="max-w-xs mx-auto mt-16 p-4 space-y-3">
      <img src={`${assetBaseUrl}/logo.png`} alt={appName} className="h-32 w-full object-contain mb-2" />
      <input name="username" placeholder="Username" className={box} required />
      <input name="password" type="password" placeholder="Password" className={box} required />
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <button className={btn + ' w-full'}>Sign in</button>
    </form>
  );
  if (showUsers) return <Users api={api} back={() => setShowUsers(false)} />;
  return <Boutique user={user} api={api} onLogout={logout} onUsers={() => setShowUsers(true)} />;
}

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
      <button onClick={back} className="underline">Back to shop</button>
      <h1 className="text-xl font-bold">Accounts</h1>
      {list.map((u) => (
        <div key={u.id} className="flex justify-between border-b py-2">
          <span>{u.username} ({u.role}){!u.active && ', disabled'}</span>
          <button className="underline" onClick={() => send({ ...u, active: !u.active })}>{u.active ? 'Disable' : 'Enable'}</button>
        </div>
      ))}
      <form className="space-y-2" onSubmit={(e: any) => { e.preventDefault(); send(Object.fromEntries(new FormData(e.target))); }}>
        <p className="text-sm">Add an account, or enter an existing username to reset its password.</p>
        <input name="username" placeholder="Username" className={box} required />
        <input name="password" type="password" placeholder="Password (8+ characters)" minLength={8} className={box} required />
        <select name="role" className={box}><option value="manager">Manager</option><option value="admin">Admin</option></select>
        <button className={btn}>Save account</button>
      </form>
      <p role="status">{msg}</p>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Root />);
