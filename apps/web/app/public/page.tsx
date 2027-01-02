'use client';

import Link from 'next/link';
import { Activity, ArrowRight, CalendarDays, CheckCircle2, Medal, Radio, Trophy, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getPublicTournamentId } from '../../lib/api-client';
import { PublicHeader } from '../../components/public-header';

type CompetitionCode = 'JUNIOR' | 'SENIOR';

interface Team { id: string; name: string; suburbName: string; }
interface Fixture {
  id: string;
  matchNumber: number;
  matchDate: string | null;
  kickOffTime: string | null;
  venue: string | null;
  status: string;
  phase: string;
  firstHalfStartedAt: string | null;
  halfTimeAt: string | null;
  secondHalfStartedAt: string | null;
  fullTimeAt: string | null;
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
interface Competition { id: string; name: string; code: CompetitionCode; teams: Team[]; fixtures: Fixture[]; standings: Standing[]; liveStandings: Standing[] | null; playerStatistics: PlayerStat[]; awards: Award[]; }
interface Tournament { id: string; name: string; seasonLabel: string | null; description: string | null; location: string | null; startDate: string | null; endDate: string | null; status: string; competitions: Competition[]; }
interface FriendlyMatch { id: string; matchDate: string | null; kickOffTime: string | null; venue: string | null; status: string; phase: string; firstHalfStartedAt: string | null; halfTimeAt: string | null; secondHalfStartedAt: string | null; fullTimeAt: string | null; homeTeam: { id: string; name: string }; awayTeam: { id: string; name: string }; result: { homeGoals: number; awayGoals: number } | null; }

const awardLabels: Record<Award['awardType'], string> = { BEST_PLAYER: 'Best player', GOAL_KING: 'Top scorer', BEST_GOALKEEPER: 'Best goalkeeper' };
const MATCH_HALF_MINUTES = 25;

function dateLabel(value: string | null): string {
  if (!value) return 'Date to be announced';
  return new Date(value).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function shortDateLabel(value: string | null): string {
  if (!value) return 'Date TBA';
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function isLive(fixture: Fixture): boolean {
  return ['LIVE', 'IN_PROGRESS'].includes(fixture.status);
}

function matchClockLabel(match: { phase: string; firstHalfStartedAt: string | null; secondHalfStartedAt: string | null }, now: number): string {
  if (match.phase === 'HALF_TIME') return 'HALF-TIME';
  const startedAt = match.phase === 'SECOND_HALF' ? match.secondHalfStartedAt : match.firstHalfStartedAt;
  if (!startedAt || now === 0) return 'LIVE';
  const elapsedMinutes = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60000));
  const playedMinutes = match.phase === 'SECOND_HALF'
    ? MATCH_HALF_MINUTES + Math.min(elapsedMinutes + 1, MATCH_HALF_MINUTES)
    : Math.min(elapsedMinutes + 1, MATCH_HALF_MINUTES);
  return `${playedMinutes}'`;
}

function fixtureTimeLabel(fixture: Fixture): string {
  if (fixture.phase === 'HALF_TIME') return 'Half-time';
  if (isLive(fixture)) return 'Live now';
  if (fixture.result) return 'Full time';
  return 'Scheduled';
}

function matchOrdinalLabel(matchNumber: number): string {
  const mod100 = matchNumber % 100;
  const suffix = mod100 >= 11 && mod100 <= 13
    ? 'th'
    : matchNumber % 10 === 1
      ? 'st'
      : matchNumber % 10 === 2
        ? 'nd'
        : matchNumber % 10 === 3
          ? 'rd'
          : 'th';
  return `${matchNumber}${suffix} Match`;
}

function fixtureSortValue(fixture: Fixture): number {
  return fixture.matchDate ? new Date(fixture.matchDate).getTime() : Number.MAX_SAFE_INTEGER;
}

export default function PublicCompetitionPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState('');
  const [standingsView, setStandingsView] = useState<'OFFICIAL' | 'LIVE'>('LIVE');
  const [friendlyMatches, setFriendlyMatches] = useState<FriendlyMatch[]>([]);
  const [clockNow, setClockNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setClockNow(Date.now());
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    async function load(): Promise<void> {
      try {
        const [tournaments, friendly] = await Promise.all([
          apiRequest<Array<{ id: string; status: string }>>('/public/tournaments'),
          apiRequest<FriendlyMatch[]>('/public/friendly-matches')
        ]);
        setFriendlyMatches(friendly);
        const publicTournamentId = getPublicTournamentId(tournaments);
        if (!publicTournamentId) { setLoading(false); return; }
        const detail = await apiRequest<Tournament>(`/public/tournaments/${publicTournamentId}`);
        setTournament(detail);
        setSelectedCompetitionId(detail.competitions[0]?.id ?? '');
      } catch {
        setError('We could not load the tournament information. Please try again shortly.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  useEffect(() => {
    const tournamentId = tournament?.id;
    if (!tournamentId) return;
    let active = true;
    async function refreshLiveData(): Promise<void> {
      try {
        const [detail, friendly] = await Promise.all([
          apiRequest<Tournament>(`/public/tournaments/${tournamentId}`),
          apiRequest<FriendlyMatch[]>('/public/friendly-matches')
        ]);
        if (active) { setTournament(detail); setFriendlyMatches(friendly); }
      } catch {}
    }
    void refreshLiveData();
    const timer = window.setInterval(() => { void refreshLiveData(); }, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [tournament?.id]);

  if (loading) {
    return (
      <main aria-busy="true" aria-label="Loading tournament information" className="min-h-screen bg-sand pb-12 text-pitch-950 sm:pb-16">
        <PublicHeader />
        <span className="sr-only">Loading tournament information…</span>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <section className="mt-3 overflow-hidden rounded-[1.75rem] bg-pitch-900 text-white shadow-xl shadow-pitch-900/15 sm:mt-8 sm:rounded-[2rem]">
            <div className="grid gap-4 p-4 sm:gap-8 sm:p-8 lg:grid-cols-[1.15fr_.85fr] lg:items-center lg:p-10">
              <div className="min-w-0 animate-pulse">
                <div className="h-7 w-56 rounded-full bg-white/15" />
                <div className="mt-5 hidden h-9 w-4/5 rounded-xl bg-white/15 sm:block lg:h-10" />
              </div>
              <div className="animate-pulse rounded-2xl border border-white/10 bg-white/10 p-3 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="h-3.5 w-24 rounded bg-white/20" />
                  <div className="h-3.5 w-16 rounded bg-white/15" />
                </div>
                <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="mx-auto h-4 w-20 rounded bg-white/15 sm:w-28" />
                  <div className="h-10 w-16 rounded-lg bg-white/20" />
                  <div className="mx-auto h-4 w-20 rounded bg-white/15 sm:w-28" />
                </div>
                <div className="mt-5 h-3.5 w-24 rounded bg-white/15" />
              </div>
            </div>
          </section>

          <section className="mt-5 grid grid-cols-2 gap-3 sm:mt-6 sm:grid-cols-4 sm:gap-4" aria-label="Quick links">
            <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft sm:px-5 sm:py-3.5" href="#tables"><Trophy className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">League table</p></a>
            <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft sm:px-5 sm:py-3.5" href="#matches"><CalendarDays className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">Matches</p></a>
            <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft sm:px-5 sm:py-3.5" href="#live"><Radio className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">Live scores</p></a>
            <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft sm:px-5 sm:py-3.5" href="#players"><Medal className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">Top players</p></a>
          </section>

          <section className="mt-8 sm:mt-10">
            <div className="flex w-full animate-pulse gap-2 rounded-xl border border-pitch-900/10 bg-white p-1.5 shadow-sm sm:w-fit">
              <div className="h-[42px] flex-1 rounded-lg bg-pitch-900/15 sm:w-36 sm:flex-none" />
              <div className="h-[42px] flex-1 rounded-lg bg-slate-100 sm:w-36 sm:flex-none" />
              <div className="h-[42px] flex-1 rounded-lg bg-slate-100 sm:w-36 sm:flex-none" />
            </div>
          </section>

          <section className="mt-5" id="tables">
            <div className="min-w-0 animate-pulse rounded-2xl border border-pitch-900/10 bg-white p-4 shadow-soft sm:p-6">
              <div className="flex items-end justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="space-y-2">
                  <div className="h-3 w-28 rounded bg-slate-200" />
                  <div className="h-6 w-36 rounded-lg bg-slate-200 sm:h-7" />
                </div>
                <div className="h-4 w-24 rounded bg-slate-100" />
              </div>
              <div className="mt-4 space-y-2.5">
                {[0, 1, 2, 3].map((row) => (
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-3" key={row}>
                    <div className="h-7 w-7 shrink-0 rounded-lg bg-pitch-100" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="h-3.5 w-32 rounded bg-slate-200 sm:w-48" />
                      <div className="h-2.5 w-20 rounded bg-slate-200/70" />
                    </div>
                    <div className="h-5 w-7 shrink-0 rounded bg-pitch-100" />
                    <div className="hidden h-3.5 w-44 rounded bg-slate-200/70 sm:block" />
                    <div className="h-3.5 w-16 rounded bg-slate-200/70 sm:hidden" />
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_.9fr]" id="matches">
            <div className="min-w-0 animate-pulse rounded-2xl border border-pitch-900/10 bg-white p-4 shadow-soft sm:p-6">
              <div className="flex items-end justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="space-y-2">
                  <div className="h-3 w-28 rounded bg-slate-200" />
                  <div className="h-6 w-28 rounded-lg bg-slate-200 sm:h-7" />
                </div>
                <div className="h-4 w-16 rounded bg-slate-100" />
              </div>
              <div className="mt-4 space-y-3">
                {[0, 1, 2].map((card) => (
                  <div className="rounded-xl border border-slate-100 p-4" key={card}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="h-3 w-20 rounded bg-slate-200" />
                      <div className="h-3 w-24 rounded bg-slate-100" />
                    </div>
                    <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                      <div className="h-4 w-24 rounded bg-slate-200 sm:w-36" />
                      <div className="h-8 w-14 rounded-lg bg-slate-100" />
                      <div className="ml-auto h-4 w-24 rounded bg-slate-200 sm:w-36" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="min-w-0 space-y-5">
              <div className="animate-pulse rounded-2xl bg-coral p-4 sm:p-5">
                <div className="h-5 w-5 rounded bg-pitch-950/20" />
                <div className="mt-4 h-3 w-28 rounded bg-pitch-950/15" />
                <div className="mt-2 h-6 w-44 rounded-lg bg-pitch-950/20" />
                <div className="mt-4 space-y-3">
                  {[0, 1, 2].map((stat) => (
                    <div className="rounded-xl bg-white/55 p-3.5 sm:p-4" key={stat}>
                      <div className="h-7 w-10 rounded bg-pitch-950/15" />
                      <div className="mt-2 h-3.5 w-32 rounded bg-pitch-950/10" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="animate-pulse rounded-2xl bg-pitch-900 p-4 shadow-soft sm:p-5" id="live">
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="space-y-2">
                    <div className="h-3 w-20 rounded bg-white/15" />
                    <div className="h-6 w-44 rounded-lg bg-white/20" />
                  </div>
                  <div className="h-5 w-5 rounded bg-white/15" />
                </div>
                <div className="mt-4 rounded-xl bg-white/10 p-4">
                  <div className="h-3 w-24 rounded bg-white/20" />
                  <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <div className="h-4 w-24 rounded bg-white/15" />
                    <div className="h-9 w-16 rounded-lg bg-white/20" />
                    <div className="ml-auto h-4 w-24 rounded bg-white/15" />
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="mt-5 grid gap-5 lg:grid-cols-2" id="players">
            <div className="min-w-0 animate-pulse rounded-2xl bg-pitch-900 p-5 sm:p-6">
              <div className="space-y-2">
                <div className="h-3 w-20 rounded bg-white/15" />
                <div className="h-6 w-48 rounded-lg bg-white/20" />
              </div>
              <div className="mt-5 space-y-3">
                {[0, 1, 2].map((item) => (
                  <div className="flex items-center gap-3 rounded-xl bg-white/10 p-3.5" key={item}>
                    <div className="h-7 w-7 shrink-0 rounded-lg bg-white/20" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-32 rounded bg-white/20" />
                      <div className="h-2.5 w-20 rounded bg-white/15" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="min-w-0 animate-pulse rounded-2xl bg-coral p-5 sm:p-6">
              <div className="space-y-2">
                <div className="h-3 w-28 rounded bg-pitch-950/15" />
                <div className="h-6 w-36 rounded-lg bg-pitch-950/20" />
              </div>
              <div className="mt-5 space-y-3">
                {[0, 1, 2].map((item) => (
                  <div className="flex items-center gap-3 rounded-xl bg-white/55 p-3.5" key={item}>
                    <div className="h-7 w-7 shrink-0 rounded-lg bg-pitch-950/15" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-32 rounded bg-pitch-950/15" />
                      <div className="h-2.5 w-24 rounded bg-pitch-950/10" />
                    </div>
                    <div className="h-5 w-12 rounded bg-pitch-950/15" />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>
    );
  }
  if (error) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-red-700">{error}</main>;
  if (!tournament) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">Tournament information will appear here once it is published.</main>;

  const competition = tournament.competitions.find((item) => item.id === selectedCompetitionId) ?? tournament.competitions[0];
  if (!competition) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">Competition information will appear here soon.</main>;

  const sortedFixtures = [...competition.fixtures].sort((left, right) => fixtureSortValue(left) - fixtureSortValue(right));
  const upcoming = sortedFixtures.filter((fixture) => !fixture.result && !isLive(fixture));
  const liveMatches = sortedFixtures.filter(isLive);
  const completedMatches = sortedFixtures.filter((fixture) => fixture.result && !isLive(fixture));
  const nextMatch = upcoming[0] ?? null;
  const recentResults = [...completedMatches].reverse().slice(0, 3);
  const leaders = [...competition.playerStatistics]
    .filter((stat) => stat.goals > 0)
    .sort((left, right) => right.goals - left.goals || right.assists - left.assists || left.player.fullName.localeCompare(right.player.fullName))
    .slice(0, 5);
  const motmLeaders = [...competition.playerStatistics]
    .filter((stat) => stat.motmCount > 0)
    .sort((left, right) => right.motmCount - left.motmCount || left.player.fullName.localeCompare(right.player.fullName))
    .slice(0, 5);
  let previousMotmCount = -1;
  let previousMotmRank = 0;
  const rankedMotmLeaders = motmLeaders.map((stat, index) => {
    const rank = stat.motmCount === previousMotmCount ? previousMotmRank : index + 1;
    previousMotmCount = stat.motmCount;
    previousMotmRank = rank;
    return { ...stat, rank };
  });
  const seasonLabel = tournament.seasonLabel || 'Current season';
  const liveFriendlyMatches = friendlyMatches.filter((match) => match.status === 'IN_PROGRESS');
  const liveStandingsAvailable = liveMatches.length > 0 && competition.liveStandings !== null;
  const showingLiveStandings = standingsView === 'LIVE' && liveStandingsAvailable;
  const tableStandings = showingLiveStandings ? competition.liveStandings ?? competition.standings : competition.standings;

  return (
    <main className="min-h-screen bg-sand pb-12 text-pitch-950 sm:pb-16">
      <PublicHeader />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <section className="mt-3 overflow-hidden rounded-[1.75rem] bg-pitch-900 text-white shadow-xl shadow-pitch-900/15 sm:mt-8 sm:rounded-[2rem]">
          <div className="grid gap-4 p-4 sm:gap-8 sm:p-8 lg:grid-cols-[1.15fr_.85fr] lg:items-center lg:p-10">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full bg-coral/15 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-coral sm:text-xs"><span className="h-1.5 w-1.5 rounded-full bg-coral" /> Otwetiri Football Tournament</p>
              <h1 className="mt-3 hidden max-w-3xl text-xl font-extrabold leading-tight tracking-tight sm:mt-5 sm:block sm:text-3xl lg:text-4xl">{tournament.name}</h1>
              <div className="hidden">
              </div>
              <div className="hidden">
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <a className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-coral px-5 py-3 text-sm font-bold text-pitch-950 transition hover:bg-orange-300" href="#matches">See the matches <ArrowRight size={16} /></a>
                  <Link className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10" href="/public/live"><Radio size={16} /> {liveMatches.length > 0 ? 'Watch live scores' : 'Live match centre'}</Link>
                </div>
              </div>
            </div>

            <aside className="rounded-2xl border border-white/10 bg-white/8 p-3 sm:p-5" aria-label="Matchday summary">
              {liveMatches[0] ? (
                <>
                  <div className="flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{liveMatches[0].phase === 'HALF_TIME' ? 'Half-time' : 'Live now'}</p><span className="inline-flex items-center gap-1.5 text-xs font-bold text-white"><span className="h-2 w-2 animate-pulse rounded-full bg-coral" /> {matchClockLabel(liveMatches[0], clockNow)}</span></div>
                  <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center"><p className="break-words text-sm font-bold sm:text-base">{liveMatches[0].homeTeam.name}</p><p className="rounded-lg bg-white/10 px-3 py-2 text-2xl font-extrabold">{liveMatches[0].result?.homeGoals ?? 0} – {liveMatches[0].result?.awayGoals ?? 0}</p><p className="break-words text-sm font-bold sm:text-base">{liveMatches[0].awayTeam.name}</p></div>
                  <Link className="mt-5 inline-flex items-center gap-1 text-sm font-bold text-coral" href="/public/live">View details <ArrowRight size={15} /></Link>
                </>
              ) : nextMatch ? (
                <>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Next match</p>
                  <p className="mt-2 text-sm text-white/60">{matchOrdinalLabel(nextMatch.matchNumber)} · {dateLabel(nextMatch.matchDate)}</p>
                  <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center"><p className="break-words text-sm font-bold sm:text-base">{nextMatch.homeTeam.name}</p><span className="text-xs font-bold text-coral">VS</span><p className="break-words text-sm font-bold sm:text-base">{nextMatch.awayTeam.name}</p></div>
                </>
              ) : completedMatches.length > 0 && sortedFixtures.length > 0 ? (
                <><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Tournament update</p><p className="mt-2 text-base font-bold sm:mt-3 sm:text-lg">All {competition.code === 'JUNIOR' ? 'Junior' : 'Senior'} matches completed.</p><p className="mt-1.5 text-xs leading-5 text-white/60 sm:mt-2 sm:text-sm sm:leading-6">See the final league table and match results below.</p></>
              ) : (
                <><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Tournament update</p><p className="mt-2 text-base font-bold sm:mt-3 sm:text-lg">Match information will be published here.</p><p className="mt-1.5 text-xs leading-5 text-white/60 sm:mt-2 sm:text-sm sm:leading-6">Please check back for the next official fixture.</p></>
              )}
            </aside>
          </div>
        </section>

        <section className="mt-5 grid grid-cols-2 gap-3 sm:mt-6 sm:grid-cols-4 sm:gap-4" aria-label="Quick links">
          <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:border-coral sm:px-5 sm:py-3.5" href="#tables"><Trophy className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">League table</p></a>
          <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:border-coral sm:px-5 sm:py-3.5" href="#matches"><CalendarDays className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">Matches</p></a>
          <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:border-coral sm:px-5 sm:py-3.5" href="#live"><Radio className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">Live scores</p></a>
          <a className="group flex items-center gap-3 rounded-2xl border border-pitch-900/10 bg-white px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:border-coral sm:px-5 sm:py-3.5" href="#players"><Medal className="shrink-0 text-coral" size={20} /><p className="text-sm font-bold sm:text-base">Top players</p></a>
        </section>

        <section className="mt-8 flex flex-col gap-4 sm:mt-10 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex w-full rounded-xl border border-pitch-900/10 bg-white p-1.5 shadow-sm sm:w-fit" role="tablist" aria-label="Competition divisions">
            {tournament.competitions.map((item) => <button aria-selected={selectedCompetitionId === item.id} className={`min-h-[42px] flex-1 rounded-lg px-3 py-2 text-sm font-bold transition sm:flex-none sm:px-5 ${selectedCompetitionId === item.id ? 'bg-pitch-900 text-white' : 'text-pitch-700 hover:bg-pitch-50'}`} key={item.id} onClick={() => setSelectedCompetitionId(item.id)} role="tab" type="button">{item.code === 'JUNIOR' ? 'Junior Division' : 'Senior Division'}</button>)}
            <button aria-selected={selectedCompetitionId === 'friendly'} className={`min-h-[42px] flex-1 rounded-lg px-3 py-2 text-sm font-bold transition sm:flex-none sm:px-5 ${selectedCompetitionId === 'friendly' ? 'bg-pitch-900 text-white' : 'text-pitch-700 hover:bg-pitch-50'}`} onClick={() => setSelectedCompetitionId('friendly')} role="tab" type="button">Friendly Matches</button>
          </div>
        </section>

        {selectedCompetitionId === 'friendly' ? <section className="mt-5 rounded-2xl border border-pitch-900/10 bg-white p-4 shadow-soft sm:p-6" id="friendly-matches">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Additional fixtures</p><h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">Friendly matches</h2></div><Link className="text-xs font-bold text-pitch-700 hover:underline" href="/public/live">Open live centre</Link></div>
           {friendlyMatches.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No friendly matches have been published yet.</p> : <div className="mt-4 grid gap-3 sm:grid-cols-2">{friendlyMatches.map((match) => <div className="rounded-xl bg-slate-50 p-4" key={match.id}><div className="flex items-center justify-between gap-2"><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-coral">Friendly match</p><span className="text-xs font-semibold text-slate-400">{match.phase === 'HALF_TIME' || match.status === 'IN_PROGRESS' ? matchClockLabel(match, clockNow) : match.result ? 'Full time' : 'Scheduled'}</span></div><div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm"><span className="break-words font-semibold text-pitch-950">{match.homeTeam.name}</span><span className="rounded-md bg-white px-2 py-1 font-extrabold text-pitch-950">{match.result ? `${match.result.homeGoals} – ${match.result.awayGoals}` : 'vs'}</span><span className="break-words text-right font-semibold text-pitch-950">{match.awayTeam.name}</span></div><p className="mt-3 text-xs text-slate-400">{match.matchDate ? shortDateLabel(match.matchDate) : 'Date TBA'}</p></div>)}</div>}
          {liveFriendlyMatches.length > 0 && <p className="mt-4 rounded-xl bg-coral/10 p-3 text-sm font-semibold text-pitch-900">{liveFriendlyMatches.length} friendly {liveFriendlyMatches.length === 1 ? 'match is' : 'matches are'} live now. Follow the detailed score in the live centre.</p>}
        </section> : <>
        <section className="mt-5 grid gap-5" id="tables">
          <div className="min-w-0 rounded-2xl border border-pitch-900/10 bg-white p-4 shadow-soft sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 pb-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code === 'JUNIOR' ? 'Junior' : 'Senior'} competition</p><h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">League table</h2></div><div className="flex flex-wrap items-center justify-end gap-2">{liveStandingsAvailable && <div className="flex rounded-lg border border-pitch-900/10 p-0.5" role="tablist" aria-label="League table view"><button aria-selected={showingLiveStandings} className={`rounded-md px-2 py-1 text-[10px] font-bold ${showingLiveStandings ? 'bg-coral text-pitch-950' : 'text-slate-400'}`} onClick={() => setStandingsView('LIVE')} role="tab" type="button">Live</button><button aria-selected={!showingLiveStandings} className={`rounded-md px-2 py-1 text-[10px] font-bold ${!showingLiveStandings ? 'bg-pitch-900 text-white' : 'text-slate-400'}`} onClick={() => setStandingsView('OFFICIAL')} role="tab" type="button">Official</button></div>}<span className={`text-xs font-semibold ${showingLiveStandings ? 'text-coral' : 'text-slate-400'}`}>{showingLiveStandings ? 'Live provisional' : 'Updated from results'}</span></div></div>
            {tableStandings.length === 0 ? <p className="mt-5 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">The league table will appear after approved results are published.</p> : (
              <>
                {/* Mobile full 10-column table (no horizontal scroll) */}
                <div className="-mx-4 mt-4 sm:hidden">
                  <table className="w-full table-fixed border-collapse text-[11px] tabular-nums">
                    <colgroup>
                      <col className="w-[22px]" />
                      <col />
                      <col className="w-[26px]" />
                      <col className="w-[19px]" />
                      <col className="w-[17px]" />
                      <col className="w-[17px]" />
                      <col className="w-[17px]" />
                      <col className="w-[20px]" />
                      <col className="w-[20px]" />
                      <col className="w-[26px]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-slate-100 text-[9px] font-bold uppercase tracking-[0.04em] text-slate-400">
                        <th className="py-2 text-center" scope="col">#</th>
                        <th className="truncate py-2 pl-2 pr-1 text-left" scope="col">Team</th>
                        <th className="bg-pitch-50/70 py-2 text-center text-pitch-900" scope="col" title="Points">Pts</th>
                        <th className="py-2 text-center" scope="col" title="Matches played">P</th>
                        <th className="py-2 text-center" scope="col" title="Matches won">W</th>
                        <th className="py-2 text-center" scope="col" title="Matches drawn">D</th>
                        <th className="py-2 text-center" scope="col" title="Matches lost">L</th>
                        <th className="py-2 text-center" scope="col" title="Goals for">GF</th>
                        <th className="py-2 text-center" scope="col" title="Goals against">GA</th>
                        <th className="py-2 pr-1 text-center" scope="col" title="Goal difference">GD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tableStandings.map((row) => (
                        <tr className="even:bg-slate-50/60" key={row.teamId}>
                          <td className={`py-2.5 text-center text-[11px] font-extrabold ${row.rank === 1 ? 'bg-pitch-700 text-white' : 'bg-pitch-50 text-pitch-900'}`}>
                            {row.rank}
                          </td>
                          <td className="min-w-0 py-2 pl-2 pr-1">
                            <p className="truncate text-xs font-bold leading-tight text-pitch-950">{row.teamName}</p>
                            <p className="truncate text-[10px] leading-tight text-slate-400">{row.suburbName}</p>
                          </td>
                          <td className="bg-pitch-50/70 py-2.5 text-center text-xs font-extrabold text-pitch-950">{row.points}</td>
                          <td className="py-2.5 text-center text-slate-600">{row.played}</td>
                          <td className="py-2.5 text-center text-slate-600">{row.wins}</td>
                          <td className="py-2.5 text-center text-slate-600">{row.draws}</td>
                          <td className="py-2.5 text-center text-slate-600">{row.losses}</td>
                          <td className="py-2.5 text-center text-slate-600">{row.goalsFor}</td>
                          <td className="py-2.5 text-center text-slate-600">{row.goalsAgainst}</td>
                          <td className="py-2.5 pr-1 text-center font-medium text-slate-700">{row.goalDifference > 0 ? '+' : ''}{row.goalDifference}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Tablet & desktop table */}
                <div className="mt-4 hidden overflow-x-auto pb-1 sm:block">
                  <table className="min-w-[500px] w-full border-separate border-spacing-y-1 text-[11px] sm:min-w-[760px] sm:border-spacing-y-1.5 sm:text-sm">
                    <thead><tr className="text-left text-[8px] font-bold uppercase tracking-[0.1em] text-slate-400 sm:text-[10px] sm:tracking-[0.12em]"><th className="px-0.5 py-1.5 sm:px-3 sm:py-2" scope="col">Pos</th><th className="min-w-[120px] px-0.5 py-1.5 sm:min-w-[220px] sm:px-3 sm:py-2" scope="col">Team</th><th className="bg-pitch-50/70 px-0.5 py-1.5 text-center text-pitch-900 sm:px-3 sm:py-2" scope="col" title="Points">Pts</th><th className="px-0.5 py-1.5 text-center sm:px-3 sm:py-2" scope="col" title="Matches played">P</th><th className="px-0.5 py-1.5 text-center sm:px-3 sm:py-2" scope="col" title="Matches won">W</th><th className="px-0.5 py-1.5 text-center sm:px-3 sm:py-2" scope="col" title="Matches drawn">D</th><th className="px-0.5 py-1.5 text-center sm:px-3 sm:py-2" scope="col" title="Matches lost">L</th><th className="px-0.5 py-1.5 text-center sm:px-3 sm:py-2" scope="col" title="Goals for">GF</th><th className="px-0.5 py-1.5 text-center sm:px-3 sm:py-2" scope="col" title="Goals against">GA</th><th className="px-0.5 py-1.5 text-center sm:px-3 sm:py-2" scope="col" title="Goal difference">GD</th></tr></thead>
                    <tbody>{tableStandings.map((row) => <tr className="odd:bg-slate-50" key={row.teamId}><td className="rounded-l-xl px-0.5 py-2 sm:px-3 sm:py-3"><span className="flex h-6 w-6 items-center justify-center rounded-md bg-pitch-50 text-[10px] font-extrabold text-pitch-950 sm:h-7 sm:w-7 sm:rounded-lg sm:text-xs">{row.rank}</span></td><td className="px-0.5 py-2 sm:px-3 sm:py-3"><p className="text-xs font-bold text-pitch-950 sm:text-sm">{row.teamName}</p><p className="text-[10px] text-slate-400 sm:text-xs">{row.suburbName}</p></td><td className="bg-pitch-50/70 px-0.5 py-2 text-center text-sm font-extrabold text-pitch-950 sm:px-3 sm:py-3 sm:text-base">{row.points}</td><td className="px-0.5 py-2 text-center text-xs text-slate-500 sm:px-3 sm:py-3 sm:text-sm">{row.played}</td><td className="px-0.5 py-2 text-center text-xs text-slate-500 sm:px-3 sm:py-3 sm:text-sm">{row.wins}</td><td className="px-0.5 py-2 text-center text-xs text-slate-500 sm:px-3 sm:py-3 sm:text-sm">{row.draws}</td><td className="px-0.5 py-2 text-center text-xs text-slate-500 sm:px-3 sm:py-3 sm:text-sm">{row.losses}</td><td className="px-0.5 py-2 text-center text-xs text-slate-500 sm:px-3 sm:py-3 sm:text-sm">{row.goalsFor}</td><td className="px-0.5 py-2 text-center text-xs text-slate-500 sm:px-3 sm:py-3 sm:text-sm">{row.goalsAgainst}</td><td className="rounded-r-xl px-0.5 py-2 text-center text-xs text-slate-500 sm:px-3 sm:py-3 sm:text-sm">{row.goalDifference > 0 ? '+' : ''}{row.goalDifference}</td></tr>)}</tbody>
                  </table>
                </div>
              </>
            )}
            <p className="mt-4 text-xs leading-5 text-slate-400">{showingLiveStandings ? 'Includes the current live score. Official standings update after result approval.' : 'Points are calculated from approved match results.'}</p>
          </div>

          <div className="hidden min-w-0 rounded-2xl border border-pitch-900/10 bg-white p-4 shadow-soft sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Latest results</p><h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">How teams are doing</h2></div><CheckCircle2 className="shrink-0 text-pitch-500" size={21} /></div>
            <div className="mt-4 space-y-3">{recentResults.map((fixture) => <div className="rounded-xl bg-slate-50 p-3.5" key={fixture.id}><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">{matchOrdinalLabel(fixture.matchNumber)} · {shortDateLabel(fixture.matchDate)}</p><div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm"><span className="break-words font-semibold text-pitch-950">{fixture.homeTeam.name}</span><span className="rounded-md bg-white px-2 py-1 font-extrabold text-pitch-950">{fixture.result?.homeGoals} – {fixture.result?.awayGoals}</span><span className="break-words text-right font-semibold text-pitch-950">{fixture.awayTeam.name}</span></div></div>)}{recentResults.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">Approved results will appear here after matches are completed.</p>}</div>
          </div>
        </section>

        <section className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_.9fr]" id="matches">
          <div className="min-w-0 rounded-2xl border border-pitch-900/10 bg-white p-4 shadow-soft sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code === 'JUNIOR' ? 'Junior' : 'Senior'} competition</p><h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">Matches</h2></div><span className="text-xs font-semibold text-slate-400">{completedMatches.length} played</span></div>
            <div className="mt-4 space-y-3">
              {sortedFixtures.slice(0, 6).map((fixture) => (
                <article className="rounded-xl border border-slate-200 p-3.5 sm:p-4" key={fixture.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] ${isLive(fixture) ? 'text-red-600' : fixture.result ? 'text-slate-400' : 'text-pitch-700'}`}>{isLive(fixture) && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />}{fixtureTimeLabel(fixture)}</span><span className="text-xs text-slate-400">{matchOrdinalLabel(fixture.matchNumber)} · {shortDateLabel(fixture.matchDate)}</span></div>
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2"><p className="break-words text-sm font-bold text-pitch-950">{fixture.homeTeam.name}</p>{fixture.result ? <span className="whitespace-nowrap rounded-lg bg-pitch-50 px-2.5 py-1 text-base font-extrabold text-pitch-950">{fixture.result.homeGoals} – {fixture.result.awayGoals}</span> : <span className="rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-500">VS</span>}<p className="break-words text-right text-sm font-bold text-pitch-950">{fixture.awayTeam.name}</p></div>
                </article>
              ))}
              {sortedFixtures.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">The match schedule will appear here once it is published.</p>}
            </div>
            {sortedFixtures.length > 6 && <Link className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-pitch-700" href="/public/reports">See all published results <ArrowRight size={15} /></Link>}
          </div>

          <div className="min-w-0 space-y-5">
            <div className="rounded-2xl bg-coral p-4 text-pitch-950 sm:p-5">
            <Activity size={22} />
            <p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-pitch-900/60">Matchday update</p>
            <h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">What is happening?</h2>
            <div className="mt-4 space-y-3">
              <div className="rounded-xl bg-white/55 p-3.5 sm:p-4"><p className="text-2xl font-extrabold">{upcoming.length}</p><p className="mt-1 text-sm font-semibold text-pitch-900/70">matches still to play</p></div>
              <div className="rounded-xl bg-white/55 p-3.5 sm:p-4"><p className="text-2xl font-extrabold">{liveMatches.length}</p><p className="mt-1 text-sm font-semibold text-pitch-900/70">matches live now</p></div>
              <div className="rounded-xl bg-white/55 p-3.5 sm:p-4"><p className="text-2xl font-extrabold">{competition.teams.length}</p><p className="mt-1 text-sm font-semibold text-pitch-900/70">teams in this competition</p></div>
            </div>
            </div>

            <section className="rounded-2xl bg-pitch-900 p-4 text-white shadow-soft sm:p-5" id="live">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Live scores</p><h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">Follow the match now</h2></div><Radio className="shrink-0 text-coral" size={21} /></div>
            {liveMatches.length === 0 ? <p className="mt-4 rounded-xl bg-white/5 p-4 text-sm text-white/60">No matches are live right now.</p> : <div className="mt-4 space-y-3">{liveMatches.map((fixture) => (
              <Link className="group block rounded-xl border border-white/10 bg-white/5 p-4 transition hover:border-coral/50 hover:bg-white/10" href="/public/live" key={fixture.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-coral">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-coral" />
                    {matchOrdinalLabel(fixture.matchNumber)} · {fixture.phase === 'HALF_TIME' ? 'Half-time' : 'Live'}
                  </span>
                </div>
                <div className="mt-3.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                  <p className="break-words text-sm font-bold leading-snug sm:text-base">{fixture.homeTeam.name}</p>
                  <span className="shrink-0 whitespace-nowrap rounded-lg bg-white/15 px-3 py-1.5 text-lg font-extrabold tracking-tight text-white sm:text-xl">{fixture.result?.homeGoals ?? 0} – {fixture.result?.awayGoals ?? 0}</span>
                  <p className="break-words text-right text-sm font-bold leading-snug sm:text-base">{fixture.awayTeam.name}</p>
                </div>
                <p className="mt-3.5 flex items-center justify-end gap-1 text-xs font-semibold text-coral transition group-hover:translate-x-0.5">View details <ArrowRight size={13} /></p>
              </Link>
            ))}</div>}
            </section>
          </div>
        </section>

        <section className="mt-5 grid gap-5 lg:grid-cols-2" id="players">
          <div className="min-w-0 rounded-2xl bg-pitch-900 p-5 text-white sm:p-6">
            <div className="flex items-center gap-3"><Medal className="text-coral" size={21} /><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Recognition</p><h2 className="mt-1 text-xl font-extrabold sm:text-2xl">Man of the Match leaders</h2></div></div>
            <div className="mt-5 space-y-3">{rankedMotmLeaders.map((stat) => <Link className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5 transition hover:bg-white/10" href={`/public/players/${stat.playerId}`} key={stat.playerId}><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-coral text-xs font-extrabold text-pitch-950">{stat.rank}</span><div className="min-w-0 flex-1"><p className="truncate font-bold text-white">{stat.player.fullName}</p><p className="mt-1 text-xs text-white/50">{stat.motmCount} MOTM {stat.motmCount === 1 ? 'award' : 'awards'}</p></div><Medal className="shrink-0 text-coral" size={18} /></Link>)}{rankedMotmLeaders.length === 0 && <p className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm leading-6 text-white/60">Man of the Match rankings will appear after approved match results are recorded.</p>}</div>
            {competition.awards.length > 0 && <div className="mt-5 border-t border-white/10 pt-5"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Committee awards</p><div className="mt-3 space-y-2">{competition.awards.map((award) => <Link className="block rounded-xl border border-white/10 bg-white/5 p-3 transition hover:bg-white/10" href={`/public/players/${award.player.id}`} key={award.id}><p className="text-xs font-bold uppercase tracking-[0.1em] text-white/45">{awardLabels[award.awardType]}</p><p className="mt-1 font-bold text-white">{award.player.fullName}</p></Link>)}</div></div>}
          </div>
          <div className="min-w-0 rounded-2xl bg-coral p-5 text-pitch-950 sm:p-6">
            <div className="flex items-center gap-3"><UsersRound size={21} /><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-pitch-900/60">Player statistics</p><h2 className="mt-1 text-xl font-extrabold sm:text-2xl">Top scorers</h2></div></div>
            <div className="mt-5 space-y-3">{leaders.map((stat, index) => <Link className="flex items-center gap-3 rounded-xl bg-white/55 p-3.5 transition hover:bg-white/75" href={`/public/players/${stat.playerId}`} key={stat.playerId}><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pitch-900 text-xs font-extrabold text-white">{index + 1}</span><div className="min-w-0 flex-1"><p className="truncate font-bold">{stat.player.fullName}</p><p className="mt-1 text-xs text-pitch-900/60">{stat.appearances} {stat.appearances === 1 ? 'appearance' : 'appearances'} · {stat.assists} {stat.assists === 1 ? 'assist' : 'assists'}</p></div><span aria-label={`${stat.goals} ${stat.goals === 1 ? 'goal' : 'goals'}`} className="shrink-0 text-lg font-extrabold tabular-nums">{stat.goals}</span></Link>)}{leaders.length === 0 && <p className="rounded-xl bg-white/45 p-4 text-sm leading-6 text-pitch-900/70">Player statistics will appear after approved match results are recorded.</p>}</div>
           </div>
         </section>
        </>}

        <footer className="mt-8 flex flex-col gap-3 border-t border-pitch-900/10 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between"><p>Official tournament information for Otwetiri.</p><div className="flex flex-wrap gap-4"><Link className="font-semibold text-pitch-700 hover:underline" href="/public/reports">Download results</Link><Link className="font-semibold text-pitch-700 hover:underline" href="/public/live">Open live scores</Link></div></footer>
      </div>
    </main>
  );
}
