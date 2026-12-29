import Link from 'next/link';
import { Trophy } from 'lucide-react';

type PublicSection = 'home' | 'live' | 'reports';

interface PublicHeaderProps {
  current?: PublicSection;
}

const baseLinkClass = 'inline-flex min-h-[42px] items-center justify-center rounded-xl px-3.5 py-2.5 text-sm font-semibold transition';

export function PublicHeader({ current = 'home' }: PublicHeaderProps) {
  return (
    <header className="border-b border-pitch-900/10 bg-sand/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
        <Link className="flex min-w-0 items-center gap-2.5 text-pitch-950" href="/public" aria-label="Otwetiri tournament home">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pitch-900 text-coral"><Trophy size={18} /></span>
          <span className="truncate text-sm font-extrabold tracking-tight sm:text-base">Otwetiri Tournament</span>
        </Link>
        <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Public tournament navigation">
          <Link className={`${baseLinkClass} ${current === 'home' ? 'bg-white text-pitch-950 shadow-sm' : 'text-pitch-700 hover:bg-white'}`} href="/public">Home</Link>
          <Link className={`${baseLinkClass} ${current === 'live' ? 'bg-coral text-pitch-950' : 'text-pitch-700 hover:bg-white'}`} href="/public/live">Live</Link>
          <Link className={`${baseLinkClass} ${current === 'reports' ? 'bg-white text-pitch-950 shadow-sm' : 'text-pitch-700 hover:bg-white'}`} href="/public/reports">Results</Link>
          <Link className="hidden min-h-[42px] items-center rounded-xl bg-pitch-900 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800 sm:inline-flex" href="/admin">Admin</Link>
        </nav>
      </div>
    </header>
  );
}
