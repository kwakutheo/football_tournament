'use client';

import { Bell, ChevronDown, LogOut, Menu } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BrandMark } from './brand-mark';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken, getStoredAuthUser, setSelectedTournamentId, StoredAuthUser, TournamentOption } from '../lib/api-client';

const mobileNavigation: Array<[string, string]> = [
  ['Overview', '/admin'],
  ['Live matchday', '/admin/live'],
  ['Fixtures', '/admin/fixtures'],
  ['Match results', '/admin/results'],
  ['Players & awards', '/admin/players'],
  ['Reports', '/admin/reports'],
  ['Audit trail', '/admin/audit'],
  ['Access control', '/admin/staff'],
  ['Settings', '/admin/settings']
];

export function AdminTopbar() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);
  const [tournaments, setTournaments] = useState<TournamentOption[]>([]);
  const [selectedTournamentId, setSelectedTournamentIdState] = useState('');
  useEffect(() => {
    const user = getStoredAuthUser();
    const token = getStoredAuthToken();
    setCurrentUser(user);
    if (!user || !token || !user.roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN'].includes(role))) return;
    void apiRequest<TournamentOption[]>('/tournaments', undefined, token).then((items) => {
      setTournaments(items);
      const preferredId = getPreferredTournamentId(items);
      if (preferredId) setSelectedTournamentIdState(preferredId);
    }).catch(() => undefined);
  }, []);
  const reporterOnly = currentUser?.roles.includes('LIVE_REPORTER') && !currentUser.roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN', 'RESULT_RECORDER'].includes(role));
  const visibleNavigation = reporterOnly ? mobileNavigation.filter(([, href]) => href === '/admin/live') : mobileNavigation;

  function logout(): void {
    window.localStorage.removeItem('otwetiri_access_token');
    window.localStorage.removeItem('otwetiri_auth_user');
    router.replace('/login');
  }

  return (
    <header className="flex h-20 items-center justify-between border-b border-slate-200/80 bg-white px-5 sm:px-8">
      <div className="flex items-center gap-4">
        <div className="lg:hidden"><BrandMark compact /></div>
        <details className="relative lg:hidden">
          <summary className="list-none rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Open navigation"><Menu size={20} /></summary>
          <div className="absolute left-0 top-10 z-20 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
            {visibleNavigation.map(([label, href]) => <Link className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-pitch-900 hover:bg-slate-50" href={href} key={href}>{label}</Link>)}
          </div>
        </details>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Tournament control room</p>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-pitch-950">Good morning, Administrator</h1>
        </div>
      </div>
      <div className="flex items-center gap-3">
        {tournaments.length > 0 && <select className="max-w-40 rounded-xl border border-slate-200 bg-white px-2.5 py-2.5 text-xs font-semibold text-slate-600 outline-none focus:border-pitch-500" aria-label="Select tournament season" value={selectedTournamentId} onChange={(event) => { setSelectedTournamentId(event.target.value); setSelectedTournamentIdState(event.target.value); window.location.reload(); }}><option value="" disabled>Select season</option>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.seasonLabel || tournament.name} · {tournament.status || 'DRAFT'}</option>)}</select>}
        <button className="relative rounded-xl p-2.5 text-slate-500 hover:bg-slate-100" type="button" aria-label="Notifications">
          <Bell size={19} />
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-coral" />
        </button>
        <button className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={logout} type="button" aria-label="Log out">
          <LogOut size={17} />
          <span className="hidden sm:inline">Log out</span>
        </button>
        <div className="hidden items-center gap-3 border-l border-slate-200 pl-4 sm:flex">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-pitch-100 text-xs font-bold text-pitch-700">AD</div>
          <div>
            <p className="text-sm font-semibold text-slate-800">{currentUser?.fullName || 'Admin User'}</p>
            <p className="text-xs text-slate-400">{currentUser?.roles[0] || 'Administrator'}</p>
          </div>
          <ChevronDown size={16} className="text-slate-400" />
        </div>
      </div>
    </header>
  );
}
