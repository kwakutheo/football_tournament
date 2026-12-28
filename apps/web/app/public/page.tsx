'use client';

import Link from 'next/link';
import { ArrowLeft, CalendarDays, ChevronRight, Medal, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getPublicTournamentId } from '../../lib/api-client';

type CompetitionCode = 'JUNIOR' | 'SENIOR';
interface Team { id: string; name: string; suburbName: string; }
interface Fixture {
  id: string;
  matchNumber: number;
  matchDate: string | null;
  kickOffTime: string | null;
  venue: string | null;
  status: string;
  homeTeam: Team;
  awayTeam: Team;
  result: { homeGoals: number | null; awayGoals: number | null; referee: string | null; remarks: string | null } | null;
}
interface Standing {
  rank: number;
  teamId: string;
  teamName: string;
  suburbName: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  requiresCommitteeDecision: boolean;
}
interface PlayerStat {
  playerId: string;
  player: { id: string; fullName: string };
  appearances: number;
  minutesPlayed: number;
  goals: number;
  assists: number;
  saves: number;
  cleanSheets: number;
  motmCount: number;
}
interface Award { id: string; awardType: 'BEST_PLAYER' | 'GOAL_KING' | 'BEST_GOALKEEPER'; player: { id: string; fullName: string }; }
interface Competition { id: string; name: string; code: CompetitionCode; teams: Team[]; fixtures: Fixture[]; standings: Standing[]; playerStatistics: PlayerStat[]; awards: Award[]; }
interface Tournament { id: string; name: string; description: string | null; location: string | null; startDate: string | null; endDate: string | null; status: string; competitions: Competition[]; }

const awardLabels: Record<Award['awardType'], string> = { BEST_PLAYER: 'Best player', GOAL_KING: 'Goal king', BEST_GOALKEEPER: 'Best goalkeeper' };

