import Link from 'next/link';
import { MoreHorizontal, Trophy } from 'lucide-react';

type PublicSection = 'home' | 'live' | 'reports' | 'discipline';

interface PublicHeaderProps {
  current?: PublicSection;
}

const baseLinkClass = 'inline-flex min-h-[42px] items-center justify-center rounded-xl px-3.5 py-2.5 text-sm font-semibold transition';

export function PublicHeader({ current = 'home' }: PublicHeaderProps) {
  return (
    <header className="border-b border-pitch-900/10 bg-sand/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
        <Link className="flex min-w-0 items-center gap-2.5 text-pitch-950" href="/" aria-label="Otwetiri tournament home">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pitch-900 text-coral"><Trophy size={18} /></span>
          <span className="truncate text-sm font-extrabold tracking-tight sm:text-base">Otwetiri Tournament</span>
        </Link>
        <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Public tournament navigation">
          <Link className={`${baseLinkClass} ${current === 'home' ? 'bg-white text-pitch-950 shadow-sm' : 'text-pitch-700 hover:bg-white'}`} href="/">Home</Link>
          <details className="relative">
            <summary className="flex h-[42px] w-[42px] cursor-pointer list-none items-center justify-center rounded-xl text-pitch-700 transition hover:bg-white [&::-webkit-details-marker]:hidden" aria-label="More navigation options" title="More options"><MoreHorizontal size={22} /></summary>
            <div className="absolute right-0 z-20 mt-2 w-44 rounded-xl border border-pitch-900/10 bg-white p-1.5 shadow-lg" role="menu">
              <Link className={`flex min-h-[40px] items-center rounded-lg px-3 text-sm font-semibold transition ${current === 'live' ? 'bg-coral/15 text-pitch-950' : 'text-pitch-700 hover:bg-pitch-50'}`} href="/public/live" role="menuitem">Live</Link>
              <Link className={`flex min-h-[40px] items-center rounded-lg px-3 text-sm font-semibold transition ${current === 'reports' ? 'bg-pitch-50 text-pitch-950' : 'text-pitch-700 hover:bg-pitch-50'}`} href="/public/reports" role="menuitem">Results</Link>
              <Link className={`flex min-h-[40px] items-center rounded-lg px-3 text-sm font-semibold transition ${current === 'discipline' ? 'bg-pitch-50 text-pitch-950' : 'text-pitch-700 hover:bg-pitch-50'}`} href="/public/discipline" role="menuitem">Discipline</Link>
              <Link className="flex min-h-[40px] items-center rounded-lg px-3 text-sm font-semibold text-pitch-950 transition hover:bg-pitch-50" href="/admin" role="menuitem">Admin</Link>
            </div>
          </details>
        </nav>
      </div>
    </header>
  );
}
