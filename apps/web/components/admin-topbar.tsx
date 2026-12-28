'use client';

import { Bell, ChevronDown, LogOut, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BrandMark } from './brand-mark';
import {
  administrationNavigation,
  getVisibleWorkspaceNavigation,
  isNavItemActive
} from './admin-nav-config';
import {
  apiRequest,
  getPreferredTournamentId,
  getStoredAuthToken,
  getStoredAuthUser,
  setSelectedTournamentId,
  type StoredAuthUser,
  type TournamentOption
} from '../lib/api-client';

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInitials(fullName?: string): string {
  if (!fullName) return 'AD';
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first) return 'AD';
  if (!last || parts.length === 1) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function AdminTopbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);
  const [greetingPrefix, setGreetingPrefix] = useState('Welcome back');
  const [tournaments, setTournaments] = useState<TournamentOption[]>([]);
  const [selectedTournamentId, setSelectedTournamentIdState] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setGreetingPrefix(getGreetingPrefix());
    const user = getStoredAuthUser();
    const token = getStoredAuthToken();
    setCurrentUser(user);
    if (!user || !token || !user.roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN'].includes(role))) return;
    void apiRequest<TournamentOption[]>('/tournaments', undefined, token)
      .then((items) => {
        setTournaments(items);
        const preferredId = getPreferredTournamentId(items);
        if (preferredId) setSelectedTournamentIdState(preferredId);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const visibleNavigation = getVisibleWorkspaceNavigation(currentUser);
  const displayName = currentUser?.fullName?.trim().split(/\s+/)[0] || 'Administrator';

  function handleTournamentChange(value: string): void {
    setSelectedTournamentId(value);
    setSelectedTournamentIdState(value);
    window.location.reload();
  }

  function logout(): void {
    window.localStorage.removeItem('otwetiri_access_token');
    window.localStorage.removeItem('otwetiri_auth_user');
    setDrawerOpen(false);
    router.replace('/login');
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur print:hidden">
        <div className="flex min-h-16 items-center justify-between gap-2 px-4 py-2.5 sm:min-h-20 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
            <button
              aria-controls="admin-mobile-drawer"
              aria-expanded={drawerOpen}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 text-slate-600 transition hover:bg-slate-100 lg:hidden"
              onClick={() => setDrawerOpen(true)}
              type="button"
            >
              <Menu size={20} />
            </button>
            <Link className="shrink-0 lg:hidden" href="/admin" aria-label="Otwetiri admin overview">
              <BrandMark compact />
            </Link>
            <div className="min-w-0 hidden sm:block">
              <p className="truncate text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                Tournament control room
              </p>
              <h1 className="mt-0.5 truncate text-base font-bold tracking-tight text-pitch-950 lg:text-lg">
                {greetingPrefix}, {displayName}
              </h1>
            </div>
            <div className="min-w-0 sm:hidden">
              <p className="truncate text-sm font-bold tracking-tight text-pitch-950">Otwetiri</p>
              <p className="truncate text-[11px] font-medium text-slate-400">{displayName}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {tournaments.length > 0 && (
              <select
                aria-label="Select tournament season"
                className="hidden h-10 max-w-44 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 outline-none transition focus:border-pitch-500 md:block lg:max-w-52"
                onChange={(event) => handleTournamentChange(event.target.value)}
                value={selectedTournamentId}
              >
                <option value="" disabled>Select season</option>
                {tournaments.map((tournament) => (
                  <option key={tournament.id} value={tournament.id}>
                    {tournament.seasonLabel || tournament.name} · {tournament.status || 'DRAFT'}
                  </option>
                ))}
              </select>
            )}
            <button
              aria-label="Notifications"
              className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100"
              type="button"
            >
              <Bell size={19} />
              <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-coral" />
            </button>
            <button
              aria-label="Log out"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 sm:px-3"
              onClick={logout}
              type="button"
            >
              <LogOut size={17} />
              <span className="hidden sm:inline">Log out</span>
            </button>
            <div className="hidden items-center gap-3 border-l border-slate-200 pl-3 xl:flex">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pitch-100 text-xs font-bold text-pitch-700">
                {getInitials(currentUser?.fullName)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800">{currentUser?.fullName || 'Admin User'}</p>
                <p className="truncate text-xs text-slate-400">{currentUser?.roles[0]?.replaceAll('_', ' ') || 'Administrator'}</p>
              </div>
              <ChevronDown size={16} className="shrink-0 text-slate-400" />
            </div>
          </div>
        </div>

        {tournaments.length > 0 && (
          <div className="border-t border-slate-100 px-4 py-2 md:hidden">
            <select
              aria-label="Select tournament season"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-pitch-500 focus:bg-white"
              onChange={(event) => handleTournamentChange(event.target.value)}
              value={selectedTournamentId}
            >
              <option value="" disabled>Select season</option>
              {tournaments.map((tournament) => (
                <option key={tournament.id} value={tournament.id}>
                  {tournament.seasonLabel || tournament.name} · {tournament.status || 'DRAFT'}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {drawerOpen && (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex lg:hidden print:hidden"
          id="admin-mobile-drawer"
          role="dialog"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-pitch-950/60 backdrop-blur-sm transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[min(19rem,86vw)] flex-col bg-pitch-950 px-4 py-5 text-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 px-1">
              <Link href="/admin" onClick={() => setDrawerOpen(false)}>
                <BrandMark />
              </Link>
              <button
                aria-label="Close navigation menu"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white"
                onClick={() => setDrawerOpen(false)}
                type="button"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-7 flex-1 overflow-y-auto pr-1">
              <p className="mb-2.5 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-white/35">Workspace</p>
              <nav aria-label="Mobile workspace navigation" className="space-y-1">
                {visibleNavigation.map(({ label, icon: Icon, href }) => {
                  const active = isNavItemActive(pathname, href);
                  return (
                    <Link
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        active
                          ? 'bg-white/15 text-white shadow-sm'
                          : 'text-white/65 hover:bg-white/5 hover:text-white'
                      }`}
                      href={href}
                      key={href}
                      onClick={() => setDrawerOpen(false)}
                    >
                      <Icon className={`shrink-0 ${active ? 'text-coral' : ''}`} size={18} />
                      <span className="truncate">{label}</span>
                    </Link>
                  );
                })}
              </nav>

              <p className="mb-2.5 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-white/35">Administration</p>
              <nav aria-label="Mobile administration navigation" className="space-y-1">
                {administrationNavigation.map(({ label, icon: Icon, href }) => {
                  const active = isNavItemActive(pathname, href);
                  return (
                    <Link
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        active
                          ? 'bg-white/15 text-white shadow-sm'
                          : 'text-white/65 hover:bg-white/5 hover:text-white'
                      }`}
                      href={href}
                      key={href}
                      onClick={() => setDrawerOpen(false)}
                    >
                      <Icon className={`shrink-0 ${active ? 'text-coral' : ''}`} size={18} />
                      <span className="truncate">{label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="mt-4 border-t border-white/10 pt-4">
              <div className="flex items-center gap-3 px-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-coral/20 text-xs font-bold text-coral">
                  {getInitials(currentUser?.fullName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{currentUser?.fullName || 'Admin User'}</p>
                  <p className="truncate text-xs text-white/45">{currentUser?.roles[0]?.replaceAll('_', ' ') || 'Administrator'}</p>
                </div>
              </div>
              <button
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                onClick={logout}
                type="button"
              >
                <LogOut size={16} />
                Log out
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
