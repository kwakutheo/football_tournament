'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BrandMark } from './brand-mark';
import {
  administrationNavigation,
  getVisibleWorkspaceNavigation,
  isNavItemActive
} from './admin-nav-config';
import { getStoredAuthUser, type StoredAuthUser } from '../lib/api-client';

export function AdminSidebar() {
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);

  useEffect(() => {
    setCurrentUser(getStoredAuthUser());
  }, []);

  const visibleNavigation = getVisibleWorkspaceNavigation(currentUser);

  return (
    <aside className="hidden w-72 shrink-0 flex-col bg-pitch-950 px-5 py-6 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto print:hidden">
      <Link className="block focus-visible:rounded-2xl" href="/admin">
        <BrandMark />
      </Link>
      <div className="mt-10 flex-1">
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-white/35">Workspace</p>
        <nav aria-label="Workspace navigation" className="space-y-1">
          {visibleNavigation.map(({ label, icon: Icon, href }) => {
            const active = isNavItemActive(pathname, href);
            return (
              <Link
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-white/60 hover:bg-white/5 hover:text-white'
                }`}
                href={href}
                key={href}
              >
                <Icon className={`shrink-0 ${active ? 'text-coral' : ''}`} size={18} />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </nav>
        <p className="mb-3 mt-8 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-white/35">Administration</p>
        <nav aria-label="Administration navigation" className="space-y-1">
          {administrationNavigation.map(({ label, icon: Icon, href }) => {
            const active = isNavItemActive(pathname, href);
            return (
              <Link
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-white/60 hover:bg-white/5 hover:text-white'
                }`}
                href={href}
                key={href}
              >
                <Icon className={`shrink-0 ${active ? 'text-coral' : ''}`} size={18} />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
