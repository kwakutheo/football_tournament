import Link from 'next/link';
import { ArrowRight, CalendarDays, ChevronRight, Trophy } from 'lucide-react';

export default function PublicHomePage() {
  return (
    <main className="min-h-screen overflow-hidden bg-sand">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 lg:px-8">
        <div className="flex items-center gap-3"><div className="rounded-xl bg-pitch-900 p-2.5 text-coral"><Trophy size={18} /></div><span className="font-bold tracking-tight text-pitch-950">Otwetiri Tournament</span></div>
        <Link className="rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800" href="/admin">Admin workspace</Link>
      </nav>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-6 pb-20 pt-14 lg:grid-cols-[1.05fr_.95fr] lg:px-8 lg:pb-28 lg:pt-24">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-coral/30 bg-coral/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-orange-800"><span className="h-1.5 w-1.5 rounded-full bg-coral" /> Official tournament hub</p>
          <h1 className="mt-7 max-w-2xl text-5xl font-bold leading-[1.03] tracking-[-0.04em] text-pitch-950 sm:text-7xl">Football brings Otwetiri together.</h1>
          <p className="mt-7 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">Follow the official fixtures, results, and standings for the Junior and Senior competitions in one place.</p>
          <div className="mt-9 flex flex-wrap gap-3"><Link className="inline-flex items-center gap-2 rounded-xl bg-pitch-900 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-pitch-900/20 hover:bg-pitch-800" href="/public">Explore competitions <ArrowRight size={16} /></Link><a className="inline-flex items-center gap-2 rounded-xl border border-pitch-900/15 px-5 py-3.5 text-sm font-semibold text-pitch-900 hover:bg-white" href="#competitions">View schedule <CalendarDays size={16} /></a></div>
        </div>
        <div className="relative">
          <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-coral/20 blur-3xl" />
          <div className="relative rounded-[2rem] bg-pitch-900 p-6 text-white shadow-2xl shadow-pitch-900/20 sm:p-8">
            <div className="flex items-center justify-between border-b border-white/10 pb-6"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-white/45">Next matchday</p><p className="mt-2 text-2xl font-bold">Coming soon</p></div><div className="rounded-xl bg-coral p-3 text-pitch-950"><CalendarDays size={20} /></div></div>
            <div className="py-8"><p className="text-sm text-white/50">The official match schedule will be published here once the tournament ballot is confirmed.</p><div className="mt-8 space-y-3"><div className="rounded-xl border border-white/10 bg-white/5 p-4"><div className="flex items-center justify-between"><span className="text-sm font-semibold">Junior Competition</span><span className="text-xs text-coral">6 fixtures</span></div></div><div className="rounded-xl border border-white/10 bg-white/5 p-4"><div className="flex items-center justify-between"><span className="text-sm font-semibold">Senior Competition</span><span className="text-xs text-coral">6 fixtures</span></div></div></div></div>
            <p className="border-t border-white/10 pt-5 text-xs leading-5 text-white/40">Official results and standings are published after administrator approval.</p>
          </div>
        </div>
      </section>
      <section className="border-t border-pitch-900/10 bg-white/60" id="competitions"><div className="mx-auto max-w-7xl px-6 py-14 lg:px-8"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">The tournament</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Two competitions. One community.</h2></div><Link className="inline-flex items-center gap-1 text-sm font-bold text-pitch-700" href="/public">Competition details <ChevronRight size={16} /></Link></div><div className="mt-8 grid gap-4 md:grid-cols-2"><div className="rounded-2xl bg-pitch-900 p-6 text-white"><p className="text-sm font-semibold text-coral">01</p><h3 className="mt-12 text-2xl font-bold">Junior Competition</h3><p className="mt-2 text-sm text-white/50">Fixtures and results for the next generation of Otwetiri football.</p></div><div className="rounded-2xl bg-coral p-6 text-pitch-950"><p className="text-sm font-semibold text-pitch-900/60">02</p><h3 className="mt-12 text-2xl font-bold">Senior Competition</h3><p className="mt-2 text-sm text-pitch-900/60">The main competition, bringing every suburb together on matchday.</p></div></div></div></section>
    </main>
  );
}
