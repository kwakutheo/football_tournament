import {
  Activity,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  FileBarChart,
  Handshake,
  History,
  LayoutDashboard,
  Radio,
  Settings2,
  ShieldCheck,
  ShieldAlert,
  UsersRound,
  type LucideIcon
} from 'lucide-react';
import type { StoredAuthUser } from '../lib/api-client';

export interface AdminNavItem {
  label: string;
  icon: LucideIcon;
  href: string;
}

export const workspaceNavigation: AdminNavItem[] = [
  { label: 'Overview', icon: LayoutDashboard, href: '/admin' },
  { label: 'Teams', icon: UsersRound, href: '/admin/setup' },
  { label: 'Balloting (draw)', icon: ClipboardCheck, href: '/admin/ballots' },
  { label: 'Fixtures', icon: CalendarDays, href: '/admin/fixtures' },
  { label: 'Match results', icon: ClipboardCheck, href: '/admin/results' },
  { label: 'Match statistics', icon: Activity, href: '/admin/match-statistics' },
  { label: 'Discipline', icon: ShieldAlert, href: '/admin/discipline' },
  { label: 'Players', icon: UsersRound, href: '/admin/players' },
  { label: 'League tables', icon: BarChart3, href: '/admin/standings' },
  { label: 'Reports', icon: FileBarChart, href: '/admin/reports' },
  { label: 'Live matchday', icon: Radio, href: '/admin/live' },
  { label: 'Friendly matches', icon: Handshake, href: '/admin/friendly-matches' },
  { label: 'Audit trail', icon: History, href: '/admin/audit' }
];

export const administrationNavigation: AdminNavItem[] = [
  { label: 'Access control', icon: ShieldCheck, href: '/admin/staff' },
  { label: 'Settings', icon: Settings2, href: '/admin/settings' }
];

export function isReporterOnly(user: StoredAuthUser | null): boolean {
  if (!user) return false;
  return (
    user.roles.includes('LIVE_REPORTER') &&
    !user.roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN', 'RESULT_RECORDER'].includes(role))
  );
}

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/admin') return pathname === '/admin';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function getVisibleWorkspaceNavigation(user: StoredAuthUser | null): AdminNavItem[] {
  return isReporterOnly(user)
    ? workspaceNavigation.filter((item) => item.href === '/admin/live' || item.href === '/admin/friendly-matches')
    : workspaceNavigation;
}
