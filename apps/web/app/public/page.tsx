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
    <main className="min-h-screen bg-sand px-4 py-5 sm:px-8 sm:py-6 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <nav className="flex flex-wrap items-center justify-between gap-3">
          <Link className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-pitch-700" href="/"><ArrowLeft size={16} className="shrink-0" /> <span className="truncate">Otwetiri Tournament</span></Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link className="inline-flex min-h-[40px] items-center rounded-xl border border-pitch-900/10 bg-white px-3.5 py-2 text-xs font-semibold text-pitch-900 transition hover:bg-pitch-50 sm:px-4 sm:text-sm" href="/public/live">Live</Link>
            <Link className="inline-flex min-h-[40px] items-center rounded-xl border border-pitch-900/10 bg-white px-3.5 py-2 text-xs font-semibold text-pitch-900 transition hover:bg-pitch-50 sm:px-4 sm:text-sm" href="/public/reports">Reports</Link>
            <Link className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-xl bg-pitch-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-pitch-800 sm:px-4 sm:text-sm" href="/admin">Admin workspace</Link>
          </div>
        </nav>

        <section className="mt-7 rounded-[1.75rem] bg-pitch-900 p-5 text-white shadow-xl sm:mt-10 sm:rounded-[2rem] sm:p-8 lg:p-10">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end lg:gap-8">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Official competition hub</p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl lg:text-6xl">{tournament.name}</h1>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">{tournament.description || 'Follow published fixtures, official results, standings, and player achievements from Otwetiri.'}</p>
            </div>
            <div className="shrink-0 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/65 sm:p-5">
              <p>{tournament.location || 'Otwetiri'}</p>
              <p className="mt-2">{dateLabel(tournament.startDate)}{tournament.endDate ? ` – ${dateLabel(tournament.endDate)}` : ''}</p>
            </div>
          </div>
        </section>

        <div className="mt-6 flex flex-wrap gap-2">
          {tournament.competitions.map((item) => (
            <button
              className={`min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-bold transition ${item.id === competition.id ? 'bg-coral text-pitch-950' : 'border border-pitch-900/10 bg-white text-pitch-900 hover:bg-pitch-50'}`}
              key={item.id}
              onClick={() => setSelectedCompetitionId(item.id)}
              type="button"
            >
              {item.code} competition
            </button>
          ))}
        </div>

        <section className="mt-6 grid gap-6 sm:mt-8 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6">
            <div className="flex items-end justify-between gap-3 border-b border-slate-100 pb-4 sm:pb-5">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code} division</p>
                <h2 className="mt-1.5 text-xl font-bold text-pitch-950 sm:mt-2 sm:text-2xl">Official standings</h2>
              </div>
              <span className="shrink-0 text-xs text-slate-400">{competition.standings.length} teams</span>
            </div>

            {competition.standings.length === 0 ? (
              <p className="py-5 text-sm text-slate-400">Standings will appear after teams are configured.</p>
            ) : (
              <>
                <div className="mt-4 divide-y divide-slate-100 md:hidden">
                  {competition.standings.map((row) => (
                    <div className="flex items-center gap-3 py-3" key={row.teamId}>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pitch-50 text-xs font-bold text-pitch-950">{row.rank}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-pitch-950">{row.teamName}</p>
                        <p className="truncate text-xs text-slate-400">{row.suburbName}</p>
                        <p className="mt-1 text-[11px] font-medium text-slate-500">
                          P {row.played} · W {row.wins} · D {row.draws} · L {row.losses} · GD {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                        </p>
                        {row.requiresCommitteeDecision && <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-coral">Committee decision required</p>}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-lg font-extrabold leading-none text-pitch-950">{row.points}</p>
                        <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">pts</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="text-[10px] uppercase tracking-[0.14em] text-slate-400">
                      <tr>
                        <th className="sticky left-0 bg-white pb-3 pr-2">Pos</th>
                        <th className="sticky left-10 bg-white pb-3 pr-3">Team</th>
                        <th className="pb-3 text-center">P</th>
                        <th className="pb-3 text-center">W</th>
                        <th className="pb-3 text-center">D</th>
                        <th className="pb-3 text-center">L</th>
                        <th className="pb-3 text-center">GD</th>
                        <th className="pb-3 text-right">Pts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {competition.standings.map((row) => (
                        <tr className="border-t border-slate-100" key={row.teamId}>
                          <td className="sticky left-0 bg-white py-3 pr-2 font-bold text-pitch-950">{row.rank}</td>
                          <td className="sticky left-10 bg-white py-3 pr-3">
                            <p className="font-bold text-pitch-950">{row.teamName}</p>
                            <p className="text-xs text-slate-400">{row.suburbName}</p>
                            {row.requiresCommitteeDecision && <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-coral">Committee decision required</p>}
                          </td>
                          <td className="py-3 text-center text-slate-500">{row.played}</td>
                          <td className="py-3 text-center text-slate-500">{row.wins}</td>
                          <td className="py-3 text-center text-slate-500">{row.draws}</td>
                          <td className="py-3 text-center text-slate-500">{row.losses}</td>
                          <td className="py-3 text-center text-slate-500">{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                          <td className="py-3 text-right font-bold text-pitch-950">{row.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="min-w-0 rounded-2xl bg-coral p-5 text-pitch-950 sm:p-6">
            <Medal size={22} />
            <p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-pitch-900/60 sm:mt-5">Tournament achievements</p>
            <h2 className="mt-2 text-xl font-bold sm:text-2xl">Committee awards</h2>
            <div className="mt-5 space-y-3">
              {competition.awards.map((award) => (
                <div className="rounded-xl bg-white/55 p-3" key={award.id}>
                  <p className="text-xs font-bold uppercase tracking-[0.1em] text-pitch-900/60">{awardLabels[award.awardType]}</p>
                  <Link className="mt-1 block font-bold text-pitch-950 hover:underline" href={`/public/players/${award.player.id}`}>{award.player.fullName}</Link>
                </div>
              ))}
              {competition.awards.length === 0 && <p className="rounded-xl bg-white/35 p-3 text-sm text-pitch-900/65">Awards will be announced after the committee decides them.</p>}
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4 sm:pb-5">
              <CalendarDays className="shrink-0 text-coral" size={20} />
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Published schedule</p>
                <h2 className="mt-1 text-xl font-bold text-pitch-950 sm:text-2xl">Fixtures & results</h2>
              </div>
            </div>
            <div className="mt-5 space-y-3">
              {competition.fixtures.map((fixture) => (
                <div className="rounded-xl border border-slate-200 p-3.5 sm:p-4" key={fixture.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-[0.1em] text-slate-400">Match {fixture.matchNumber} · {dateLabel(fixture.matchDate)}</span>
                    <span className="text-xs text-slate-400">{fixture.kickOffTime || 'Time TBA'}</span>
                  </div>
                  <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm sm:gap-3">
                    <span className="break-words font-bold text-pitch-950">{fixture.homeTeam.name}</span>
                    {fixture.result ? (
                      <span className="whitespace-nowrap rounded-lg bg-pitch-50 px-2.5 py-1 text-base font-bold text-pitch-950 sm:px-3 sm:py-1.5 sm:text-lg">{fixture.result.homeGoals} – {fixture.result.awayGoals}</span>
                    ) : (
                      <span className="whitespace-nowrap px-2 text-xs font-semibold text-slate-400">vs</span>
                    )}
                    <span className="break-words text-right font-bold text-pitch-950">{fixture.awayTeam.name}</span>
                  </div>
                  <p className="mt-3 text-xs text-slate-400">{fixture.venue || 'Venue TBA'}{fixture.result?.remarks ? ` · ${fixture.result.remarks}` : ''}</p>
                </div>
              ))}
              {competition.fixtures.length === 0 && <p className="py-5 text-sm text-slate-400">Published fixtures will appear here.</p>}
            </div>
          </div>

          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 sm:pb-5">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Player leaders</p>
                <h2 className="mt-1.5 text-xl font-bold text-pitch-950 sm:mt-2 sm:text-2xl">Confirmed statistics</h2>
              </div>
              <Trophy className="shrink-0 text-coral" size={20} />
            </div>
            <div className="mt-5 space-y-3">
              {leaders.map((stat) => (
                <Link className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 transition hover:bg-pitch-50" href={`/public/players/${stat.playerId}`} key={stat.playerId}>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-pitch-950">{stat.player.fullName}</p>
                    <p className="mt-1 text-xs text-slate-400">{stat.appearances} apps · {stat.motmCount} MOTM</p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-base font-bold text-coral sm:text-lg">{stat.goals} G</span>
                </Link>
              ))}
              {leaders.length === 0 && <p className="py-5 text-sm text-slate-400">Confirmed player statistics will appear after approved results.</p>}
            </div>
            <Link className="mt-5 inline-flex items-center gap-1 text-sm font-bold text-pitch-700" href="/">Back to homepage <ChevronRight size={16} /></Link>
          </div>
        </section>

        {upcoming.length > 0 && <p className="mt-6 text-xs text-slate-400">Next published fixtures are listed above, including {upcoming.length} upcoming match{upcoming.length === 1 ? '' : 'es'}.</p>}
      </div>
    </main>
  );
}
