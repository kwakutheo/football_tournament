'use client';

import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, Power, ShieldCheck, UserPlus } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { apiRequest, getStoredAuthToken } from '../../../lib/api-client';

interface StaffUser { id: string; fullName: string; username: string; isActive: boolean; roles: string[]; createdAt: string; }

const roleLabels: Record<string, string> = {
  SUPER_ADMIN: 'Super administrator',
  COMMITTEE_ADMIN: 'Committee administrator',
  RESULT_RECORDER: 'Result recorder',
  LIVE_REPORTER: 'Live reporter'
};

export default function StaffPage() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState('LIVE_REPORTER');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) { window.location.href = '/login'; return; }
    try { setUsers(await apiRequest<StaffUser[]>('/users', undefined, token)); } catch { setError('Staff accounts could not be loaded.'); } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function createUser(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = getStoredAuthToken();
    if (!token) return;
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest('/users', { method: 'POST', body: JSON.stringify({ fullName, username, password, roles: [role] }) }, token);
      setFullName(''); setUsername(''); setPassword(''); setRole('LIVE_REPORTER'); setMessage('Staff account created.'); await load();
    } catch { setError('The account could not be created. Check the username and password requirements.'); } finally { setBusy(false); }
  }

  async function toggleActive(user: StaffUser): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setBusy(true); setMessage(''); setError('');
    try { await apiRequest(`/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !user.isActive }) }, token); setMessage(`Account ${user.isActive ? 'deactivated' : 'activated'}.`); await load(); } catch { setError('The account status could not be changed.'); } finally { setBusy(false); }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading staff accounts…</div>;

  return (
    <div className="space-y-6">
      <section>
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin"><ArrowLeft size={16} />Back to overview</Link>
        <div className="mt-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-coral">Access control</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Staff accounts.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Create named accounts for live reporters and officials. Access changes are audited and inactive accounts are rejected immediately.</p>
          </div>
          <ShieldCheck className="text-coral" size={30} />
        </div>
      </section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="flex items-center gap-3"><UserPlus className="text-coral" size={20} /><h3 className="text-lg font-bold text-pitch-950">Create staff account</h3></div>
        <form className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => void createUser(event)}>
          <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Full name" required value={fullName} onChange={(event) => setFullName(event.target.value)} />
          <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Username" pattern="[A-Za-z0-9._-]+" required value={username} onChange={(event) => setUsername(event.target.value)} />
          <div className="relative"><input className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 pr-10 text-sm" minLength={6} placeholder="Temporary password" required type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} /><button className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center text-slate-400 hover:text-pitch-900" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
          <select className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={role} onChange={(event) => setRole(event.target.value)}><option value="LIVE_REPORTER">Live reporter</option><option value="RESULT_RECORDER">Result recorder</option><option value="COMMITTEE_ADMIN">Committee administrator</option><option value="SUPER_ADMIN">Super administrator</option></select>
          <button className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4" disabled={busy} type="submit"><UserPlus size={16} />Create account</button>
        </form>
        <p className="mt-3 text-xs text-slate-400">Passwords must contain at least 6 characters. Share temporary credentials securely; users can change them through the authenticated password endpoint.</p>
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="divide-y divide-slate-100 md:hidden">
          {users.map((user) => (
            <div className="flex flex-col gap-3 p-4" key={user.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-pitch-950">{user.fullName}</p>
                  <p className="truncate text-xs text-slate-500">@{user.username}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${user.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{user.isActive ? 'Active' : 'Inactive'}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">{user.roles.map((item) => roleLabels[item] ?? item).join(', ')}</p>
                <button className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => void toggleActive(user)} type="button"><Power size={14} />{user.isActive ? 'Deactivate' : 'Activate'}</button>
              </div>
            </div>
          ))}
          {users.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-400">No staff accounts found.</p>}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-[0.14em] text-slate-400"><tr><th className="px-5 py-4">Name</th><th className="px-5 py-4">Username</th><th className="px-5 py-4">Role</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Action</th></tr></thead>
            <tbody>{users.map((user) => <tr className="border-t border-slate-100" key={user.id}><td className="px-5 py-4 font-semibold text-pitch-950">{user.fullName}</td><td className="px-5 py-4 text-slate-500">{user.username}</td><td className="px-5 py-4 text-slate-500">{user.roles.map((item) => roleLabels[item] ?? item).join(', ')}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${user.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{user.isActive ? 'Active' : 'Inactive'}</span></td><td className="px-5 py-4"><button className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => void toggleActive(user)} type="button"><Power size={14} />{user.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>)}{users.length === 0 && <tr><td className="px-5 py-8 text-center text-sm text-slate-400" colSpan={5}>No staff accounts found.</td></tr>}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
