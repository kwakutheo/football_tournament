'use client';

import { FormEvent, useState } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Trophy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '../../lib/api-client';

interface LoginResponse {
  accessToken: string;
  user: { sub: string; username: string; fullName: string; roles: string[] };
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const result = await apiRequest<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      window.localStorage.setItem('otwetiri_access_token', result.accessToken);
      window.localStorage.setItem('otwetiri_auth_user', JSON.stringify(result.user));
      const isSuperAdmin = result.user.roles.includes('SUPER_ADMIN');
      const isLiveReporterOnly = result.user.roles.includes('LIVE_REPORTER') && !result.user.roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN', 'RESULT_RECORDER'].includes(role));
      router.push(isSuperAdmin ? '/admin' : isLiveReporterOnly ? '/admin/live' : '/admin/setup');
    } catch {
      setError('Unable to sign in. Check the administrator username and password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-sand px-4 py-6 sm:px-6 sm:py-12">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-[1.75rem] bg-white shadow-2xl shadow-pitch-900/10 sm:rounded-[2rem] md:grid-cols-[.9fr_1.1fr]">
        <div className="bg-pitch-900 p-6 text-white sm:p-10 md:p-12">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-coral text-pitch-950"><Trophy size={20} /></div>
          <p className="mt-8 text-xs font-bold uppercase tracking-[0.2em] text-coral md:mt-16">Official workspace</p>
          <h1 className="mt-3 text-2xl font-bold leading-tight sm:text-3xl md:mt-4 md:text-4xl">Run matchday with confidence.</h1>
          <p className="mt-3 text-sm leading-6 text-white/55 md:mt-5">Sign in to configure the tournament, record ballots, and prepare the official competition workflow.</p>
        </div>
        <form className="p-6 sm:p-10 md:p-12" onSubmit={handleSubmit}>
          <div className="flex items-center gap-3 text-pitch-950"><LockKeyhole size={20} className="shrink-0 text-coral" /><h2 className="text-xl font-bold sm:text-2xl">Official workspace sign in</h2></div>
          <p className="mt-2.5 text-sm leading-6 text-slate-500 sm:mt-3">Use the account assigned to you by the tournament administrator.</p>
          <label className="mt-6 block text-sm font-semibold text-slate-700 sm:mt-8">Username<input className="mt-2 min-h-[46px] w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" type="text" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
          <label className="mt-4 block text-sm font-semibold text-slate-700 sm:mt-5">Password<div className="relative mt-2"><input className="min-h-[46px] w-full rounded-xl border border-slate-200 px-4 py-3 pr-12 text-sm outline-none transition focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} required /><button className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-slate-400 hover:text-pitch-900" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
          {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
          <button className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-pitch-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-pitch-800 disabled:cursor-not-allowed disabled:opacity-60 sm:mt-7" disabled={submitting} type="submit">{submitting ? 'Signing in…' : 'Sign in'}<ArrowRight size={16} /></button>
        </form>
      </div>
    </main>
  );
}
