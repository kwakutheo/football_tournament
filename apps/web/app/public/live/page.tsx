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

  return <main className="min-h-screen bg-sand px-5 py-6 sm:px-8 lg:px-12"><div className="mx-auto max-w-5xl"><nav><Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/public"><ArrowLeft size={16} />Back to competitions</Link></nav><section className="mt-10 rounded-[2rem] bg-pitch-900 p-8 text-white sm:p-10"><div className="flex items-center gap-3"><Radio className="text-coral" size={24} /><p className="text-xs font-bold uppercase tracking-[0.18em] text-coral">Live match centre</p></div><h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">Follow matchday as it happens.</h1><p className="mt-4 max-w-2xl text-sm leading-6 text-white/60">Scores and field events refresh automatically every ten seconds from the official matchday console.</p></section>{loading ? <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading live matches…</p> : matches.length === 0 ? <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center"><Activity className="mx-auto text-coral" size={24} /><h2 className="mt-4 text-xl font-bold text-pitch-950">No matches are live right now.</h2><p className="mt-2 text-sm text-slate-500">Published live matches will appear here automatically.</p></section> : <section className="mt-6 space-y-6">{matches.map((match) => <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft" key={match.id}><div className="flex items-center justify-between gap-3"><span className="rounded-full bg-coral/20 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-pitch-700">{match.competition.code} · Match {match.matchNumber}</span><span className="inline-flex items-center gap-1 text-xs font-bold text-red-600"><span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />LIVE</span></div><div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-center"><div><p className="font-bold text-pitch-950 sm:text-lg">{match.homeTeam.name}</p><p className="mt-1 text-xs text-slate-400">{match.homeTeam.suburbName}</p></div><p className="text-4xl font-bold text-pitch-950">{match.score.homeGoals} — {match.score.awayGoals}</p><div><p className="font-bold text-pitch-950 sm:text-lg">{match.awayTeam.name}</p><p className="mt-1 text-xs text-slate-400">{match.awayTeam.suburbName}</p></div></div><p className="mt-5 text-center text-xs text-slate-400">{match.venue || 'Venue TBA'} · {match.kickOffTime || 'Kick-off time TBA'}</p><div className="mt-6 space-y-2 border-t border-slate-100 pt-5">{match.events.map((event) => <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={event.id}><span className="w-10 font-bold text-coral">{event.minute}'</span><span className="font-semibold text-pitch-950">{eventLabels[event.type] ?? event.type.replaceAll('_', ' ')}</span><span className="text-slate-500">{event.player?.fullName || ''}{event.relatedPlayer ? ` · ${event.relatedPlayer.fullName}` : ''}</span></div>)}</div></article>)}</section>}</div></main>;
}
