import Link from 'next/link';
import { ArrowRight, CalendarDays, ChevronRight, Trophy } from 'lucide-react';

export default function PublicHomePage() {
  return (
    <main className="min-h-screen overflow-x-clip bg-sand">
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="shrink-0 rounded-xl bg-pitch-900 p-2 text-coral sm:p-2.5"><Trophy size={18} /></div>
          <span className="truncate text-sm font-bold tracking-tight text-pitch-950 sm:text-base">Otwetiri Tournament</span>
        </div>
        <Link className="shrink-0 whitespace-nowrap rounded-xl bg-pitch-900 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-pitch-800 sm:px-4 sm:text-sm" href="/admin">Admin workspace</Link>
      </nav>
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-8 sm:gap-12 sm:px-6 sm:pb-20 sm:pt-14 lg:grid-cols-[1.05fr_.95fr] lg:px-8 lg:pb-28 lg:pt-24">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full border border-coral/30 bg-coral/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-orange-800 sm:text-xs sm:tracking-[0.16em]"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-coral" /> Official tournament hub</p>
          <h1 className="mt-6 max-w-2xl text-[2.35rem] font-bold leading-[1.06] tracking-[-0.04em] text-pitch-950 sm:mt-7 sm:text-6xl sm:leading-[1.03] lg:text-7xl">Football brings Otwetiri together.</h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 sm:mt-7 sm:text-lg">Follow the official fixtures, results, and standings for the Junior and Senior competitions in one place.</p>
          <div className="mt-8 flex flex-col gap-3 sm:mt-9 sm:flex-row sm:flex-wrap"><Link className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-pitch-900 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-pitch-900/20 transition hover:bg-pitch-800 sm:w-auto" href="/public">Explore competitions <ArrowRight size={16} /></Link><a className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-pitch-900/15 px-5 py-3.5 text-sm font-semibold text-pitch-900 transition hover:bg-white sm:w-auto" href="#competitions">View schedule <CalendarDays size={16} /></a></div>
        </div>
        <div className="relative min-w-0">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-coral/20 blur-3xl" />
          <div className="relative rounded-[1.75rem] bg-pitch-900 p-5 text-white shadow-2xl shadow-pitch-900/20 sm:rounded-[2rem] sm:p-8">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-5 sm:pb-6"><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[0.18em] text-white/45">Next matchday</p><p className="mt-2 text-xl font-bold sm:text-2xl">Coming soon</p></div><div className="shrink-0 rounded-xl bg-coral p-2.5 text-pitch-950 sm:p-3"><CalendarDays size={20} /></div></div>
            <div className="py-6 sm:py-8"><p className="text-sm text-white/50">The official match schedule will be published here once the tournament ballot is confirmed.</p><div className="mt-6 space-y-3 sm:mt-8"><div className="rounded-xl border border-white/10 bg-white/5 p-4"><div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Junior Competition</span><span className="shrink-0 text-xs text-coral">6 fixtures</span></div></div><div className="rounded-xl border border-white/10 bg-white/5 p-4"><div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Senior Competition</span><span className="shrink-0 text-xs text-coral">6 fixtures</span></div></div></div></div>
            <p className="border-t border-white/10 pt-5 text-xs leading-5 text-white/40">Official results and standings are published after administrator approval.</p>
          </div>
        </div>
      </section>
      <section className="border-t border-pitch-900/10 bg-white/60" id="competitions"><div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-14 lg:px-8"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">The tournament</p><h2 className="mt-2 text-2xl font-bold tracking-tight text-pitch-950 sm:text-3xl">Two competitions. One community.</h2></div><Link className="inline-flex items-center gap-1 text-sm font-bold text-pitch-700" href="/public">Competition details <ChevronRight size={16} /></Link></div><div className="mt-8 grid gap-4 md:grid-cols-2"><div className="rounded-2xl bg-pitch-900 p-5 text-white sm:p-6"><p className="text-sm font-semibold text-coral">01</p><h3 className="mt-8 text-xl font-bold sm:mt-12 sm:text-2xl">Junior Competition</h3><p className="mt-2 text-sm text-white/50">Fixtures and results for the next generation of Otwetiri football.</p></div><div className="rounded-2xl bg-coral p-5 text-pitch-950 sm:p-6"><p className="text-sm font-semibold text-pitch-900/60">02</p><h3 className="mt-8 text-xl font-bold sm:mt-12 sm:text-2xl">Senior Competition</h3><p className="mt-2 text-sm text-pitch-900/60">The main competition, bringing every suburb together on matchday.</p></div></div></div></section>
    </main>
  );
}
