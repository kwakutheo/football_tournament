'use client';

import { ArrowUpRight, BarChart3, CalendarDays, CheckCircle2, Flag, Globe2, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { StatCard } from '../../components/stat-card';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken } from '../../lib/api-client';

interface Competition {
  id: string;
  name: string;
  code: 'JUNIOR' | 'SENIOR';
  teams: { id: string }[];
  ballot: { status: 'DRAFT' | 'CONFIRMED' } | null;
  fixtures: Fixture[];
}

type FixtureStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'AWAITING_RESULT' | 'COMPLETED' | 'POSTPONED' | 'CANCELLED';

interface Fixture {
  id: string;
  matchNumber: number;
  matchDate: string | null;
  kickOffTime: string | null;
  status: FixtureStatus;
  isPublished: boolean;
  result: { status: 'NOT_SUBMITTED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' } | null;
}

interface Tournament {
  id: string;
  name: string;
  seasonLabel?: string | null;
  competitions: Competition[];
}

function fixtureSummary(fixture: Fixture): string {
  const dateLabel = fixture.matchDate
    ? new Intl.DateTimeFormat('en-GH', { day: 'numeric', month: 'short' }).format(new Date(fixture.matchDate))
    : 'Date TBA';
  return `${dateLabel} · ${fixture.kickOffTime || 'Time TBA'} · Match ${fixture.matchNumber}`;
}

