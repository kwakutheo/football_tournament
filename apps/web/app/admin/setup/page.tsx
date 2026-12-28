'use client';

import Link from 'next/link';
import { Archive, ArrowRight, Building2, Check, Plus, RefreshCw, UsersRound } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken, setSelectedTournamentId } from '../../../lib/api-client';

interface Team {
  id: string;
  name: string;
  suburbName: string;
}

interface Competition {
  id: string;
  name: string;
  code: 'JUNIOR' | 'SENIOR';
  teams: Team[];
  ballot: { id: string; status: 'DRAFT' | 'CONFIRMED' } | null;
}

interface Tournament {
  id: string;
  name: string;
  seasonLabel: string | null;
  description: string | null;
  location: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  competitions: Competition[];
}

export default function TournamentSetupPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [name, setName] = useState('');
  const [seasonLabel, setSeasonLabel] = useState('');
  const [location, setLocation] = useState('');
  const [teamDrafts, setTeamDrafts] = useState<Record<string, { name: string; suburbName: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function refresh(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) {
      window.location.href = '/login';
      return;
    }
    setLoading(true);
    try {
      const tournaments = await apiRequest<Tournament[]>('/tournaments', undefined, token);
      setTournaments(tournaments);
      const selectedTournamentId = getPreferredTournamentId(tournaments);
      if (!selectedTournamentId) {
        setTournament(null);
      } else {
        const detail = await apiRequest<Tournament>(`/tournaments/${selectedTournamentId}`, undefined, token);
        setTournament(detail);
        setSelectedTournamentId(detail.id);
      }
    } catch {
      setError('Could not load tournament setup. Confirm the API is running and sign in again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function createTournament(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = getStoredAuthToken();
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const createdTournament = await apiRequest<Tournament>('/tournaments', {
        method: 'POST',
        body: JSON.stringify({ name, seasonLabel, location })
      }, token);
      setSelectedTournamentId(createdTournament.id);
      setName('');
      setSeasonLabel('');
      setLocation('');
      setMessage('Tournament created with independent Junior and Senior competitions.');
      await refresh();
    } catch {
      setError('Tournament could not be created.');
    } finally {
      setSaving(false);
    }
  }

  async function changeTournamentStatus(tournamentId: string, action: 'activate' | 'archive'): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/tournaments/${tournamentId}/${action}`, { method: 'PATCH' }, token);
      if (action === 'activate') setSelectedTournamentId(tournamentId);
      setMessage(action === 'activate' ? 'Season activated. The previous active season was archived.' : 'Season archived.');
      await refresh();
    } catch {
      setError('The season status could not be changed. Super administrator access is required.');
    } finally {
      setSaving(false);
    }
  }

  async function addTeam(event: FormEvent<HTMLFormElement>, competitionId: string): Promise<void> {
    event.preventDefault();
    const token = getStoredAuthToken();
    const draft = teamDrafts[competitionId];
    if (!token || !draft?.name || !draft.suburbName) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest<Team>(`/competitions/${competitionId}/teams`, {
        method: 'POST',
        body: JSON.stringify(draft)
      }, token);
      setTeamDrafts((current) => ({ ...current, [competitionId]: { name: '', suburbName: '' } }));
      setMessage('Team added.');
      await refresh();
    } catch {
      setError('Team could not be added. Each competition allows four unique teams.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading tournament setup…</div>;
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-semibold text-coral">Tournament setup</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Set the teams before matchday.</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Create the tournament and add the four participating teams to each independent competition.</p></div>
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/ballots">Go to balloting <ArrowRight size={16} /></Link>
      </section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      {!tournament ? (
        <form className="max-w-2xl rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft sm:p-8" onSubmit={createTournament}>
          <div className="flex items-center gap-3"><div className="rounded-xl bg-pitch-50 p-3 text-pitch-700"><Building2 size={20} /></div><div><h3 className="text-xl font-bold text-pitch-950">Create tournament</h3><p className="mt-1 text-sm text-slate-500">Junior and Senior competitions are created automatically.</p></div></div>
          <label className="mt-7 block text-sm font-semibold text-slate-700">Tournament name<input className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label className="mt-5 block text-sm font-semibold text-slate-700">Season label<input className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" placeholder="2027/2028" value={seasonLabel} onChange={(event) => setSeasonLabel(event.target.value)} required /></label>
          <label className="mt-5 block text-sm font-semibold text-slate-700">Location<input className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-pitch-500 focus:ring-4 focus:ring-pitch-500/10" value={location} onChange={(event) => setLocation(event.target.value)} /></label>
          <button className="mt-7 inline-flex items-center gap-2 rounded-xl bg-pitch-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={saving} type="submit"><Plus size={16} />{saving ? 'Creating…' : 'Create tournament'}</button>
        </form>
      ) : (
        <section className="space-y-5">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft">
            <div className="flex items-center justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Season management</p><h3 className="mt-2 text-xl font-bold text-pitch-950">Tournament seasons</h3><p className="mt-1 text-sm text-slate-500">Each season has independent teams, ballots, fixtures, results, and statistics.</p></div><Building2 className="text-coral" size={22} /></div>
            <div className="mt-5 space-y-2">{tournaments.map((item) => <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 px-4 py-3" key={item.id}><div className="min-w-0"><p className="truncate font-semibold text-pitch-950">{item.seasonLabel || item.name}</p><p className="truncate text-xs text-slate-400">{item.name} · {item.status}</p></div><div className="flex flex-wrap items-center gap-2">{item.id === tournament.id && <span className="rounded-full bg-pitch-50 px-2.5 py-1 text-xs font-bold text-pitch-700">Selected</span>}{item.status !== 'ACTIVE' && <button className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50" disabled={saving} onClick={() => void changeTournamentStatus(item.id, 'activate')} type="button"><Check size={14} />Activate</button>}{item.status !== 'ARCHIVED' && <button className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50" disabled={saving} onClick={() => void changeTournamentStatus(item.id, 'archive')} type="button"><Archive size={14} />Archive</button>}</div></div>)}</div>
            <form className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3" onSubmit={(event) => void createTournament(event)}><input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Tournament name" required value={name} onChange={(event) => setName(event.target.value)} /><input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Season label, e.g. 2027/2028" required value={seasonLabel} onChange={(event) => setSeasonLabel(event.target.value)} /><input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Location" value={location} onChange={(event) => setLocation(event.target.value)} /><button className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-3" disabled={saving} type="submit"><Plus size={16} />{saving ? 'Creating…' : 'Create new season'}</button></form>
          </div>
          <div className="flex flex-col justify-between gap-3 rounded-2xl bg-pitch-900 p-6 text-white sm:flex-row sm:items-center"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{tournament.status === 'ACTIVE' ? 'Active tournament' : 'Selected tournament'}</p><h3 className="mt-2 text-2xl font-bold">{tournament.seasonLabel || tournament.name}</h3><p className="mt-1 text-sm text-white/50">{tournament.name} · {tournament.location || 'Location not set'} · {tournament.status}</p></div><button className="inline-flex items-center gap-2 self-start rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold text-white/75 hover:bg-white/10" onClick={() => void refresh()} type="button"><RefreshCw size={15} />Refresh</button></div>
          <div className="grid gap-5 xl:grid-cols-2">
            {tournament.competitions.map((competition) => {
              const draft = teamDrafts[competition.id] ?? { name: '', suburbName: '' };
              return <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft" key={competition.id}><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code}</p><h3 className="mt-2 text-xl font-bold text-pitch-950">{competition.name}</h3></div><div className="rounded-xl bg-pitch-50 p-3 text-pitch-700"><UsersRound size={20} /></div></div><div className="mt-6 space-y-2">{competition.teams.map((team) => <div className="rounded-xl border border-slate-100 px-4 py-3" key={team.id}><p className="text-sm font-semibold text-slate-800">{team.name}</p><p className="text-xs text-slate-400">{team.suburbName}</p></div>)}{competition.teams.length === 0 && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">No teams added yet.</p>}</div>{competition.teams.length < 4 && <form className="mt-5 border-t border-slate-100 pt-5" onSubmit={(event) => void addTeam(event, competition.id)}><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Add participating team</p><input className="mt-3 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-pitch-500" placeholder="Team name" value={draft.name} onChange={(event) => setTeamDrafts((current) => ({ ...current, [competition.id]: { ...draft, name: event.target.value } }))} required /><input className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-pitch-500" placeholder="Representing suburb" value={draft.suburbName} onChange={(event) => setTeamDrafts((current) => ({ ...current, [competition.id]: { ...draft, suburbName: event.target.value } }))} required /><button className="mt-3 inline-flex items-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" disabled={saving} type="submit"><Plus size={15} />Add team</button></form>}<div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs font-semibold text-slate-400"><span>{competition.teams.length}/4 teams configured</span><span>{competition.ballot?.status === 'CONFIRMED' ? 'Ballot confirmed' : 'Ballot not confirmed'}</span></div></div>;
            })}
          </div>
        </section>
      )}
    </div>
  );
}
