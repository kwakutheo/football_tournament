'use client';

import Link from 'next/link';
import { Download, Home, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getApiBaseUrl, getPublicTournamentId } from '../../../lib/api-client';
import { PublicHeader } from '../../../components/public-header';

interface TournamentSummary {
  id: string;
  name: string;
  status: string;
}

export default function PublicReportsPage() {
  const [tournament, setTournament] = useState<TournamentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load(): Promise<void> {
      try {
        const tournaments = await apiRequest<TournamentSummary[]>('/public/tournaments');
        const publicTournamentId = getPublicTournamentId(tournaments);
        setTournament(tournaments.find((item) => item.id === publicTournamentId) ?? null);
      } catch {
        setError('Public reports are temporarily unavailable. Please try again shortly.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  if (loading) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">Loading public reports…</main>;
  if (error) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-red-700">{error}</main>;

  const reportUrl = (name: string): string => `${getApiBaseUrl()}/public/tournaments/${tournament?.id}/${name}.csv`;

  return (
    <main className="min-h-screen bg-sand pb-12 sm:pb-16">
      <PublicHeader current="reports" />
      <div className="mx-auto max-w-4xl">
        <section className="mt-5 rounded-[1.75rem] bg-pitch-900 p-5 text-white sm:mt-8 sm:rounded-[2rem] sm:p-10">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Results and downloads</p><h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-5xl">Find the official records.</h1><p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">Download the published match schedule or league tables to share, print, or open in Excel.</p></div><button className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 print:hidden" onClick={() => window.print()} type="button"><Printer size={16} /> Print this page</button></div>
        </section>
        {!tournament ? <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">No tournament has been published yet.</section> : <section className="mt-6 grid gap-4 sm:grid-cols-2 sm:gap-6">
          <a className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft transition hover:border-coral sm:p-6" download href={reportUrl('fixtures')}><Download className="text-coral" size={22} /><h2 className="mt-4 text-lg font-bold text-pitch-950 sm:mt-5 sm:text-xl">Match schedule</h2><p className="mt-2 text-sm leading-6 text-slate-500">{tournament.name} match times, venues, teams, and published scores.</p><span className="mt-4 inline-block text-sm font-bold text-pitch-700 sm:mt-5">Download schedule</span></a>
          <a className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft transition hover:border-coral sm:p-6" download href={reportUrl('standings')}><Download className="text-coral" size={22} /><h2 className="mt-4 text-lg font-bold text-pitch-950 sm:mt-5 sm:text-xl">League tables</h2><p className="mt-2 text-sm leading-6 text-slate-500">Junior and senior tables calculated from approved match results.</p><span className="mt-4 inline-block text-sm font-bold text-pitch-700 sm:mt-5">Download tables</span></a>
        </section>}
        <p className="mt-6 text-xs leading-5 text-slate-400">For a PDF copy, choose “Print” and then “Save as PDF” in your browser.</p>
        <div className="mt-6 flex justify-center sm:justify-start print:hidden">
          <Link className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-pitch-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800" href="/">
            <Home size={16} />
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
