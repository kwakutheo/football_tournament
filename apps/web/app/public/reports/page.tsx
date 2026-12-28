'use client';

import Link from 'next/link';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getApiBaseUrl, getPublicTournamentId } from '../../../lib/api-client';

interface TournamentSummary {
  id: string;
  name: string;
  status: string;
}

export default function PublicReportsPage() {
  const [tournament, setTournament] = useState<TournamentSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load(): Promise<void> {
      try {
        const tournaments = await apiRequest<TournamentSummary[]>('/public/tournaments');
        const publicTournamentId = getPublicTournamentId(tournaments);
        setTournament(tournaments.find((item) => item.id === publicTournamentId) ?? null);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  if (loading) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">Loading public reports…</main>;

  const reportUrl = (name: string): string => `${getApiBaseUrl()}/public/tournaments/${tournament?.id}/${name}.csv`;

  return (
    <main className="min-h-screen bg-sand px-5 py-6 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-4xl">
        <nav className="flex items-center justify-between gap-4">
          <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/public"><ArrowLeft size={16} /> Back to competitions</Link>
          <button className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-pitch-900" onClick={() => window.print()} type="button"><Printer size={16} /> Print</button>
        </nav>
        <section className="mt-10 rounded-[2rem] bg-pitch-900 p-8 text-white sm:p-10">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Public reports</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">Published tournament records.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">Download the official published schedule and standings. Files are CSV format and open in Excel or other spreadsheet software.</p>
        </section>
        {!tournament ? <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">No tournament has been published yet.</section> : <section className="mt-6 grid gap-6 sm:grid-cols-2">
          <a className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft transition hover:border-coral" download href={reportUrl('fixtures')}><Download className="text-coral" size={22} /><h2 className="mt-5 text-xl font-bold text-pitch-950">Published fixtures</h2><p className="mt-2 text-sm leading-6 text-slate-500">{tournament.name} schedule, venues, teams, and approved scores.</p><span className="mt-5 inline-block text-sm font-bold text-pitch-700">Download CSV</span></a>
          <a className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft transition hover:border-coral" download href={reportUrl('standings')}><Download className="text-coral" size={22} /><h2 className="mt-5 text-xl font-bold text-pitch-950">Official standings</h2><p className="mt-2 text-sm leading-6 text-slate-500">Junior and senior tables calculated from approved results.</p><span className="mt-5 inline-block text-sm font-bold text-pitch-700">Download CSV</span></a>
        </section>}
        <p className="mt-6 text-xs leading-5 text-slate-400">For a PDF copy, use Print and choose “Save as PDF” in your browser.</p>
      </div>
    </main>
  );
}
