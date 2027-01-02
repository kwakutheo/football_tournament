'use client';

import { Award, Pencil, Plus, Trash2, UserPlus, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken } from '../../../lib/api-client';

type CompetitionCode = 'JUNIOR' | 'SENIOR';
type RegistrationStatus = 'ACTIVE' | 'INACTIVE';
type AwardType = 'BEST_PLAYER' | 'GOAL_KING' | 'BEST_GOALKEEPER';

interface Team {
  id: string;
  name: string;
  suburbName: string;
}

interface Competition {
  id: string;
  name: string;
  code: CompetitionCode;
  teams: Team[];
}

interface Tournament {
  id: string;
  competitions: Competition[];
}

interface Player {
  id: string;
  fullName: string;
  isOutsideOtwetiri: boolean;
}

interface Registration {
  id: string;
  status: RegistrationStatus;
  player: Player;
  team: Team;
}

interface BulkPlayerRow {
  id: string;
  teamId: string;
  fullName: string;
  isOutsideOtwetiri: boolean;
}

interface PlayerEditForm {
  fullName: string;
  teamId: string;
  isOutsideOtwetiri: boolean;
}

interface PlayerStatistic {
  playerId: string;
  player: Player;
  appearances: number;
  minutesPlayed: number;
  goals: number;
  assists: number;
  saves: number;
  cleanSheets: number;
  motmCount: number;
}

interface Award {
  id: string;
  awardType: AwardType;
  decisionReason: string;
  player: Player;
}

const awardLabels: Record<AwardType, string> = {
  BEST_PLAYER: 'Best player',
  GOAL_KING: 'Goal king',
  BEST_GOALKEEPER: 'Best goalkeeper'
};

