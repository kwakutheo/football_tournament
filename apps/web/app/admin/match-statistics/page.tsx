'use client';

import Link from 'next/link';
import { ArrowLeft, ChevronDown, Save, Trash2, Trophy, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken, StoredAuthUser } from '../../../lib/api-client';

type ResultStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

interface Player { id: string; fullName: string; }
interface Team { id: string; name: string; suburbName: string; }
interface Registration { status: 'ACTIVE' | 'INACTIVE'; player: Player; team: Team; }
interface MatchResult { id: string; homeGoals: number | null; awayGoals: number | null; status: ResultStatus; }
interface Fixture { id: string; matchNumber: number; phase: string; homeTeam: Team; awayTeam: Team; result: MatchResult | null; }
interface Competition { id: string; code: 'JUNIOR' | 'SENIOR'; name: string; fixtures: Fixture[]; }
interface Tournament { id: string; competitions: Competition[]; }
interface StatEntry {
  playerId: string;
  player: Player;
  teamId: string;
  appeared: boolean;
  minutesPlayed: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  saves: number;
  goalsConceded: number;
  cleanSheet: boolean;
}
interface StatsResponse { stats: StatEntry[]; motm: { playerId: string } | null; }
interface MatchRecord { fixture: Fixture; entries: StatEntry[]; motmPlayerId: string; reason: string; allowUnmatchedGoals: boolean; }
interface AddPlayerDraft { teamId: string; mode: 'ROSTER' | 'NEW'; playerId: string; fullName: string; isOutsideOtwetiri: boolean; }

function requestErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export default function MatchStatisticsPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [records, setRecords] = useState<Record<string, MatchRecord>>({});
  const [rostersByCompetition, setRostersByCompetition] = useState<Record<string, Registration[]>>({});
  const [addDrafts, setAddDrafts] = useState<Record<string, AddPlayerDraft>>({});
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);
  const [expandedResultIds, setExpandedResultIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const isSuperAdmin = Boolean(currentUser?.roles.includes('SUPER_ADMIN'));
  const isAdmin = Boolean(currentUser?.roles.some((role) => role === 'SUPER_ADMIN' || role === 'COMMITTEE_ADMIN'));

  async function refresh(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) { window.location.href = '/login'; return; }
    setLoading(true);
    try {
      const [authUser, tournaments] = await Promise.all([
        apiRequest<StoredAuthUser>('/auth/me', undefined, token),
        apiRequest<Tournament[]>('/tournaments', undefined, token)
      ]);
      setCurrentUser(authUser);
      window.localStorage.setItem('otwetiri_auth_user', JSON.stringify(authUser));
      const selectedTournamentId = getPreferredTournamentId(tournaments);
      if (!selectedTournamentId) { setTournament(null); return; }
      const detail = await apiRequest<Tournament>(`/tournaments/${selectedTournamentId}`, undefined, token);
      const nextRecords: Record<string, MatchRecord> = {};
      const nextRosters: Record<string, Registration[]> = {};
      const nextAddDrafts: Record<string, AddPlayerDraft> = {};
      const rosterEntries = await Promise.all(
        detail.competitions.map(async (competition) => [
          competition.id,
          await apiRequest<Registration[]>(`/competitions/${competition.id}/players`, undefined, token)
        ] as const)
      );
      rosterEntries.forEach(([competitionId, roster]) => {
        nextRosters[competitionId] = roster;
      });
      for (const competition of detail.competitions) {
        for (const fixture of competition.fixtures ?? []) {
          if (!fixture.result) continue;
          const saved = await apiRequest<StatsResponse>(`/results/${fixture.result.id}/player-stats`, undefined, token);
          nextRecords[fixture.result.id] = {
            fixture,
            entries: saved.stats,
            motmPlayerId: saved.motm?.playerId ?? '',
            reason: '',
            allowUnmatchedGoals: false
          };
          nextAddDrafts[fixture.result.id] = {
            teamId: fixture.homeTeam.id,
            mode: 'ROSTER',
            playerId: '',
            fullName: '',
            isOutsideOtwetiri: false
          };
        }
      }
      setTournament(detail);
      setRostersByCompetition(nextRosters);
      setRecords(nextRecords);
      setAddDrafts(nextAddDrafts);
    } catch {
      setError('Could not load match statistics. Confirm the API is running and sign in again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function updateEntry(resultId: string, playerId: string, field: keyof StatEntry, value: boolean | number): void {
    setRecords((current) => {
      const record = current[resultId];
      if (!record) return current;
      const clearingAppearance = field === 'appeared' && value === false;
      return {
        ...current,
        [resultId]: {
          ...record,
          motmPlayerId: clearingAppearance && record.motmPlayerId === playerId ? '' : record.motmPlayerId,
          entries: record.entries.map((entry) => {
            if (entry.playerId !== playerId) return entry;
            if (clearingAppearance) {
              return {
                ...entry,
                appeared: false,
                minutesPlayed: 0,
                goals: 0,
                assists: 0,
                saves: 0,
                goalsConceded: 0,
                cleanSheet: false
              };
            }
            return { ...entry, [field]: value };
          })
        }
      };
    });
  }

  function updateRecord(resultId: string, update: Partial<MatchRecord>): void {
    setRecords((current) => {
      const record = current[resultId];
      if (!record) return current;
      return { ...current, [resultId]: { ...record, ...update } };
    });
  }

  function updateAddDraft(resultId: string, update: Partial<AddPlayerDraft>): void {
    setAddDrafts((current) => {
      const existing = current[resultId];
      if (!existing) return current;
      return { ...current, [resultId]: { ...existing, ...update } };
    });
  }

  function appendEntryToMatch(resultId: string, player: Player, teamId: string): void {
    setRecords((current) => {
      const record = current[resultId];
      if (!record || record.entries.some((entry) => entry.playerId === player.id)) return current;
      const nextEntry: StatEntry = {
        playerId: player.id,
        player,
        teamId,
        appeared: true,
        minutesPlayed: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        saves: 0,
        goalsConceded: 0,
        cleanSheet: false
      };
      return { ...current, [resultId]: { ...record, entries: [...record.entries, nextEntry] } };
    });
    setExpandedResultIds((current) => ({ ...current, [resultId]: true }));
  }

  async function addPlayerToMatch(resultId: string, competitionId: string): Promise<void> {
    const token = getStoredAuthToken();
    const draft = addDrafts[resultId];
    const record = records[resultId];
    if (!token || !draft || !record || !isSuperAdmin) return;
    setMessage('');
    setError('');
    if (draft.mode === 'ROSTER') {
      const competitionRoster = rostersByCompetition[competitionId] ?? [];
      const registration = competitionRoster.find((item) => item.player.id === draft.playerId && item.team.id === draft.teamId);
      if (!registration) {
        setError('Select a player from the team roster first.');
        return;
      }
      appendEntryToMatch(resultId, registration.player, registration.team.id);
      updateAddDraft(resultId, { playerId: '' });
      setMessage(`${registration.player.fullName} added to the match list. Adjust stats or MOTM, enter a reason, and click Correct statistics to save.`);
      return;
    }
    const trimmedName = draft.fullName.trim().replace(/\s+/g, ' ');
    if (trimmedName.length < 2) {
      setError('Enter a player name (at least 2 characters).');
      return;
    }
    const normalizedInput = trimmedName.toLowerCase();
    const existingMatchEntry = record.entries.find(
      (entry) => entry.teamId === draft.teamId && entry.player.fullName.trim().replace(/\s+/g, ' ').toLowerCase() === normalizedInput
    );
    if (existingMatchEntry) {
      setError(`${existingMatchEntry.player.fullName} is already in this match's players list.`);
      return;
    }
    const existingTeamRegistration = (rostersByCompetition[competitionId] ?? []).find(
      (item) => item.status === 'ACTIVE' && item.team.id === draft.teamId && item.player.fullName.trim().replace(/\s+/g, ' ').toLowerCase() === normalizedInput
    );
    if (existingTeamRegistration) {
      appendEntryToMatch(resultId, existingTeamRegistration.player, existingTeamRegistration.team.id);
      updateAddDraft(resultId, { fullName: '', isOutsideOtwetiri: false });
      setMessage(`${existingTeamRegistration.player.fullName} was already on the team roster and has been added to the match list. Adjust stats or MOTM, enter a reason, and click Correct statistics to save.`);
      return;
    }
    setBusyId(resultId);
    try {
      const registration = await apiRequest<Registration>(`/teams/${draft.teamId}/players`, {
        method: 'POST',
        body: JSON.stringify({ fullName: trimmedName, isOutsideOtwetiri: draft.isOutsideOtwetiri })
      }, token);
      setRostersByCompetition((current) => ({
        ...current,
        [competitionId]: [...(current[competitionId] ?? []), registration].sort((left, right) => left.player.fullName.localeCompare(right.player.fullName))
      }));
      appendEntryToMatch(resultId, registration.player, registration.team.id);
      updateAddDraft(resultId, { fullName: '', isOutsideOtwetiri: false });
      setMessage(`${registration.player.fullName} registered and added to the match list. Adjust stats or MOTM, enter a reason, and click Correct statistics to save.`);
    } catch (requestError) {
      setError(requestErrorMessage(requestError, 'Could not register player. Check suburb and outside-player rules.'));
    } finally {
      setBusyId('');
    }
  }

  function removePlayerFromMatch(resultId: string, playerId: string): void {
    setRecords((current) => {
      const record = current[resultId];
      if (!record) return current;
      return {
        ...current,
        [resultId]: {
          ...record,
          entries: record.entries.filter((entry) => entry.playerId !== playerId),
          motmPlayerId: record.motmPlayerId === playerId ? '' : record.motmPlayerId
        }
      };
    });
  }

  function togglePlayersList(resultId: string): void {
    setExpandedResultIds((current) => ({ ...current, [resultId]: !current[resultId] }));
  }

  async function save(record: MatchRecord): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !record.fixture.result) return;
    const result = record.fixture.result;
    setBusyId(result.id);
    setMessage('');
    setError('');
    try {
      const payload = {
        entries: record.entries.map((entry) => ({
          playerId: entry.playerId,
          appeared: entry.appeared,
          minutesPlayed: entry.minutesPlayed,
          goals: entry.goals,
          assists: entry.assists,
          yellowCards: entry.yellowCards,
          redCards: entry.redCards,
          saves: entry.saves,
          goalsConceded: entry.goalsConceded,
          cleanSheet: entry.cleanSheet
        })),
        motmPlayerId: record.motmPlayerId || undefined
      };
      if (result.status === 'APPROVED') {
        await apiRequest(`/results/${result.id}/player-stats/correct`, {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            reason: record.reason,
            ...(isSuperAdmin ? { allowUnmatchedGoals: record.allowUnmatchedGoals } : {})
          })
        }, token);
        setMessage('Approved player statistics and MOTM updated with an audit trail (match result and league table unchanged).');
      } else {
        await apiRequest(`/results/${result.id}/player-stats`, { method: 'POST', body: JSON.stringify(payload) }, token);
        setMessage(record.motmPlayerId ? 'Player statistics and MOTM selection saved.' : 'Player statistics saved.');
      }
      await refresh();
    } catch (error) {
      setError(requestErrorMessage(error, 'Statistics could not be saved. Mark participants and ensure player goals match the full-time score.'));
    } finally {
      setBusyId('');
    }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading match statistics…</div>;
  if (!tournament) return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Create fixtures and results before recording player statistics.</div>;

  return (
    <div className="space-y-8">
      <section>
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/results"><ArrowLeft size={16} />Back to match results</Link>
        <p className="mt-6 text-sm font-semibold text-coral">Phase 6 · Match statistics</p>
        <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Record every participant and MOTM.</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">Saved lineup players are prefilled as participants, live events update their statistics, and minutes are calculated from starters and substitutions. Man of the Match is optional. Super Admins can also add, edit, or remove scorers and MOTM on approved matches without changing the match result or league table.</p>
      </section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      {tournament.competitions.map((competition) => (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft" key={competition.id}>
          <div className="border-b border-slate-100 pb-5"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code} competition</p><h3 className="mt-2 text-xl font-bold text-pitch-950">{competition.name}</h3></div>
          <div className="mt-5 space-y-6">
            {competition.fixtures.filter((fixture) => fixture.result).map((fixture) => {
              const result = fixture.result!;
              const record = records[result.id];
              if (!record) return null;
              const isApproved = result.status === 'APPROVED';
              const editable = isApproved ? isAdmin : (fixture.phase === 'FULL_TIME' && result.status !== 'SUBMITTED');
              const canSuperEditApproved = isApproved && isSuperAdmin;
              const playersExpanded = Boolean(expandedResultIds[result.id]);
              const playedCount = record.entries.filter((entry) => entry.appeared).length;
              const homeCount = record.entries.filter((entry) => entry.teamId === fixture.homeTeam.id).length;
              const awayCount = record.entries.filter((entry) => entry.teamId === fixture.awayTeam.id).length;
              const isPartialLineup = homeCount < 11 || awayCount < 11;
              const playersPanelId = `match-players-${result.id}`;
              const addDraft = addDrafts[result.id] ?? { teamId: fixture.homeTeam.id, mode: 'ROSTER' as const, playerId: '', fullName: '', isOutsideOtwetiri: false };
              const competitionRoster = rostersByCompetition[competition.id] ?? [];
              const existingMatchPlayerIds = new Set(record.entries.map((entry) => entry.playerId));
              const availableTeamRoster = competitionRoster.filter(
                (registration) => registration.status === 'ACTIVE' && registration.team.id === addDraft.teamId && !existingMatchPlayerIds.has(registration.player.id)
              );
              const numberFields: Array<keyof Pick<StatEntry, 'minutesPlayed' | 'goals' | 'assists' | 'yellowCards' | 'redCards' | 'saves' | 'goalsConceded'>> = ['minutesPlayed', 'goals', 'assists', 'yellowCards', 'redCards', 'saves', 'goalsConceded'];
              return (
                <div className="rounded-2xl border border-slate-200 p-4 sm:p-5" key={fixture.id}>
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-pitch-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-pitch-700">Match {fixture.matchNumber}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-500">{result.status.replaceAll('_', ' ')}</span>{isPartialLineup && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Partial lineup</span>}</div><p className="mt-4 text-sm font-bold text-pitch-950">{fixture.homeTeam.name} <span className="px-2 text-slate-300">vs</span> {fixture.awayTeam.name}</p><p className="mt-1 text-3xl font-bold text-pitch-950">{result.homeGoals} <span className="px-2 text-slate-300">—</span> {result.awayGoals}</p></div><Trophy className="text-coral" size={20} /></div>
                  {result.status === 'SUBMITTED' && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">This result is awaiting approval; player statistics cannot be changed until review is complete.</p>}
                  {!isApproved && fixture.phase !== 'FULL_TIME' && <p className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-700">Player statistics unlock after the match is marked full-time. Live events remain the source for in-match updates.</p>}
                  <button
                    aria-controls={playersPanelId}
                    aria-expanded={playersExpanded}
                    className="mt-5 flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-left text-sm font-semibold text-pitch-950 transition hover:border-pitch-200 hover:bg-pitch-50/60"
                    onClick={() => togglePlayersList(result.id)}
                    type="button"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span>{playersExpanded ? 'Hide players list' : 'Show players list'}</span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-500">
                        {record.entries.length} player{record.entries.length === 1 ? '' : 's'} · {playedCount} played{canSuperEditApproved && record.entries.length === 0 ? ' · click to add' : ''}
                      </span>
                    </span>
                    <ChevronDown className={`shrink-0 text-slate-500 transition-transform ${playersExpanded ? 'rotate-180' : ''}`} size={18} />
                  </button>
                  {playersExpanded && (
                    <div id={playersPanelId}>
                      {canSuperEditApproved && (
                        <div className="mt-4 space-y-3 rounded-xl border border-pitch-200 bg-pitch-50/50 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold uppercase tracking-[0.12em] text-pitch-800">Add player to approved match (Super Admin)</p>
                            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                              <button className={`rounded-md px-2.5 py-1 font-bold transition ${addDraft.mode === 'ROSTER' ? 'bg-pitch-900 text-white' : 'text-slate-500'}`} onClick={() => updateAddDraft(result.id, { mode: 'ROSTER' })} type="button">Team roster</button>
                              <button className={`rounded-md px-2.5 py-1 font-bold transition ${addDraft.mode === 'NEW' ? 'bg-coral text-pitch-950' : 'text-slate-500'}`} onClick={() => updateAddDraft(result.id, { mode: 'NEW' })} type="button">+ New player</button>
                            </div>
                          </div>
                          <div className="grid gap-2.5 sm:grid-cols-3">
                            <select className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-pitch-950" value={addDraft.teamId} onChange={(event) => updateAddDraft(result.id, { teamId: event.target.value, playerId: '' })}>
                              <option value={fixture.homeTeam.id}>{fixture.homeTeam.name}</option>
                              <option value={fixture.awayTeam.id}>{fixture.awayTeam.name}</option>
                            </select>
                            {addDraft.mode === 'ROSTER' ? (
                              <select className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-pitch-950" value={addDraft.playerId} onChange={(event) => updateAddDraft(result.id, { playerId: event.target.value })}>
                                <option value="">{availableTeamRoster.length === 0 ? 'No other registered players — use + New player' : 'Select player'}</option>
                                {availableTeamRoster.map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}
                              </select>
                            ) : (
                              <div className="space-y-1.5">
                                <input className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-pitch-950 outline-none focus:border-pitch-500" onChange={(event) => updateAddDraft(result.id, { fullName: event.target.value })} placeholder="New player full name" type="text" value={addDraft.fullName} />
                                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600"><input checked={addDraft.isOutsideOtwetiri} className="h-4 w-4 accent-pitch-800" onChange={(event) => updateAddDraft(result.id, { isOutsideOtwetiri: event.target.checked })} type="checkbox" />Outside Otwetiri</label>
                              </div>
                            )}
                            <button className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-pitch-900 px-3 py-2 text-xs font-semibold text-white hover:bg-pitch-800 disabled:opacity-50" disabled={busyId === result.id || (addDraft.mode === 'ROSTER' ? !addDraft.playerId : addDraft.fullName.trim().length < 2)} onClick={() => void addPlayerToMatch(result.id, competition.id)} type="button">
                              <UserPlus size={14} />{addDraft.mode === 'ROSTER' ? 'Add to match' : 'Register & add'}
                            </button>
                          </div>
                        </div>
                      )}
                      {record.entries.length === 0 ? (
                        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">No player statistics recorded for this match yet.</p>
                      ) : (
                        <>
                          <div className="mt-4 space-y-3 lg:hidden">
                            {record.entries.map((entry) => (
                              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5" key={entry.playerId}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-bold text-pitch-950">{entry.player.fullName}</p>
                                    <p className="truncate text-[11px] text-slate-400">{entry.teamId === fixture.homeTeam.id ? fixture.homeTeam.name : fixture.awayTeam.name}</p>
                                  </div>
                                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                                    <label className="inline-flex min-h-[36px] items-center gap-1.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.appeared} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'appeared', event.target.checked)} type="checkbox" />Played</label>
                                    <label className="inline-flex min-h-[36px] items-center gap-1.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.cleanSheet} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'cleanSheet', event.target.checked)} type="checkbox" />CS</label>
                                    {canSuperEditApproved && (
                                      <button aria-label={`Remove ${entry.player.fullName}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600" disabled={busyId === result.id} onClick={() => removePlayerFromMatch(result.id, entry.playerId)} type="button"><Trash2 size={15} /></button>
                                    )}
                                  </div>
                                </div>
                                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                                  {numberFields.map((field) => (
                                    <label className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400" key={field}>
                                      {field === 'minutesPlayed' ? 'Auto min' : field === 'yellowCards' ? 'YC' : field === 'redCards' ? 'RC' : field === 'goalsConceded' ? 'Conceded' : field}
                                      <input className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold normal-case tracking-normal text-pitch-950 read-only:bg-slate-100" disabled={!editable || (field === 'minutesPlayed' && !isApproved)} min="0" type="number" value={entry[field]} onChange={(event) => updateEntry(result.id, entry.playerId, field, Math.max(0, Math.floor(Number(event.target.value) || 0)))} />
                                    </label>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className="mt-4 hidden overflow-x-auto lg:block"><table className="w-full min-w-[980px] text-left text-xs"><thead className="text-[10px] uppercase tracking-[0.12em] text-slate-400"><tr><th className="sticky left-0 bg-white pb-3 pr-3">Player</th><th className="pb-3">Played</th>{numberFields.map((field) => <th className="pb-3" key={field}>{field === 'minutesPlayed' ? 'Auto min' : field === 'yellowCards' ? 'YC' : field === 'redCards' ? 'RC' : field === 'goalsConceded' ? 'Conceded' : field}</th>)}<th className="pb-3">Clean sheet</th>{canSuperEditApproved && <th className="pb-3 text-right">Remove</th>}</tr></thead><tbody>{record.entries.map((entry) => <tr className="border-t border-slate-100" key={entry.playerId}><td className="sticky left-0 bg-white py-2.5 pr-3 font-semibold text-pitch-950">{entry.player.fullName}<span className="ml-2 text-[10px] font-normal text-slate-400">{entry.teamId === fixture.homeTeam.id ? fixture.homeTeam.name : fixture.awayTeam.name}</span></td><td className="py-2.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.appeared} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'appeared', event.target.checked)} type="checkbox" /></td>{numberFields.map((field) => <td className="py-2.5 pr-2" key={field}><input className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-xs read-only:bg-slate-100" disabled={!editable || (field === 'minutesPlayed' && !isApproved)} min="0" type="number" value={entry[field]} onChange={(event) => updateEntry(result.id, entry.playerId, field, Math.max(0, Math.floor(Number(event.target.value) || 0)))} /></td>)}<td className="py-2.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.cleanSheet} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'cleanSheet', event.target.checked)} type="checkbox" /></td>{canSuperEditApproved && <td className="py-2.5 text-right"><button aria-label={`Remove ${entry.player.fullName}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600" disabled={busyId === result.id} onClick={() => removePlayerFromMatch(result.id, entry.playerId)} type="button"><Trash2 size={14} /></button></td>}</tr>)}</tbody></table></div>
                        </>
                      )}
                    </div>
                  )}
                  <div className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2"><label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Man of the Match (optional)<select className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700" disabled={!editable} value={record.motmPlayerId} onChange={(event) => updateRecord(result.id, { motmPlayerId: event.target.value })}><option value="">No MOTM selected</option>{record.entries.filter((entry) => entry.appeared).map((entry) => <option key={entry.playerId} value={entry.playerId}>{entry.player.fullName}</option>)}</select></label>{isApproved && <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Correction reason<input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case tracking-normal text-slate-700" disabled={!editable} value={record.reason} onChange={(event) => updateRecord(result.id, { reason: event.target.value })} placeholder="Explain the correction" /></label>}</div>
                  {canSuperEditApproved && (
                    <label className="mt-3 flex items-start gap-2.5 text-xs font-medium text-slate-600">
                      <input checked={record.allowUnmatchedGoals} className="mt-0.5 h-4 w-4 shrink-0 accent-pitch-800" onChange={(event) => updateRecord(result.id, { allowUnmatchedGoals: event.target.checked })} type="checkbox" />
                      <span>Allow player goals not to match the full-time score (keeps match result and league table unchanged)</span>
                    </label>
                  )}
                  <button className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto" disabled={!editable || busyId === result.id || (isApproved && !record.reason.trim())} onClick={() => void save(record)} type="button"><Save size={16} />{isApproved ? 'Correct statistics' : 'Save statistics'}</button>
                </div>
              );
            })}
            {competition.fixtures.every((fixture) => !fixture.result) && <p className="text-sm text-slate-400">Enter match results before recording player statistics.</p>}
          </div>
        </section>
      ))}
    </div>
  );
}