function dateLabel(value: string | null): string {
  if (!value) return 'Date to be announced';
  return new Date(value).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export default function PublicCompetitionPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load(): Promise<void> {
      try {
        const tournaments = await apiRequest<Array<{ id: string; status: string }>>('/public/tournaments');
        const publicTournamentId = getPublicTournamentId(tournaments);
        if (!publicTournamentId) { setLoading(false); return; }
        const detail = await apiRequest<Tournament>(`/public/tournaments/${publicTournamentId}`);
        setTournament(detail);
        setSelectedCompetitionId(detail.competitions[0]?.id ?? '');
      } catch {
        setError('The public tournament information is not available right now.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  if (loading) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">Loading official tournament information…</main>;
  if (error) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-red-700">{error}</main>;
  if (!tournament) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">No tournament has been published yet.</main>;

  const competition = tournament.competitions.find((item) => item.id === selectedCompetitionId) ?? tournament.competitions[0];
  if (!competition) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">No competition information is available yet.</main>;
  const upcoming = competition.fixtures.filter((fixture) => !fixture.result).slice(0, 3);
  const leaders = [...competition.playerStatistics].sort((left, right) => right.goals - left.goals || right.motmCount - left.motmCount).slice(0, 5);

  return (
    <main className="min-h-screen bg-sand px-5 py-6 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <nav className="flex items-center justify-between gap-3"><Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/"><ArrowLeft size={16} /> Otwetiri Tournament</Link><div className="flex items-center gap-2"><Link className="rounded-xl border border-pitch-900/10 bg-white px-4 py-2.5 text-sm font-semibold text-pitch-900" href="/public/live">Live</Link><Link className="rounded-xl border border-pitch-900/10 bg-white px-4 py-2.5 text-sm font-semibold text-pitch-900" href="/public/reports">Reports</Link><Link className="rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white" href="/admin">Admin workspace</Link></div></nav>
        <section className="mt-10 rounded-[2rem] bg-pitch-900 p-7 text-white shadow-xl sm:p-10"><div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Official competition hub</p><h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-6xl">{tournament.name}</h1><p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">{tournament.description || 'Follow published fixtures, official results, standings, and player achievements from Otwetiri.'}</p></div><div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-white/65"><p>{tournament.location || 'Otwetiri'}</p><p className="mt-2">{dateLabel(tournament.startDate)}{tournament.endDate ? ` – ${dateLabel(tournament.endDate)}` : ''}</p></div></div></section>
        <div className="mt-6 flex flex-wrap gap-2">{tournament.competitions.map((item) => <button className={`rounded-xl px-4 py-2.5 text-sm font-bold ${item.id === competition.id ? 'bg-coral text-pitch-950' : 'border border-pitch-900/10 bg-white text-pitch-900'}`} key={item.id} onClick={() => setSelectedCompetitionId(item.id)} type="button">{item.code} competition</button>)}</div>
        <section className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft"><div className="flex items-end justify-between gap-3 border-b border-slate-100 pb-5"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code} division</p><h2 className="mt-2 text-2xl font-bold text-pitch-950">Official standings</h2></div><span className="text-xs text-slate-400">{competition.standings.length} teams</span></div><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="text-[10px] uppercase tracking-[0.14em] text-slate-400"><tr><th className="pb-3">Pos</th><th className="pb-3">Team</th><th className="pb-3">P</th><th className="pb-3">W</th><th className="pb-3">D</th><th className="pb-3">L</th><th className="pb-3">GD</th><th className="pb-3">Pts</th></tr></thead><tbody>{competition.standings.map((row) => <tr className="border-t border-slate-100" key={row.teamId}><td className="py-3 font-bold text-pitch-950">{row.rank}</td><td className="py-3"><p className="font-bold text-pitch-950">{row.teamName}</p><p className="text-xs text-slate-400">{row.suburbName}</p>{row.requiresCommitteeDecision && <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-coral">Committee decision required</p>}</td><td className="py-3 text-slate-500">{row.played}</td><td className="py-3 text-slate-500">{row.wins}</td><td className="py-3 text-slate-500">{row.draws}</td><td className="py-3 text-slate-500">{row.losses}</td><td className="py-3 text-slate-500">{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td><td className="py-3 font-bold text-pitch-950">{row.points}</td></tr>)}</tbody></table>{competition.standings.length === 0 && <p className="py-5 text-sm text-slate-400">Standings will appear after teams are configured.</p>}</div></div>
          <div className="rounded-2xl bg-coral p-6 text-pitch-950"><Medal size={22} /><p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-pitch-900/60">Tournament achievements</p><h2 className="mt-2 text-2xl font-bold">Committee awards</h2><div className="mt-5 space-y-3">{competition.awards.map((award) => <div className="rounded-xl bg-white/55 p-3" key={award.id}><p className="text-xs font-bold uppercase tracking-[0.1em] text-pitch-900/60">{awardLabels[award.awardType]}</p><Link className="mt-1 block font-bold text-pitch-950 hover:underline" href={`/public/players/${award.player.id}`}>{award.player.fullName}</Link></div>)}{competition.awards.length === 0 && <p className="rounded-xl bg-white/35 p-3 text-sm text-pitch-900/65">Awards will be announced after the committee decides them.</p>}</div></div>
        </section>
        <section className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft"><div className="flex items-center gap-3 border-b border-slate-100 pb-5"><CalendarDays className="text-coral" size={20} /><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Published schedule</p><h2 className="mt-1 text-2xl font-bold text-pitch-950">Fixtures & results</h2></div></div><div className="mt-5 space-y-3">{competition.fixtures.map((fixture) => <div className="rounded-xl border border-slate-200 p-4" key={fixture.id}><div className="flex items-center justify-between gap-3"><span className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Match {fixture.matchNumber} · {dateLabel(fixture.matchDate)}</span><span className="text-xs text-slate-400">{fixture.kickOffTime || 'Time TBA'}</span></div><div className="mt-4 flex items-center justify-between gap-3 text-sm"><span className="font-bold text-pitch-950">{fixture.homeTeam.name}</span>{fixture.result ? <span className="rounded-lg bg-pitch-50 px-3 py-1.5 text-lg font-bold text-pitch-950">{fixture.result.homeGoals} – {fixture.result.awayGoals}</span> : <span className="text-xs font-semibold text-slate-400">vs</span>}<span className="text-right font-bold text-pitch-950">{fixture.awayTeam.name}</span></div><p className="mt-3 text-xs text-slate-400">{fixture.venue || 'Venue TBA'}{fixture.result?.remarks ? ` · ${fixture.result.remarks}` : ''}</p></div>)}{competition.fixtures.length === 0 && <p className="py-5 text-sm text-slate-400">Published fixtures will appear here.</p>}</div></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft"><div className="flex items-center justify-between border-b border-slate-100 pb-5"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Player leaders</p><h2 className="mt-2 text-2xl font-bold text-pitch-950">Confirmed statistics</h2></div><Trophy className="text-coral" size={20} /></div><div className="mt-5 space-y-3">{leaders.map((stat) => <Link className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 hover:bg-pitch-50" href={`/public/players/${stat.playerId}`} key={stat.playerId}><div><p className="font-bold text-pitch-950">{stat.player.fullName}</p><p className="mt-1 text-xs text-slate-400">{stat.appearances} apps · {stat.motmCount} MOTM</p></div><span className="text-lg font-bold text-coral">{stat.goals} G</span></Link>)}{leaders.length === 0 && <p className="py-5 text-sm text-slate-400">Confirmed player statistics will appear after approved results.</p>}</div><Link className="mt-5 inline-flex items-center gap-1 text-sm font-bold text-pitch-700" href="/">Back to homepage <ChevronRight size={16} /></Link></div>
        </section>
        {upcoming.length > 0 && <p className="mt-6 text-xs text-slate-400">Next published fixtures are listed above, including {upcoming.length} upcoming match{upcoming.length === 1 ? '' : 'es'}.</p>}
      </div>
    </main>
  );
}
