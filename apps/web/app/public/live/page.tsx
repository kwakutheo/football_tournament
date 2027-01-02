'use client';

import Link from 'next/link';
import { Activity, Home, Radio } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';
import { PublicHeader } from '../../../components/public-header';
import { formatMatchEventTime, MATCH_HALF_MINUTES } from '../../../lib/match-time';

interface LiveEvent { id: string; type: string; period: 'FIRST_HALF' | 'SECOND_HALF'; minute: number; addedTime: number | null; notes: string | null; team: { id: string; name: string }; player: { id: string; fullName: string } | null; relatedPlayer: { id: string; fullName: string } | null; }
interface LiveMatch { matchType: 'OFFICIAL' | 'FRIENDLY'; id: string; matchNumber: number | null; matchDate: string | null; kickOffTime: string | null; venue: string | null; phase: 'FIRST_HALF' | 'HALF_TIME' | 'SECOND_HALF' | 'FULL_TIME'; firstHalfStartedAt: string | null; halfTimeAt: string | null; secondHalfStartedAt: string | null; fullTimeAt: string | null; competition: { code: string; name: string }; homeTeam: { id: string; name: string; suburbName: string }; awayTeam: { id: string; name: string; suburbName: string }; score: { homeGoals: number; awayGoals: number }; events: LiveEvent[]; }

const eventLabels: Record<string, string> = { GOAL: 'Goal', PENALTY_SCORED: 'Penalty scored', PENALTY_MISSED: 'Penalty missed', GOALKEEPER_SAVE: 'Goalkeeper save', SUBSTITUTION: 'Substitution', YELLOW_CARD: 'Yellow card', RED_CARD: 'Red card', INJURY: 'Injury' };

function eventTimeLabel(event: LiveEvent): string {
  return formatMatchEventTime(event.period, event.minute, event.addedTime);
}

function matchClockLabel(match: LiveMatch, now: number): string {
  if (match.phase === 'HALF_TIME') return 'HALF-TIME';
  const startedAt = match.phase === 'SECOND_HALF' ? match.secondHalfStartedAt : match.firstHalfStartedAt;
  if (!startedAt || now === 0) return 'LIVE';
  const elapsedMinutes = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60000));
  const playedMinutes = match.phase === 'SECOND_HALF'
    ? MATCH_HALF_MINUTES + Math.min(elapsedMinutes + 1, MATCH_HALF_MINUTES)
    : Math.min(elapsedMinutes + 1, MATCH_HALF_MINUTES);
  return `${playedMinutes}'`;
}

export default function PublicLivePage() {
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [clockNow, setClockNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setClockNow(Date.now());
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    async function load(): Promise<void> {
      try {
        const next = await apiRequest<LiveMatch[]>('/public/live');
        if (active) { setMatches(next); setError(''); }
      } catch {
        if (active) setError('Live scores are temporarily unavailable. Please try again shortly.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    const timer = window.setInterval(() => { void load(); }, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return (
    <main className="min-h-screen bg-sand pb-12 sm:pb-16">
      <PublicHeader current="live" />
      <div className="mx-auto max-w-5xl">
        <section className="mt-5 rounded-[1.75rem] bg-pitch-900 p-5 text-white sm:mt-8 sm:rounded-[2rem] sm:p-10">
          <div className="flex items-center gap-3">
            <Radio className="shrink-0 text-coral" size={24} />
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Live scores</p>
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">See the score as it happens.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">Live scores and important match events update automatically while a game is in progress.</p>
        </section>
        {loading ? (
          <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading live matches…</p>
        ) : error && matches.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-red-100 bg-red-50 p-6 text-sm text-red-700">{error}</p>
        ) : matches.length === 0 ? (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-8">
            <Activity className="mx-auto text-coral" size={24} />
            <h2 className="mt-4 text-xl font-bold text-pitch-950">No matches are live right now.</h2>
            <p className="mt-2 text-sm text-slate-500">When a match starts, its score and key events will appear here automatically.</p>
          </section>
        ) : (
          <section className="mt-6 space-y-5 sm:space-y-6">
            {matches.map((match) => (
              <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6" key={match.id}>
                {(() => { const clockLabel = matchClockLabel(match, clockNow); return <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-coral/20 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-pitch-700 sm:text-xs">{match.matchType === 'FRIENDLY' ? 'Friendly match' : `${match.competition.code} · Match ${match.matchNumber}`}</span>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-bold ${match.phase === 'HALF_TIME' ? 'text-amber-600' : 'text-red-600'}`}><span className={`h-2 w-2 rounded-full ${match.phase === 'HALF_TIME' ? 'bg-amber-500' : 'animate-pulse bg-red-600'}`} />{clockLabel}</span>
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
                <p className="mt-4 hidden text-center text-xs text-slate-400 sm:mt-5">{match.venue || 'Venue TBA'} · {match.kickOffTime || 'Kick-off time TBA'}</p>
                {match.events.length > 0 && (
                  <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 sm:mt-6 sm:pt-5">
                    {match.events.map((event) => (
                      <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-sm sm:gap-3" key={event.id}>
                        <span className="w-14 shrink-0 font-bold text-coral">{eventTimeLabel(event)}</span>
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-pitch-950">{eventLabels[event.type] ?? event.type.replaceAll('_', ' ')}</span>
                          <span className="text-slate-500">{event.player?.fullName ? ` · ${event.player.fullName}` : ''}{event.relatedPlayer ? ` · ${event.relatedPlayer.fullName}` : ''}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                </>; })()}
              </article>
            ))}
          </section>
        )}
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
