'use client';

import Link from 'next/link';
import { Activity, ArrowLeft, Radio } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';

interface LiveEvent { id: string; type: string; minute: number; addedTime: number | null; notes: string | null; team: { id: string; name: string }; player: { id: string; fullName: string } | null; relatedPlayer: { id: string; fullName: string } | null; }
interface LiveMatch { id: string; matchNumber: number; matchDate: string | null; kickOffTime: string | null; venue: string | null; competition: { code: string; name: string }; homeTeam: { id: string; name: string; suburbName: string }; awayTeam: { id: string; name: string; suburbName: string }; score: { homeGoals: number; awayGoals: number }; events: LiveEvent[]; }

const eventLabels: Record<string, string> = { GOAL: 'Goal', PENALTY_SCORED: 'Penalty scored', PENALTY_MISSED: 'Penalty missed', GOALKEEPER_SAVE: 'Goalkeeper save', SUBSTITUTION: 'Substitution', YELLOW_CARD: 'Yellow card', RED_CARD: 'Red card', INJURY: 'Injury' };

export default function PublicLivePage() {
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load(): Promise<void> {
      try { const next = await apiRequest<LiveMatch[]>('/public/live'); if (active) setMatches(next); } finally { if (active) setLoading(false); }
    }
    void load();
    const timer = window.setInterval(() => { void load(); }, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return (
    <main className="min-h-screen bg-sand px-4 py-5 sm:px-8 sm:py-6 lg:px-12">
      <div className="mx-auto max-w-5xl">
        <nav>
          <Link className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-pitch-700" href="/public"><ArrowLeft size={16} className="shrink-0" />Back to competitions</Link>
        </nav>
        <section className="mt-7 rounded-[1.75rem] bg-pitch-900 p-5 text-white sm:mt-10 sm:rounded-[2rem] sm:p-10">
          <div className="flex items-center gap-3">
            <Radio className="shrink-0 text-coral" size={24} />
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Live match centre</p>
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">Follow matchday as it happens.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">Scores and field events refresh automatically every ten seconds from the official matchday console.</p>
        </section>
        {loading ? (
          <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading live matches…</p>
        ) : matches.length === 0 ? (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-8">
            <Activity className="mx-auto text-coral" size={24} />
            <h2 className="mt-4 text-xl font-bold text-pitch-950">No matches are live right now.</h2>
            <p className="mt-2 text-sm text-slate-500">Published live matches will appear here automatically.</p>
          </section>
        ) : (
          <section className="mt-6 space-y-5 sm:space-y-6">
            {matches.map((match) => (
              <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6" key={match.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-coral/20 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-pitch-700 sm:text-xs">{match.competition.code} · Match {match.matchNumber}</span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-red-600"><span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />LIVE</span>
                </div>
                <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center sm:mt-6 sm:gap-4">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold text-pitch-950 sm:text-lg">{match.homeTeam.name}</p>
                    <p className="mt-1 truncate text-xs text-slate-400">{match.homeTeam.suburbName}</p>
                  </div>
                  <p className="whitespace-nowrap rounded-xl bg-pitch-50 px-3 py-2 text-2xl font-bold text-pitch-950 sm:px-4 sm:text-4xl">{match.score.homeGoals} – {match.score.awayGoals}</p>
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold text-pitch-950 sm:text-lg">{match.awayTeam.name}</p>
                    <p className="mt-1 truncate text-xs text-slate-400">{match.awayTeam.suburbName}</p>
                  </div>
                </div>
                <p className="mt-4 text-center text-xs text-slate-400 sm:mt-5">{match.venue || 'Venue TBA'} · {match.kickOffTime || 'Kick-off time TBA'}</p>
                {match.events.length > 0 && (
                  <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 sm:mt-6 sm:pt-5">
                    {match.events.map((event) => (
                      <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-sm sm:gap-3" key={event.id}>
                        <span className="w-10 shrink-0 font-bold text-coral">{event.minute}&apos;</span>
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-pitch-950">{eventLabels[event.type] ?? event.type.replaceAll('_', ' ')}</span>
                          <span className="text-slate-500">{event.player?.fullName ? ` · ${event.player.fullName}` : ''}{event.relatedPlayer ? ` · ${event.relatedPlayer.fullName}` : ''}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
