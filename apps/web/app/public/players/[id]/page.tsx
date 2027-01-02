'use client';

import Link from 'next/link';
import { Award, Home, Medal, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { apiRequest } from '../../../../lib/api-client';
import { PublicHeader } from '../../../../components/public-header';

interface PlayerProfile {
  id: string;
  fullName: string;
  registrations: Array<{ competition: { id: string; name: string; code: string }; team: { id: string; name: string; suburbName: string } }>;
  statistics: Array<{ competition: { id: string; name: string; code: string }; appearances: number; minutesPlayed: number; goals: number; assists: number; yellowCards: number; redCards: number; saves: number; goalsConceded: number; cleanSheets: number; motmCount: number }>;
  motmAwards: Array<{ id: string; fixture: { id: string; matchNumber: number; competition: { name: string; code: string } } }>;
  awards: Array<{ awardType: 'BEST_PLAYER' | 'GOAL_KING' | 'BEST_GOALKEEPER'; decisionReason: string; decidedAt: string; competition: { id: string; name: string; code: string } }>;
}

const awardLabels: Record<PlayerProfile['awards'][number]['awardType'], string> = { BEST_PLAYER: 'Best player', GOAL_KING: 'Goal king', BEST_GOALKEEPER: 'Best goalkeeper' };

export default function PublicPlayerPage() {
  const params = useParams<{ id: string }>();
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load(): Promise<void> {
      try {
        setPlayer(await apiRequest<PlayerProfile>(`/public/players/${params.id}`));
      } catch {
        setError('This player profile is not available.');
      } finally {
        setLoading(false);
      }
    }
    if (params.id) void load();
  }, [params.id]);

  if (loading) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-slate-500">Loading player profile…</main>;
  if (error || !player) return <main className="min-h-screen bg-sand p-8 text-center text-sm text-red-700">{error || 'Player not found.'}</main>;

  return (
    <main className="min-h-screen bg-sand pb-12 sm:pb-16">
      <PublicHeader />
      <div className="mx-auto max-w-5xl">
        <section className="mt-5 rounded-[1.75rem] bg-pitch-900 p-5 text-white sm:mt-8 sm:rounded-[2rem] sm:p-10">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Player profile</p>
          <h1 className="mt-3 break-words text-3xl font-bold tracking-tight sm:text-5xl lg:text-6xl">{player.fullName}</h1>
          <div className="mt-5 flex flex-wrap gap-2 sm:mt-6">{player.registrations.map((registration) => <span className="rounded-full border border-white/10 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/75" key={registration.competition.id}>{registration.competition.code} · {registration.team.name}</span>)}</div>
        </section>
        <section className="mt-6 grid gap-4 sm:grid-cols-3 sm:gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">MOTM awards</p><p className="mt-3 text-3xl font-bold text-pitch-950">{player.motmAwards.length}</p><p className="mt-1 text-sm text-slate-500">confirmed selections</p></div>
          {player.statistics.slice(0, 2).map((stat) => <div className="rounded-2xl border border-slate-200 bg-white p-5" key={stat.competition.id}><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">{stat.competition.code} goals</p><p className="mt-3 text-3xl font-bold text-pitch-950">{stat.goals}</p><p className="mt-1 text-sm text-slate-500">{stat.appearances} appearances · {stat.minutesPlayed} minutes</p></div>)}
        </section>
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4 sm:pb-5"><Trophy className="shrink-0 text-coral" size={20} /><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Player record</p><h2 className="mt-1 text-xl font-bold text-pitch-950 sm:text-2xl">Competition statistics</h2></div></div>
          <div className="mt-5 space-y-4 sm:space-y-5">
            {player.statistics.map((stat) => (
              <div className="rounded-xl bg-slate-50 p-4" key={stat.competition.id}>
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-pitch-950">{stat.competition.name}</h3><span className="text-xs font-semibold text-slate-400">{stat.motmCount} MOTM</span></div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5 sm:gap-4">
                  <div><p className="text-xs text-slate-400">Apps</p><p className="mt-1 font-bold text-pitch-950">{stat.appearances}</p></div>
                  <div><p className="text-xs text-slate-400">Minutes</p><p className="mt-1 font-bold text-pitch-950">{stat.minutesPlayed}</p></div>
                  <div><p className="text-xs text-slate-400">Goals</p><p className="mt-1 font-bold text-pitch-950">{stat.goals}</p></div>
                  <div><p className="text-xs text-slate-400">Assists</p><p className="mt-1 font-bold text-pitch-950">{stat.assists}</p></div>
                  <div><p className="text-xs text-slate-400">Clean sheets</p><p className="mt-1 font-bold text-pitch-950">{stat.cleanSheets}</p></div>
                </div>
              </div>
            ))}
            {player.statistics.length === 0 && <p className="text-sm text-slate-400">Confirmed statistics will appear after this player participates in approved matches.</p>}
          </div>
        </section>
        <section className="mt-6 grid gap-4 md:grid-cols-2 md:gap-6">
          <div className="rounded-2xl bg-coral p-5 text-pitch-950 sm:p-6"><Award size={20} /><p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-pitch-900/60 sm:mt-5">Committee awards</p><div className="mt-4 space-y-3">{player.awards.map((award) => <div className="rounded-xl bg-white/55 p-3" key={`${award.competition.id}-${award.awardType}`}><p className="font-bold">{awardLabels[award.awardType]} · {award.competition.code}</p><p className="mt-1 text-xs text-pitch-900/65">{award.decisionReason}</p></div>)}{player.awards.length === 0 && <p className="text-sm text-pitch-900/65">No committee award has been decided yet.</p>}</div></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"><Medal className="text-coral" size={20} /><p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-coral sm:mt-5">MOTM history</p><div className="mt-4 space-y-3">{player.motmAwards.map((award) => <div className="rounded-xl bg-slate-50 p-3" key={award.id}><p className="font-bold text-pitch-950">Match {award.fixture.matchNumber}</p><p className="mt-1 text-xs text-slate-500">{award.fixture.competition.name}</p></div>)}{player.motmAwards.length === 0 && <p className="text-sm text-slate-400">No confirmed MOTM selections yet.</p>}</div></div>
        </section>
        <div className="mt-6 flex justify-center sm:justify-start">
          <Link className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-pitch-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800" href="/">
            <Home size={16} />
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