function normalizePlayerName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export default function PlayersPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState('');
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [statistics, setStatistics] = useState<PlayerStatistic[]>([]);
  const [awards, setAwards] = useState<Award[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [editingRegistrationId, setEditingRegistrationId] = useState('');
  const [editPlayer, setEditPlayer] = useState<PlayerEditForm>({ fullName: '', teamId: '', isOutsideOtwetiri: false });
  const bulkRowId = useRef(0);
  const createBulkRow = (): BulkPlayerRow => ({
    id: `bulk-player-${bulkRowId.current++}`,
    teamId: '',
    fullName: '',
    isOutsideOtwetiri: false
  });
  const [bulkRows, setBulkRows] = useState<BulkPlayerRow[]>(() => [createBulkRow()]);
  const [existingPlayerId, setExistingPlayerId] = useState('');
  const [awardType, setAwardType] = useState<AwardType>('BEST_PLAYER');
  const [awardPlayerId, setAwardPlayerId] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const selectedCompetition = tournament?.competitions.find((competition) => competition.id === selectedCompetitionId) ?? null;
  const allPlayers = useMemo(() => {
    const players = new Map<string, Player>();
    registrations.forEach((registration) => players.set(registration.player.id, registration.player));
    return [...players.values()].sort((left, right) => left.fullName.localeCompare(right.fullName));
  }, [registrations]);
  const registeredPlayerIdsForTeam = useMemo(
    () => new Set(registrations.filter((registration) => registration.team.id === selectedTeamId).map((registration) => registration.player.id)),
    [registrations, selectedTeamId]
  );

  async function loadCompetition(competitionId: string, token: string): Promise<void> {
    const [nextRegistrations, nextStatistics, nextAwards] = await Promise.all([
      apiRequest<Registration[]>(`/competitions/${competitionId}/players`, undefined, token),
      apiRequest<PlayerStatistic[]>(`/competitions/${competitionId}/player-statistics`, undefined, token),
      apiRequest<Award[]>(`/competitions/${competitionId}/awards`, undefined, token)
    ]);
    setRegistrations(nextRegistrations);
    setStatistics(nextStatistics);
    setAwards(nextAwards);
    setAwardPlayerId(nextStatistics[0]?.playerId ?? nextRegistrations[0]?.player.id ?? '');
    setSelectedTeamId((current) => current && selectedCompetition?.teams.some((team) => team.id === current) ? current : selectedCompetition?.teams[0]?.id ?? '');
  }

  async function refresh(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) {
      window.location.href = '/login';
      return;
    }
    setLoading(true);
    try {
      const tournaments = await apiRequest<Tournament[]>('/tournaments', undefined, token);
      const selectedTournamentId = getPreferredTournamentId(tournaments);
      if (!selectedTournamentId) {
        setTournament(null);
        return;
      }
      const detail = await apiRequest<Tournament>(`/tournaments/${selectedTournamentId}`, undefined, token);
      setTournament(detail);
      const competitionId = selectedCompetitionId || detail.competitions[0]?.id || '';
      setSelectedCompetitionId(competitionId);
      if (competitionId) await loadCompetition(competitionId, token);
    } catch {
      setError('Could not load player records. Confirm the API is running and sign in again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function changeCompetition(competitionId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setSelectedCompetitionId(competitionId);
    setSelectedTeamId('');
    setEditingRegistrationId('');
    setBulkRows([createBulkRow()]);
    setMessage('');
    setError('');
    try {
      await loadCompetition(competitionId, token);
    } catch {
      setError('Could not load this competition’s player records.');
    }
  }

  function updateBulkRow(rowId: string, changes: Partial<Omit<BulkPlayerRow, 'id'>>): void {
    setBulkRows((current) => current.map((row) => row.id === rowId ? { ...row, ...changes } : row));
  }

  function addBulkRow(): void {
    setBulkRows((current) => [...current, createBulkRow()]);
  }

  function removeBulkRow(rowId: string): void {
    setBulkRows((current) => current.length === 1 ? current : current.filter((row) => row.id !== rowId));
  }

  async function bulkCreatePlayers(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedCompetitionId) return;
    const incompleteIndex = bulkRows.findIndex((row) => !row.teamId || !row.fullName.trim());
    if (incompleteIndex >= 0) {
      setError(`Complete player ${incompleteIndex + 1} before submitting the list.`);
      setMessage('');
      return;
    }
    const duplicateNames = new Set<string>();
    for (const [index, row] of bulkRows.entries()) {
      const normalizedName = normalizePlayerName(row.fullName);
      if (duplicateNames.has(normalizedName)) {
        setError(`Player ${index + 1} has a duplicate name in this list.`);
        setMessage('');
        return;
      }
      duplicateNames.add(normalizedName);
    }
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/competitions/${selectedCompetitionId}/players/bulk`, {
        method: 'POST',
        body: JSON.stringify({
          players: bulkRows.map((row) => ({
            teamId: row.teamId,
            fullName: row.fullName.trim().replace(/\s+/g, ' '),
            isOutsideOtwetiri: row.isOutsideOtwetiri
          }))
        })
      }, token);
      setBulkRows([createBulkRow()]);
      setMessage(`${bulkRows.length} player${bulkRows.length === 1 ? '' : 's'} registered successfully.`);
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The players could not be registered. Check the suburb and outside-player limit.');
    } finally {
      setBusy(false);
    }
  }

  async function registerExisting(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedTeamId || !existingPlayerId) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/teams/${selectedTeamId}/player-registrations`, {
        method: 'POST',
        body: JSON.stringify({ playerId: existingPlayerId })
      }, token);
      setExistingPlayerId('');
      setMessage('Existing player registered in this competition.');
      await refresh();
    } catch {
      setError('This player could not be added. A player may only represent one suburb.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleRegistration(registration: Registration): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setBusy(true);
    try {
      await apiRequest(`/player-registrations/${registration.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: registration.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })
      }, token);
      setMessage(registration.status === 'ACTIVE' ? 'Player registration deactivated.' : 'Player registration reactivated.');
      await refresh();
    } catch {
      setError('The registration status could not be changed.');
    } finally {
      setBusy(false);
    }
  }

  function startEditing(registration: Registration): void {
    setEditingRegistrationId(registration.id);
    setEditPlayer({
      fullName: registration.player.fullName,
      teamId: registration.team.id,
      isOutsideOtwetiri: registration.player.isOutsideOtwetiri
    });
    setMessage('');
    setError('');
  }

  function cancelEditing(): void {
    setEditingRegistrationId('');
    setEditPlayer({ fullName: '', teamId: '', isOutsideOtwetiri: false });
  }

  async function savePlayerEdit(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !editingRegistrationId || !editPlayer.teamId || !editPlayer.fullName.trim()) {
      setError('Enter the player name and select a team before saving.');
      return;
    }
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/player-registrations/${editingRegistrationId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editPlayer.fullName.trim().replace(/\s+/g, ' '),
          teamId: editPlayer.teamId,
          isOutsideOtwetiri: editPlayer.isOutsideOtwetiri
        })
      }, token);
      cancelEditing();
      setMessage('Player details updated successfully.');
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The player details could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  async function decideAward(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedCompetitionId || !awardPlayerId || !decisionReason.trim()) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/competitions/${selectedCompetitionId}/awards`, {
        method: 'POST',
        body: JSON.stringify({ playerId: awardPlayerId, awardType, decisionReason: decisionReason.trim() })
      }, token);
      setDecisionReason('');
      setMessage(`${awardLabels[awardType]} decision saved by committee.`);
      await refresh();
    } catch {
      setError('The award decision could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading player workspace…</div>;
  if (!tournament) return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Create a tournament and teams before registering players.</div>;

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm font-semibold text-coral">Phase 6 · Player records</p>
        <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Players, match statistics and awards.</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">Register each player to a Junior or Senior team, record confirmed competition statistics, and keep award decisions under committee control.</p>
      </section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {tournament.competitions.map((competition) => <button className={`rounded-xl px-4 py-2.5 text-sm font-bold ${competition.id === selectedCompetitionId ? 'bg-pitch-900 text-white' : 'border border-slate-200 bg-white text-pitch-900'}`} key={competition.id} onClick={() => void changeCompetition(competition.id)} type="button">{competition.code} division</button>)}
      </div>
      {selectedCompetition && <>
        <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-5"><UsersRound className="text-coral" size={20} /><div><h3 className="font-bold text-pitch-950">Register players in bulk</h3><p className="mt-1 text-xs text-slate-500">Add as many players as needed, then submit the complete list once. Maximum three outside-Otwetiri players per team.</p></div></div>
            <div className="mt-5 space-y-3">
              {bulkRows.map((row, index) => <div className="rounded-xl border border-slate-200 p-4" key={row.id}>
                <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Player {index + 1}</p>{bulkRows.length > 1 && <button aria-label={`Remove player ${index + 1}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50" disabled={busy} onClick={() => removeBulkRow(row.id)} type="button"><Trash2 size={14} />Remove</button>}</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Team<select className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700" value={row.teamId} onChange={(event) => updateBulkRow(row.id, { teamId: event.target.value })}><option value="">Select team</option>{selectedCompetition.teams.map((team) => <option key={team.id} value={team.id}>{team.name} · {team.suburbName}</option>)}</select></label>
                  <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Player full name<input className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case tracking-normal text-slate-700" value={row.fullName} onChange={(event) => updateBulkRow(row.id, { fullName: event.target.value })} placeholder="e.g. Kwame Mensah" /></label>
                </div>
                <label className="mt-3 flex items-center gap-3 text-sm font-medium text-slate-600"><input checked={row.isOutsideOtwetiri} onChange={(event) => updateBulkRow(row.id, { isOutsideOtwetiri: event.target.checked })} type="checkbox" />Player is from outside Otwetiri</label>
              </div>)}
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <button className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-pitch-900 disabled:opacity-50" disabled={busy} onClick={addBulkRow} type="button"><Plus size={16} />Add another player</button>
              <button className="inline-flex items-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => void bulkCreatePlayers()} type="button"><UsersRound size={16} />Submit {bulkRows.length} player{bulkRows.length === 1 ? '' : 's'}</button>
            </div>
            <p className="mt-3 text-xs text-slate-400">All rows are checked before anything is saved. You can return later and submit another list.</p>
            <div className="my-6 border-t border-slate-100" />
            <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Team for an existing player<select className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700" value={selectedTeamId} onChange={(event) => setSelectedTeamId(event.target.value)}><option value="">Select team</option>{selectedCompetition.teams.map((team) => <option key={team.id} value={team.id}>{team.name} · {team.suburbName}</option>)}</select></label>
            <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Register an existing player in this division<select className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700" value={existingPlayerId} onChange={(event) => setExistingPlayerId(event.target.value)}><option value="">Select existing player</option>{allPlayers.filter((player) => !registeredPlayerIdsForTeam.has(player.id)).map((player) => <option key={player.id} value={player.id}>{player.fullName}</option>)}</select></label>
            <button className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-pitch-900 disabled:opacity-50" disabled={busy || !selectedTeamId || !existingPlayerId} onClick={() => void registerExisting()} type="button"><UserPlus size={16} />Add existing player</button>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Eligibility rules</p><h3 className="mt-2 text-xl font-bold text-pitch-950">Registration safeguards</h3><ul className="mt-5 space-y-3 text-sm leading-6 text-slate-500"><li>• A player cannot represent two different suburbs.</li><li>• A Junior player may also play Senior for the same suburb.</li><li>• Outside-player limits are separate for Junior and Senior teams.</li><li>• Deactivation preserves the player’s historical match record.</li></ul></div>
        </section>
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft sm:p-6">
          <div className="flex items-end justify-between gap-4 border-b border-slate-100 pb-4 sm:pb-5">
            <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{selectedCompetition.code} roster</p><h3 className="mt-2 text-xl font-bold text-pitch-950">Registered players</h3></div>
            <span className="shrink-0 text-sm text-slate-400">{registrations.length} registration{registrations.length === 1 ? '' : 's'}</span>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {selectedCompetition.teams.map((team) => {
              const teamRegistrations = registrations.filter((registration) => registration.team.id === team.id);
              return (
                <div className="min-w-0 rounded-xl border border-slate-200 p-4" key={team.id}>
                  <p className="font-bold text-pitch-950">{team.name}</p>
                  <p className="mt-1 text-xs text-slate-400">{team.suburbName}</p>
                  <div className="mt-4 space-y-2">
                    {teamRegistrations.map((registration) => editingRegistrationId === registration.id ? (
                      <div className="space-y-3 rounded-lg border border-pitch-100 bg-pitch-50/40 p-3" key={registration.id}>
                        <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Player name<input className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-pitch-950" value={editPlayer.fullName} onChange={(event) => setEditPlayer((current) => ({ ...current, fullName: event.target.value }))} /></label>
                        <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Team<select className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-pitch-950" value={editPlayer.teamId} onChange={(event) => setEditPlayer((current) => ({ ...current, teamId: event.target.value }))}>{selectedCompetition.teams.map((option) => <option key={option.id} value={option.id}>{option.name} · {option.suburbName}</option>)}</select></label>
                        <label className="flex items-center gap-2 text-xs font-medium text-slate-600"><input checked={editPlayer.isOutsideOtwetiri} onChange={(event) => setEditPlayer((current) => ({ ...current, isOutsideOtwetiri: event.target.checked }))} type="checkbox" />Player is from outside Otwetiri</label>
                        <div className="flex flex-wrap gap-2">
                          <button className="rounded-lg bg-pitch-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50" disabled={busy} onClick={() => void savePlayerEdit()} type="button">Save changes</button>
                          <button className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-pitch-900 disabled:opacity-50" disabled={busy} onClick={cancelEditing} type="button">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5" key={registration.id}>
                        <div className="min-w-0 flex-1"><p className={`truncate text-sm font-semibold ${registration.status === 'INACTIVE' ? 'text-slate-400 line-through' : 'text-pitch-950'}`}>{registration.player.fullName}</p><p className="truncate text-[11px] text-slate-400">{registration.player.isOutsideOtwetiri ? 'Outside Otwetiri' : 'Otwetiri player'} · {registration.status.toLowerCase()}</p></div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button aria-label={`Edit ${registration.player.fullName}`} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-bold text-pitch-700 hover:bg-pitch-100" disabled={busy} onClick={() => startEditing(registration)} type="button"><Pencil size={14} />Edit</button>
                          <button className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-xs font-bold text-pitch-700 hover:bg-pitch-50" disabled={busy} onClick={() => void toggleRegistration(registration)} type="button">{registration.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</button>
                        </div>
                      </div>
                    ))}
                    {teamRegistrations.length === 0 && <p className="text-sm text-slate-400">No players registered yet.</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft sm:p-6">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4 sm:pb-5"><Award className="shrink-0 text-coral" size={20} /><div className="min-w-0"><h3 className="font-bold text-pitch-950">Confirmed player statistics</h3><p className="mt-1 text-xs text-slate-500">Includes approved results; confirmed MOTM awards count when selected.</p></div></div>
            {statistics.length === 0 ? (
              <p className="py-5 text-sm text-slate-400">No confirmed statistics yet.</p>
            ) : (
              <>
                <div className="mt-4 divide-y divide-slate-100 md:hidden">
                  {statistics.map((stat) => (
                    <div className="py-3" key={stat.playerId}>
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate font-bold text-pitch-950">{stat.player.fullName}</p>
                        <span className="shrink-0 rounded-lg bg-pitch-50 px-2.5 py-1 text-xs font-bold text-pitch-900">{stat.goals} G</span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500">
                        Apps {stat.appearances} · Min {stat.minutesPlayed} · Assists {stat.assists} · MOTM {stat.motmCount}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead className="text-[10px] uppercase tracking-[0.15em] text-slate-400"><tr><th className="sticky left-0 bg-white pb-3 pr-3">Player</th><th className="pb-3">Apps</th><th className="pb-3">Min</th><th className="pb-3">Goals</th><th className="pb-3">Assists</th><th className="pb-3">MOTM</th></tr></thead>
                    <tbody>{statistics.map((stat) => <tr className="border-t border-slate-100" key={stat.playerId}><td className="sticky left-0 bg-white py-3 pr-3 font-semibold text-pitch-950">{stat.player.fullName}</td><td className="py-3 text-slate-500">{stat.appearances}</td><td className="py-3 text-slate-500">{stat.minutesPlayed}</td><td className="py-3 font-bold text-pitch-950">{stat.goals}</td><td className="py-3 text-slate-500">{stat.assists}</td><td className="py-3 text-slate-500">{stat.motmCount}</td></tr>)}</tbody>
                  </table>
                </div>
              </>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">Committee decision</p><h3 className="mt-2 text-xl font-bold text-pitch-950">Tournament awards</h3><p className="mt-2 text-sm leading-6 text-slate-500">Statistics inform the committee; they never automatically decide the winners.</p><div className="mt-5 space-y-3"><select className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-700" value={awardType} onChange={(event) => setAwardType(event.target.value as AwardType)}>{Object.entries(awardLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><select className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-700" value={awardPlayerId} onChange={(event) => setAwardPlayerId(event.target.value)}><option value="">Select player</option>{allPlayers.map((player) => <option key={player.id} value={player.id}>{player.fullName}</option>)}</select><textarea className="min-h-24 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-700" placeholder="Committee decision reason" value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} /><button className="rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy || !awardPlayerId || !decisionReason.trim()} onClick={() => void decideAward()} type="button">Save award decision</button></div><div className="mt-6 space-y-2 border-t border-slate-100 pt-5">{awards.map((award) => <div className="rounded-lg bg-slate-50 px-3 py-2.5" key={award.id}><p className="text-sm font-bold text-pitch-950">{awardLabels[award.awardType]} · {award.player.fullName}</p><p className="mt-1 text-xs text-slate-500">{award.decisionReason}</p></div>)}{awards.length === 0 && <p className="text-sm text-slate-400">No committee awards decided yet.</p>}</div></div>
        </section>
      </>}
    </div>
  );
}
