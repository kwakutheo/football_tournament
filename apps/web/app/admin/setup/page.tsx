'use client';

import Link from 'next/link';
import { Archive, ArrowRight, Building2, Check, Pencil, Plus, RefreshCw, Trash2, UsersRound, X } from 'lucide-react';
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
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editTeamDraft, setEditTeamDraft] = useState<{ name: string; suburbName: string }>({ name: '', suburbName: '' });
  const [confirmDeleteTeamId, setConfirmDeleteTeamId] = useState<string | null>(null);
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

  function startEditingTeam(team: Team): void {
    setConfirmDeleteTeamId(null);
    setEditingTeamId(team.id);
    setEditTeamDraft({ name: team.name, suburbName: team.suburbName });
    setMessage('');
    setError('');
  }

  function cancelEditingTeam(): void {
    setEditingTeamId(null);
    setEditTeamDraft({ name: '', suburbName: '' });
  }

  async function saveTeamEdit(event: FormEvent<HTMLFormElement>, team: Team): Promise<void> {
    event.preventDefault();
    const token = getStoredAuthToken();
    const trimmedName = editTeamDraft.name.trim();
    const trimmedSuburb = editTeamDraft.suburbName.trim();
    if (!token || trimmedName.length < 2 || trimmedSuburb.length < 2) {
      setError('Team name and suburb must each be at least 2 characters.');
      return;
    }
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await apiRequest<Team>(`/teams/${team.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmedName, suburbName: trimmedSuburb })
      }, token);
      setEditingTeamId(null);
      setEditTeamDraft({ name: '', suburbName: '' });
      setMessage('Team updated.');
      await refresh();
    } catch {
      setError('Team could not be updated. Check that both fields are valid and try again.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteTeam(team: Team): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/teams/${team.id}`, { method: 'DELETE' }, token);
      setConfirmDeleteTeamId(null);
      if (editingTeamId === team.id) cancelEditingTeam();
      setMessage('Team removed.');
      await refresh();
    } catch {
      setError('Team could not be removed. Teams cannot be removed after ballot confirmation.');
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
              return (
                <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft sm:p-6" key={competition.id}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code}</p>
                      <h3 className="mt-2 text-xl font-bold text-pitch-950">{competition.name}</h3>
                    </div>
                    <div className="shrink-0 rounded-xl bg-pitch-50 p-3 text-pitch-700"><UsersRound size={20} /></div>
                  </div>
                  <div className="mt-6 space-y-2.5">
                    {competition.teams.map((team) => {
                      const isEditing = editingTeamId === team.id;
                      const isConfirmingDelete = confirmDeleteTeamId === team.id;
                      const ballotConfirmed = competition.ballot?.status === 'CONFIRMED';

                      if (isEditing) {
                        return (
                          <form
                            className="space-y-2.5 rounded-xl border border-pitch-300 bg-pitch-50/40 p-3.5"
                            key={team.id}
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') cancelEditingTeam();
                            }}
                            onSubmit={(event) => void saveTeamEdit(event, team)}
                          >
                            <label className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                              Team name
                              <input
                                autoFocus
                                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800 outline-none focus:border-pitch-500 focus:ring-2 focus:ring-pitch-500/15"
                                maxLength={120}
                                minLength={2}
                                onChange={(event) => setEditTeamDraft((current) => ({ ...current, name: event.target.value }))}
                                placeholder="Team name"
                                required
                                value={editTeamDraft.name}
                              />
                            </label>
                            <label className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                              Representing suburb
                              <input
                                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800 outline-none focus:border-pitch-500 focus:ring-2 focus:ring-pitch-500/15"
                                maxLength={120}
                                minLength={2}
                                onChange={(event) => setEditTeamDraft((current) => ({ ...current, suburbName: event.target.value }))}
                                placeholder="Representing suburb"
                                required
                                value={editTeamDraft.suburbName}
                              />
                            </label>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-pitch-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-pitch-800 disabled:opacity-50 sm:flex-none"
                                disabled={saving || (editTeamDraft.name.trim() === team.name && editTeamDraft.suburbName.trim() === team.suburbName)}
                                type="submit"
                              >
                                <Check size={14} />Save changes
                              </button>
                              <button
                                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 sm:flex-none"
                                disabled={saving}
                                onClick={cancelEditingTeam}
                                type="button"
                              >
                                <X size={14} />Cancel
                              </button>
                            </div>
                          </form>
                        );
                      }

                      return (
                        <div className="rounded-xl border border-slate-100 px-3.5 py-3 transition hover:border-slate-200 sm:px-4" key={team.id}>
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-800">{team.name}</p>
                              <p className="truncate text-xs text-slate-400">{team.suburbName}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {!ballotConfirmed && (
                                <button
                                  aria-label={`Edit ${team.name}`}
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200/80 text-slate-500 transition hover:border-pitch-200 hover:bg-pitch-50 hover:text-pitch-700 disabled:opacity-50"
                                  disabled={saving}
                                  onClick={() => startEditingTeam(team)}
                                  title="Edit team"
                                  type="button"
                                >
                                  <Pencil size={15} />
                                </button>
                              )}
                              {!ballotConfirmed && (
                                <button
                                  aria-label={`Remove ${team.name}`}
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200/80 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                  disabled={saving}
                                  onClick={() => {
                                    setEditingTeamId(null);
                                    setConfirmDeleteTeamId(isConfirmingDelete ? null : team.id);
                                  }}
                                  title="Remove team"
                                  type="button"
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </div>
                          </div>
                          {isConfirmingDelete && !ballotConfirmed && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                              <p className="text-xs font-medium text-red-700">Remove this team?</p>
                              <div className="flex gap-2">
                                <button
                                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                  disabled={saving}
                                  onClick={() => setConfirmDeleteTeamId(null)}
                                  type="button"
                                >
                                  Cancel
                                </button>
                                <button
                                  className="inline-flex min-h-[34px] items-center rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                  disabled={saving}
                                  onClick={() => void deleteTeam(team)}
                                  type="button"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {competition.teams.length === 0 && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">No teams added yet.</p>}
                  </div>
                  {competition.teams.length < 4 && (
                    <form className="mt-5 border-t border-slate-100 pt-5" onSubmit={(event) => void addTeam(event, competition.id)}>
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Add participating team</p>
                      <input className="mt-3 min-h-[44px] w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-pitch-500" placeholder="Team name" value={draft.name} onChange={(event) => setTeamDrafts((current) => ({ ...current, [competition.id]: { ...draft, name: event.target.value } }))} required />
                      <input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-pitch-500" placeholder="Representing suburb" value={draft.suburbName} onChange={(event) => setTeamDrafts((current) => ({ ...current, [competition.id]: { ...draft, suburbName: event.target.value } }))} required />
                      <button className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800 disabled:opacity-60" disabled={saving} type="submit"><Plus size={15} />Add team</button>
                    </form>
                  )}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-400">
                    <span>{competition.teams.length}/4 teams configured</span>
                    <span>{competition.ballot?.status === 'CONFIRMED' ? 'Ballot confirmed' : 'Ballot not confirmed'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