export default function AdminDashboardPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getStoredAuthToken();
    if (!token) {
      window.location.href = '/login';
      return;
    }
    void (async () => {
      try {
        const tournaments = await apiRequest<Tournament[]>('/tournaments', undefined, token);
        const selectedTournamentId = getPreferredTournamentId(tournaments);
        if (selectedTournamentId) {
          const detail = await apiRequest<Tournament>(`/tournaments/${selectedTournamentId}`, undefined, token);
          setTournament(detail);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading dashboard…</div>;
  }

  const competitions = tournament?.competitions ?? [];
  const teamCount = competitions.reduce((total, competition) => total + competition.teams.length, 0);
  const fixtureCount = competitions.reduce((total, competition) => total + competition.fixtures.length, 0);
  const publishedFixtureCount = competitions.reduce((total, competition) => total + competition.fixtures.filter(({ isPublished }) => isPublished).length, 0);
  const fixtures = competitions.flatMap((competition) => competition.fixtures);
  const approvedResultCount = fixtures.filter((fixture) => fixture.result?.status === 'APPROVED').length;
  const liveFixtureCount = fixtures.filter((fixture) => fixture.status === 'IN_PROGRESS').length;
  const completedFixtureCount = fixtures.filter((fixture) => fixture.status === 'COMPLETED').length;
  const confirmedBallotCount = competitions.filter((competition) => competition.ballot?.status === 'CONFIRMED').length;
  const expectedTeamCount = competitions.length > 0 ? competitions.length * 4 : 8;
  const approvedProgress = fixtureCount > 0 ? Math.round((approvedResultCount / fixtureCount) * 100) : 0;
  const nextFixture = fixtures
    .filter((fixture) => fixture.status === 'SCHEDULED')
    .sort((leftFixture, rightFixture) => new Date(leftFixture.matchDate || '9999-12-31').getTime() - new Date(rightFixture.matchDate || '9999-12-31').getTime())[0];
  const statusLabel = !tournament
    ? 'Not started'
    : liveFixtureCount > 0
      ? 'Live now'
      : fixtureCount > 0 && approvedResultCount === fixtureCount
        ? 'Completed'
        : publishedFixtureCount > 0
          ? 'Scheduled'
          : teamCount === expectedTeamCount && confirmedBallotCount === competitions.length
            ? 'Ready to schedule'
            : 'Setup in progress';
  const statusDescription = !tournament
    ? 'Create a tournament to begin configuring teams, ballots, and official fixtures.'
    : liveFixtureCount > 0
      ? `${liveFixtureCount} match${liveFixtureCount === 1 ? '' : 'es'} currently in progress. Open live matchday to record field events.`
      : fixtureCount === 0
        ? `${teamCount} of ${expectedTeamCount} teams configured. Confirm the ballots and generate fixtures to begin matchday.`
        : `${approvedResultCount} of ${fixtureCount} fixture results approved. The league tables update from approved results.`;
  const nextAction = !tournament
    ? { label: 'Open tournament setup', href: '/admin/setup' }
    : liveFixtureCount > 0
      ? { label: 'Open live matchday', href: '/admin/live' }
      : approvedResultCount < fixtureCount
        ? { label: 'Review results', href: '/admin/results' }
        : publishedFixtureCount < fixtureCount
          ? { label: 'Publish fixtures', href: '/admin/fixtures' }
          : { label: 'View league tables', href: '/admin/standings' };
  const competitionCards = ['JUNIOR', 'SENIOR'].map((code) => {
    const competition = competitions.find((item) => item.code === code);
    return {
      name: competition?.name ?? `${code === 'JUNIOR' ? 'Junior' : 'Senior'} Competition`,
      age: code === 'JUNIOR' ? 'Under 17' : 'Open category',
      teams: `${competition?.teams.length ?? 0}/4 teams`,
      matches: `${competition?.fixtures.length ?? 0}/6 fixtures`,
      color: code === 'JUNIOR' ? 'bg-coral' : 'bg-pitch-700'
    };
  });

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-coral">{tournament?.seasonLabel ? `${tournament.seasonLabel} season` : 'Tournament season'}</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-pitch-950 sm:text-4xl">A clear view of matchday.</h2>
          <p className="mt-2.5 max-w-2xl text-sm leading-6 text-slate-500 sm:mt-3">Manage the official Otwetiri fixtures, results, and competition records from one focused workspace.</p>
        </div>
        <div className="flex flex-wrap gap-2.5 sm:gap-3">
          <Link className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pitch-900/15 transition hover:bg-pitch-800 sm:w-auto" href="/admin/setup">
            Tournament setup <ArrowUpRight size={16} />
          </Link>
          <Link className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-pitch-900/15 bg-white/60 px-4 py-2.5 text-sm font-semibold text-pitch-900 transition hover:bg-white sm:flex-none" href="/admin/fixtures">
            Fixtures <CalendarDays size={16} />
          </Link>
          <Link className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-pitch-900/15 bg-white/60 px-4 py-2.5 text-sm font-semibold text-pitch-900 transition hover:bg-white sm:flex-none" href="/admin/standings">
            League tables <BarChart3 size={16} />
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Competitions" value={String(competitions.length).padStart(2, '0')} detail="Junior and Senior" icon={Trophy} tone="green" />
        <StatCard label="Participating teams" value={String(teamCount).padStart(2, '0')} detail="Teams currently configured" icon={Flag} tone="orange" />
        <StatCard label="Official fixtures" value={String(fixtureCount).padStart(2, '0')} detail="Generated from confirmed ballots" icon={CalendarDays} tone="blue" />
        <StatCard label="Published fixtures" value={String(publishedFixtureCount).padStart(2, '0')} detail="Visible to the public" icon={Globe2} tone="green" />
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Competition setup</p>
              <h3 className="mt-2 text-lg font-bold text-pitch-950 sm:text-xl">Two competitions, one control room</h3>
            </div>
            <Trophy className="shrink-0 text-coral" size={22} />
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {competitionCards.map((competition) => (
              <div className="rounded-2xl border border-slate-200 p-4 sm:p-5" key={competition.name}>
                <div className={`h-2 w-12 rounded-full ${competition.color}`} />
                <p className="mt-4 text-lg font-bold text-pitch-950 sm:mt-5">{competition.name}</p>
                <p className="mt-1 text-sm text-slate-400">{competition.age}</p>
                <div className="mt-5 flex justify-between gap-2 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-500 sm:mt-6">
                  <span>{competition.teams}</span>
                  <span>{competition.matches}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="min-w-0 rounded-2xl bg-pitch-900 p-5 text-white shadow-soft sm:p-6">
          <div className="flex items-center gap-3">
            <div className="shrink-0 rounded-xl bg-white/10 p-3 text-coral"><CheckCircle2 size={20} /></div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/45">Tournament control status</p>
              <h3 className="mt-1 break-words text-lg font-bold sm:text-xl">{tournament ? tournament.name : 'Ready for tournament setup'}</h3>
            </div>
          </div>
          <p className="mt-5 text-sm leading-6 text-white/60 sm:mt-6">{statusDescription}</p>
          <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 sm:mt-8">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold">{statusLabel}</span>
              <span className="text-coral">{approvedResultCount}/{fixtureCount} results approved</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-coral transition-all" style={{ width: `${approvedProgress}%` }} /></div>
            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-xs sm:grid-cols-3">
              <div><p className="text-white/45">Teams</p><p className="mt-1 font-bold">{teamCount}/{expectedTeamCount}</p></div>
              <div><p className="text-white/45">Fixtures</p><p className="mt-1 font-bold">{publishedFixtureCount}/{fixtureCount} published</p></div>
              <div className="col-span-2 sm:col-span-1"><p className="text-white/45">Matchday</p><p className="mt-1 font-bold">{liveFixtureCount} live · {completedFixtureCount} done</p></div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs">
              <span className="text-white/45">Next: {nextFixture ? fixtureSummary(nextFixture) : 'No upcoming match'}</span>
              <Link className="whitespace-nowrap font-bold text-coral hover:text-white" href={nextAction.href}>{nextAction.label} →</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
