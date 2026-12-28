'use client';

import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { apiRequest, getStoredAuthToken, getStoredAuthUser, StoredAuthUser } from '../../../lib/api-client';

export default function SettingsPage() {
  const [user, setUser] = useState<StoredAuthUser | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!getStoredAuthToken()) {
      window.location.href = '/login';
      return;
    }
    setUser(getStoredAuthUser());
  }, []);

  async function changePassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setMessage('');
    setError('');

    if (newPassword.length < 6) {
      setError('The new password must contain at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }

    const token = getStoredAuthToken();
    if (!token) {
      window.location.href = '/login';
      return;
    }

    setBusy(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      }, token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Password changed successfully.');
    } catch {
      setError('The password could not be changed. Check your current password and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section>
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin"><ArrowLeft size={16} />Back to overview</Link>
        <div className="mt-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-coral">Workspace settings</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Settings.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Manage your account security and access to the tournament workspace.</p>
          </div>
          <ShieldCheck className="text-coral" size={30} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[.8fr_1.2fr]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
          <div className="flex items-center gap-3"><ShieldCheck className="shrink-0 text-coral" size={20} /><h3 className="text-lg font-bold text-pitch-950">Signed-in account</h3></div>
          <div className="mt-6 space-y-4 text-sm">
            <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Name</p><p className="mt-1 break-words font-semibold text-pitch-950">{user?.fullName || 'Loading…'}</p></div>
            <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Username</p><p className="mt-1 break-words font-semibold text-pitch-950">{user?.username || 'Loading…'}</p></div>
            <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Access roles</p><p className="mt-1 break-words text-slate-500">{user?.roles.join(', ') || 'Loading…'}</p></div>
          </div>
          <Link className="mt-7 inline-flex text-sm font-semibold text-pitch-700" href="/admin/setup">Manage tournament setup →</Link>
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
          <div className="flex items-center gap-3"><KeyRound className="shrink-0 text-coral" size={20} /><h3 className="text-lg font-bold text-pitch-950">Change password</h3></div>
          {message && <p className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
          {error && <p className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
          <form className="mt-5 space-y-4" onSubmit={(event) => void changePassword(event)}>
            <label className="block text-sm font-semibold text-slate-700">Current password<div className="relative mt-2"><input className="min-h-[46px] w-full rounded-xl border border-slate-200 px-4 py-3 pr-12 text-sm outline-none focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" minLength={1} required type={showCurrentPassword ? 'text' : 'password'} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /><button className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-slate-400 hover:text-pitch-900" type="button" aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'} onClick={() => setShowCurrentPassword((visible) => !visible)}>{showCurrentPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
            <label className="block text-sm font-semibold text-slate-700">New password<div className="relative mt-2"><input className="min-h-[46px] w-full rounded-xl border border-slate-200 px-4 py-3 pr-12 text-sm outline-none focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" minLength={6} required type={showNewPassword ? 'text' : 'password'} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><button className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-slate-400 hover:text-pitch-900" type="button" aria-label={showNewPassword ? 'Hide new password' : 'Show new password'} onClick={() => setShowNewPassword((visible) => !visible)}>{showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
            <label className="block text-sm font-semibold text-slate-700">Confirm new password<div className="relative mt-2"><input className="min-h-[46px] w-full rounded-xl border border-slate-200 px-4 py-3 pr-12 text-sm outline-none focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" minLength={6} required type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /><button className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-slate-400 hover:text-pitch-900" type="button" aria-label={showConfirmPassword ? 'Hide new password confirmation' : 'Show new password confirmation'} onClick={() => setShowConfirmPassword((visible) => !visible)}>{showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
            <p className="text-xs text-slate-400">Passwords must contain at least 6 characters.</p>
            <button className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-pitch-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto" disabled={busy} type="submit"><KeyRound size={16} />{busy ? 'Changing password…' : 'Change password'}</button>
          </form>
        </section>
      </div>
    </div>
  );
}
