'use client';

import Link from 'next/link';
import { CheckCircle2, Home, RefreshCw, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PublicHeader } from '../../../components/public-header';
import { apiRequest, getPublicTournamentId } from '../../../lib/api-client';
import { formatMatchEventTime } from '../../../lib/match-time';

type CardType = 'YELLOW_CARD' | 'RED_CARD';

interface DisciplineEvent {
  id: string;
  type: CardType;
  period: 'FIRST_HALF' | 'SECOND_HALF' | null;
  minute: number | null;
  addedTime: number | null;
  notes: string | null;
  fixture: { matchNumber: number; matchDate: string | null; homeTeam: string; awayTeam: string; resultStatus: string | null };
}

interface DisciplinePlayer { id: string; fullName: string; yellowCards: number; redCards: number; events: DisciplineEvent[]; }
interface DisciplineTeam { id: string; name: string; suburbName: string; yellowCards: number; redCards: number; players: DisciplinePlayer[]; }
interface DisciplineDivision { id: string; code: string; name: string; teams: DisciplineTeam[]; }
interface DisciplineResponse { tournament: { id: string; name: string; seasonLabel: string | null }; divisions: DisciplineDivision[]; }

function cardLabel(type: CardType): string { return type === 'RED_CARD' ? 'Red card' : 'Yellow card'; }
function cardClass(type: CardType): string { return type === 'RED_CARD' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'; }
function matchDateLabel(value: string | null): string {
  if (!value) return 'Date TBA';
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}

export default function PublicDisciplinePage() {
  const [report, setReport] = useState<DisciplineResponse | null>(null);
  const [divisionFilter, setDivisionFilter] = useState('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  async function load(): Promise<void> {
    setRefreshing(true);
    try {
      const tournaments = await apiRequest<Array<{ id: string; status?: string }>>('/public/tournaments');
      const tournamentId = getPublicTournamentId(tournaments);
      if (!tournamentId) {
        setReport(null);
        setError('No tournament is available yet.');
        return;
      }
      setReport(await apiRequest<DisciplineResponse>(`/public/tournaments/${encodeURIComponent(tournamentId)}/discipline`));
      setError('');
    } catch {
      setError('Discipline records are not available right now.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const visibleDivisions = useMemo(() => {
    if (!report) return [];
    return report.divisions
      .filter((division) => divisionFilter === 'ALL' || division.code === divisionFilter)
      .map((division) => ({ ...division, teams: division.teams.filter((team) => teamFilter === 'ALL' || team.id === teamFilter) }))
      .filter((division) => division.teams.length > 0);
  }, [divisionFilter, report, teamFilter]);
  const teamOptions = report?.divisions.flatMap((division) => division.teams.map((team) => ({ ...team, divisionCode: division.code }))) ?? [];
  const visibleTeams = visibleDivisions.flatMap((division) => division.teams);
  const yellowCards = visibleTeams.reduce((total, team) => total + team.yellowCards, 0);
  const redCards = visibleTeams.reduce((total, team) => total + team.redCards, 0);
  const cardedPlayers = visibleTeams.reduce((total, team) => total + team.players.length, 0);

  if (loading) return <main className="min-h-screen bg-sand"><PublicHeader current="discipline" /><div className="mx-auto max-w-5xl p-6 text-sm text-slate-500">Loading discipline records…</div></main>;

  return (
    <main className="min-h-screen bg-sand pb-12 sm:pb-16">
      <PublicHeader current="discipline" />
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <section className="mt-5 rounded-[1.75rem] bg-pitch-900 p-5 text-white sm:mt-8 sm:rounded-[2rem] sm:p-10">
          <div className="flex items-center gap-3"><ShieldAlert className="text-coral" size={24} /><p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Official discipline</p></div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">Cards and discipline.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">See the official yellow and red cards recorded in published tournament matches. Friendly matches are not included.</p>
        </section>
        {error && <section className="mt-6 rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">{error}</section>}
        {report && <>
          <section className="mt-6 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl bg-amber-50 p-5 shadow-soft"><p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-700">Yellow cards</p><p className="mt-3 text-3xl font-bold text-pitch-950">{yellowCards}</p></div><div className="rounded-2xl bg-red-50 p-5 shadow-soft"><p className="text-xs font-bold uppercase tracking-[0.14em] text-red-700">Red cards</p><p className="mt-3 text-3xl font-bold text-pitch-950">{redCards}</p></div><div className="rounded-2xl bg-white p-5 shadow-soft"><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Carded players</p><p className="mt-3 text-3xl font-bold text-pitch-950">{cardedPlayers}</p></div></section>
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-5"><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Division<select className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-pitch-950" value={divisionFilter} onChange={(event) => { setDivisionFilter(event.target.value); setTeamFilter('ALL'); }}><option value="ALL">All divisions</option>{report.divisions.map((division) => <option key={division.id} value={division.code}>{division.name}</option>)}</select></label><label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Team<select className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-pitch-950" value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}><option value="ALL">Every team</option>{teamOptions.filter((team) => divisionFilter === 'ALL' || team.divisionCode === divisionFilter).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label></div><p className="mt-3 text-xs text-slate-400">Only approved results from published fixtures are shown.</p></section>
          {visibleDivisions.length === 0 ? <section className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No teams match the selected filters.</section> : <section className="mt-6 space-y-5">{visibleDivisions.map((division) => <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft" key={division.id}><div className="border-b border-slate-100 px-5 py-4 sm:px-6"><p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">{division.code}</p><h2 className="mt-1 text-xl font-bold text-pitch-950">{division.name}</h2></div><div className="divide-y divide-slate-100">{division.teams.map((team) => <section className="p-5 sm:p-6" key={team.id}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold text-pitch-950">{team.name}</h3><p className="mt-1 text-sm text-slate-400">{team.suburbName}</p></div><div className="flex gap-2 text-xs font-bold"><span className="rounded-full bg-amber-100 px-3 py-1.5 text-amber-800">Yellow: {team.yellowCards}</span><span className="rounded-full bg-red-100 px-3 py-1.5 text-red-700">Red: {team.redCards}</span></div></div>{team.players.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-400">No cards recorded for this team.</p> : <div className="mt-4 space-y-3">{team.players.map((player) => <div className="rounded-xl bg-slate-50 p-4" key={player.id || player.events[0]?.id || player.fullName}><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold text-pitch-950">{player.fullName}</p><p className="mt-1 text-xs text-slate-400">{player.events.length} card{player.events.length === 1 ? '' : 's'} recorded</p></div><div className="flex gap-2 text-xs font-bold"><span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">Y {player.yellowCards}</span><span className="rounded-full bg-red-100 px-2.5 py-1 text-red-700">R {player.redCards}</span></div></div><div className="mt-3 space-y-2">{player.events.map((event) => <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500" key={event.id}><span className={`rounded-full px-2.5 py-1 font-bold ${cardClass(event.type)}`}>{cardLabel(event.type)}</span><span>Match {event.fixture.matchNumber} · {event.fixture.homeTeam} vs {event.fixture.awayTeam} · {event.period && event.minute !== null ? formatMatchEventTime(event.period, event.minute, event.addedTime) : 'Time not recorded'}</span><span>· {matchDateLabel(event.fixture.matchDate)}</span><span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 font-semibold text-emerald-700"><CheckCircle2 size={12} />Official</span>{event.notes && <span>· {event.notes}</span>}</div>)}</div></div>)}</div>}</section>)}</div></article>)}</section>}
        </>}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Link className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-pitch-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800" href="/">
            <Home size={16} />
            Go home
          </Link>
          <button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-pitch-900 disabled:opacity-50" disabled={refreshing} onClick={() => void load()} type="button"><RefreshCw className={refreshing ? 'animate-spin' : ''} size={16} />Refresh</button>
        </div>
      </div>
    </main>
  );
}
