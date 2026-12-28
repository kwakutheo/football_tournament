'use client';

import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  FileBarChart,
  History,
  LayoutDashboard,
  Radio,
  Settings2,
  ShieldCheck,
  UsersRound
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BrandMark } from './brand-mark';
import { getStoredAuthUser, StoredAuthUser } from '../lib/api-client';

const navigation = [
  { label: 'Overview', icon: LayoutDashboard, href: '/admin', active: true },
  { label: 'Teams & ballots', icon: UsersRound, href: '/admin/setup', active: false },
  { label: 'Balloting', icon: ClipboardCheck, href: '/admin/ballots', active: false },
  { label: 'Fixtures', icon: CalendarDays, href: '/admin/fixtures', active: false },
  { label: 'Match results', icon: ClipboardCheck, href: '/admin/results', active: false },
  { label: 'Players & awards', icon: UsersRound, href: '/admin/players', active: false },
  { label: 'League tables', icon: BarChart3, href: '/admin/standings', active: false },
  { label: 'Reports', icon: FileBarChart, href: '/admin/reports', active: false },
  { label: 'Live matchday', icon: Radio, href: '/admin/live', active: false },
  { label: 'Audit trail', icon: History, href: '/admin/audit', active: false }
];

export function AdminSidebar() {
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);
  useEffect(() => { setCurrentUser(getStoredAuthUser()); }, []);
  const reporterOnly = currentUser?.roles.includes('LIVE_REPORTER') && !currentUser.roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN', 'RESULT_RECORDER'].includes(role));
  const visibleNavigation = reporterOnly ? navigation.filter((item) => item.href === '/admin/live') : navigation;

  return (
    <aside className="hidden min-h-screen w-72 shrink-0 flex-col bg-pitch-950 px-5 py-6 text-white lg:flex">
      <BrandMark />
      <div className="mt-14 flex-1">
        <p className="mb-4 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-white/35">Workspace</p>
        <nav className="space-y-1">
            {visibleNavigation.map(({ label, icon: Icon, href, active }) => (
              <Link
                className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${active || pathname === href ? 'bg-white/10 text-white' : 'text-white/55 hover:bg-white/5 hover:text-white'}`}
              href={href}
              key={label}
            >
              <Icon size={18} />
              {label}
            </Link>
          ))}
        </nav>
        <p className="mb-4 mt-10 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-white/35">Administration</p>
        <Link className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${pathname === '/admin/staff' ? 'bg-white/10 text-white' : 'text-white/55 hover:bg-white/5 hover:text-white'}`} href="/admin/staff">
          <ShieldCheck size={18} />
          Access control
        </Link>
        <Link className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${pathname === '/admin/settings' ? 'bg-white/10 text-white' : 'text-white/55 hover:bg-white/5 hover:text-white'}`} href="/admin/settings">
          <Settings2 size={18} />
          Settings
        </Link>
      </div>
    </aside>
  );
}
