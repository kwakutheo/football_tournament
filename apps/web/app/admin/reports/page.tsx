'use client';

import { Download, FileBarChart, FileText, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, downloadApiFile, getPreferredTournamentId, getStoredAuthToken, TournamentOption } from '../../../lib/api-client';

interface FixtureReport { competition: string; competitionName: string; matchNumber: number; matchDate: string | null; kickOffTime: string | null; venue: string | null; status: string; published: boolean; homeTeam: string; awayTeam: string; }
interface ResultReport { competition: string; matchNumber: number; homeTeam: string; awayTeam: string; homeGoals: number | null; awayGoals: number | null; resultStatus: string; referee: string | null; }
interface Standing { rank: number; teamName: string; suburbName: string; played: number; wins: number; draws: number; losses: number; goalDifference: number; points: number; }
interface StandingReport { competition: string; competitionName: string; standings: Standing[]; }
interface StatisticsReport { tournament: { name: string }; totalResults: number; approvedResults: number; competitions: Array<{ code: string; teamCount: number; fixtureCount: number; publishedFixtureCount: number; approvedResultCount: number; submittedResultCount: number; rejectedResultCount: number }>; }

export default function ReportsPage() {
  const [fixtures, setFixtures] = useState<FixtureReport[]>([]);
  const [results, setResults] = useState<ResultReport[]>([]);
  const [standings, setStandings] = useState<StandingReport[]>([]);
  const [statistics, setStatistics] = useState<StatisticsReport | null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load(): Promise<void> {
      const token = getStoredAuthToken();
      if (!token) { window.location.href = '/login'; return; }
      try {
        const tournaments = await apiRequest<TournamentOption[]>('/tournaments', undefined, token);
        const preferredTournamentId = getPreferredTournamentId(tournaments);
        setSelectedTournamentId(preferredTournamentId || '');
        const query = preferredTournamentId ? `?tournamentId=${encodeURIComponent(preferredTournamentId)}` : '';
        const [fixtureReport, resultReport, standingsReport, statisticsReport] = await Promise.all([
          apiRequest<FixtureReport[]>(`/reports/fixtures${query}`, undefined, token),
          apiRequest<ResultReport[]>(`/reports/results${query}`, undefined, token),
          apiRequest<StandingReport[]>(`/reports/standings${query}`, undefined, token),
          apiRequest<StatisticsReport>(`/reports/statistics${query}`, undefined, token)
        ]);
        setFixtures(fixtureReport);
        setResults(resultReport);
        setStandings(standingsReport);
        setStatistics(statisticsReport);
      } catch {
        setError('Reports could not be loaded. Confirm administrator access and the API connection.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  async function download(path: string, filename: string): Promise<void> {
    const query = selectedTournamentId ? `?tournamentId=${encodeURIComponent(selectedTournamentId)}` : '';
    try { await downloadApiFile(`${path}${query}`, filename); } catch { setError('The report download could not be started.'); }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading reports…</div>;
  return (
    <div className="space-y-8 print:bg-white">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-semibold text-coral">Official reports</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Tournament reports.</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Preview official fixtures, result records, league tables, and tournament statistics. CSV exports open directly in Excel and other spreadsheet software.</p></div><button className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-pitch-900 print:hidden" onClick={() => window.print()} type="button"><Printer size={16} />Print reports</button></section>
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 print:hidden">{error}</p>}
      {statistics && <section className="grid gap-4 sm:grid-cols-3"><div className="rounded-2xl bg-pitch-900 p-5 text-white"><p className="text-xs font-bold uppercase tracking-[0.14em] text-white/45">Fixtures</p><p className="mt-3 text-3xl font-bold">{fixtures.length}</p><p className="mt-1 text-sm text-white/55">scheduled records</p></div><div className="rounded-2xl bg-coral p-5 text-pitch-950"><p className="text-xs font-bold uppercase tracking-[0.14em] text-pitch-900/60">Approved results</p><p className="mt-3 text-3xl font-bold">{statistics.approvedResults}</p><p className="mt-1 text-sm text-pitch-900/60">official scores</p></div><div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Published fixtures</p><p className="mt-3 text-3xl font-bold text-pitch-950">{fixtures.filter((fixture) => fixture.published).length}</p><p className="mt-1 text-sm text-slate-500">visible to the public</p></div></section>}
      <section className="grid gap-6 lg:grid-cols-3"><div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft"><div className="flex items-center justify-between gap-3"><div><FileBarChart className="text-coral" size={20} /><h3 className="mt-4 text-xl font-bold text-pitch-950">Fixtures</h3></div><button className="text-pitch-700 print:hidden" onClick={() => void download('/reports/fixtures/export', 'otwetiri-fixtures.csv')} title="Download fixtures CSV" type="button"><Download size={18} /></button></div><div className="mt-5 space-y-2">{fixtures.slice(0, 8).map((fixture) => <div className="rounded-lg bg-slate-50 p-3 text-xs" key={`${fixture.competition}-${fixture.matchNumber}`}><p className="font-bold text-pitch-950">{fixture.competition} · Match {fixture.matchNumber}</p><p className="mt-1 text-slate-500">{fixture.homeTeam} vs {fixture.awayTeam}</p><p className="mt-1 text-slate-400">{fixture.venue || 'Venue TBA'} · {fixture.status}</p></div>)}{fixtures.length > 8 && <p className="pt-2 text-xs text-slate-400">Showing first 8 of {fixtures.length}; download for the complete report.</p>}</div></div><div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft"><div className="flex items-center justify-between gap-3"><div><FileBarChart className="text-coral" size={20} /><h3 className="mt-4 text-xl font-bold text-pitch-950">Results</h3></div><button className="text-pitch-700 print:hidden" onClick={() => void download('/reports/results/export', 'otwetiri-results.csv')} title="Download results CSV" type="button"><Download size={18} /></button></div><div className="mt-5 space-y-2">{results.slice(0, 8).map((result) => <div className="rounded-lg bg-slate-50 p-3 text-xs" key={`${result.competition}-${result.matchNumber}`}><p className="font-bold text-pitch-950">{result.competition} · Match {result.matchNumber}</p><p className="mt-1 text-slate-500">{result.homeTeam} {result.homeGoals ?? '–'} — {result.awayGoals ?? '–'} {result.awayTeam}</p><p className="mt-1 text-slate-400">{result.resultStatus}</p></div>)}{results.length === 0 && <p className="text-sm text-slate-400">No result records yet.</p>}</div></div><div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft"><div className="flex items-center justify-between gap-3"><div><FileBarChart className="text-coral" size={20} /><h3 className="mt-4 text-xl font-bold text-pitch-950">League tables</h3></div><button className="text-pitch-700 print:hidden" onClick={() => void download('/reports/standings/export', 'otwetiri-standings.csv')} title="Download standings CSV" type="button"><Download size={18} /></button></div><div className="mt-5 space-y-4">{standings.map((report) => <div key={report.competition}><p className="text-xs font-bold uppercase tracking-[0.12em] text-coral">{report.competition}</p>{report.standings.slice(0, 4).map((row) => <div className="mt-2 flex items-center justify-between text-xs" key={row.teamName}><span className="font-semibold text-pitch-950">{row.rank}. {row.teamName}</span><span className="font-bold text-pitch-950">{row.points} pts</span></div>)}</div>)}</div></div></section>
      <section className="rounded-2xl border border-pitch-100 bg-pitch-50 p-4 shadow-soft sm:p-6 print:hidden"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Print-ready documents</p><h3 className="mt-2 text-xl font-bold text-pitch-950">Download official PDF reports</h3><p className="mt-1 text-sm text-slate-500">Create a formatted document for committee meetings, printing, or sharing.</p></div><div className="flex flex-wrap gap-2"><button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-pitch-900 px-3 py-2 text-sm font-semibold text-white" onClick={() => void download('/reports/fixtures/export.pdf', 'otwetiri-fixtures.pdf')} type="button"><FileText size={15} />Fixtures PDF</button><button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-pitch-900 px-3 py-2 text-sm font-semibold text-white" onClick={() => void download('/reports/results/export.pdf', 'otwetiri-results.pdf')} type="button"><FileText size={15} />Results PDF</button><button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-pitch-900 px-3 py-2 text-sm font-semibold text-white" onClick={() => void download('/reports/standings/export.pdf', 'otwetiri-standings.pdf')} type="button"><FileText size={15} />Tables PDF</button></div></div></section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6">
        <h3 className="text-xl font-bold text-pitch-950">Competition report summary</h3>
        <div className="mt-4 space-y-3 md:hidden print:hidden">
          {statistics?.competitions.map((competition) => (
            <div className="rounded-xl bg-slate-50 p-3.5" key={competition.code}>
              <p className="font-bold text-pitch-950">{competition.code}</p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-slate-600">
                <span>Teams: <strong>{competition.teamCount}</strong></span>
                <span>Fixtures: <strong>{competition.fixtureCount}</strong></span>
                <span>Published: <strong>{competition.publishedFixtureCount}</strong></span>
                <span className="text-emerald-700">Approved: <strong>{competition.approvedResultCount}</strong></span>
                <span className="text-amber-700">Pending: <strong>{competition.submittedResultCount}</strong></span>
                <span className="text-red-700">Rejected: <strong>{competition.rejectedResultCount}</strong></span>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[700px] text-left text-sm"><thead className="text-[10px] uppercase tracking-[0.14em] text-slate-400"><tr><th className="pb-3">Division</th><th className="pb-3">Teams</th><th className="pb-3">Fixtures</th><th className="pb-3">Published</th><th className="pb-3">Approved</th><th className="pb-3">Pending</th><th className="pb-3">Rejected</th></tr></thead><tbody>{statistics?.competitions.map((competition) => <tr className="border-t border-slate-100" key={competition.code}><td className="py-3 font-bold text-pitch-950">{competition.code}</td><td className="py-3 text-slate-500">{competition.teamCount}</td><td className="py-3 text-slate-500">{competition.fixtureCount}</td><td className="py-3 text-slate-500">{competition.publishedFixtureCount}</td><td className="py-3 text-emerald-700">{competition.approvedResultCount}</td><td className="py-3 text-amber-700">{competition.submittedResultCount}</td><td className="py-3 text-red-700">{competition.rejectedResultCount}</td></tr>)}</tbody></table>
        </div>
      </section>
    </div>
  );
}
