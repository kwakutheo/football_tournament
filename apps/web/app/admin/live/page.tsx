'use client';

import Link from 'next/link';
import { Activity, ArrowLeft, Play, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken, getStoredAuthUser, StoredAuthUser } from '../../../lib/api-client';

type LineupRole = 'STARTER' | 'SUBSTITUTE';
type EventType = 'GOAL' | 'PENALTY_SCORED' | 'PENALTY_MISSED' | 'GOALKEEPER_SAVE' | 'SUBSTITUTION' | 'YELLOW_CARD' | 'RED_CARD' | 'INJURY';

interface Team { id: string; name: string; suburbName: string; }
interface Fixture { id: string; competitionId: string; matchNumber: number; status: string; homeTeam: Team; awayTeam: Team; result: { homeGoals: number | null; awayGoals: number | null; status: string } | null; }
interface Competition { id: string; code: string; fixtures: Fixture[]; }
interface Tournament { id: string; name: string; seasonLabel?: string | null; status?: string; competitions: Competition[]; }
interface Registration { status: 'ACTIVE' | 'INACTIVE'; player: { id: string; fullName: string }; team: Team; }
interface Lineup { id: string; playerId: string; teamId: string; role: LineupRole; isCaptain: boolean; isGoalkeeper: boolean; shirtNumber: number | null; player: { id: string; fullName: string }; team: Team; }
interface Event { id: string; type: EventType; minute: number; addedTime: number | null; notes: string | null; team: Team; player: { id: string; fullName: string } | null; relatedPlayer: { id: string; fullName: string } | null; }
interface Matchday { id: string; status: string; homeTeam: Team; awayTeam: Team; result: Fixture['result']; lineups: Lineup[]; events: Event[]; }
interface LineupDraft { playerId: string; teamId: string; role: LineupRole; isCaptain: boolean; isGoalkeeper: boolean; shirtNumber?: number; }

const eventTypes: Array<{ value: EventType; label: string }> = [
  { value: 'GOAL', label: 'Goal' },
  { value: 'PENALTY_SCORED', label: 'Penalty scored' },
  { value: 'PENALTY_MISSED', label: 'Penalty missed' },
  { value: 'GOALKEEPER_SAVE', label: 'Goalkeeper save' },
  { value: 'SUBSTITUTION', label: 'Substitution' },
  { value: 'YELLOW_CARD', label: 'Yellow card' },
  { value: 'RED_CARD', label: 'Red card' },
  { value: 'INJURY', label: 'Injury' }
];

const eventLabels = Object.fromEntries(eventTypes.map((event) => [event.value, event.label])) as Record<EventType, string>;

function canManageMatchday(roles: string[]): boolean {
  return roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN', 'RESULT_RECORDER'].includes(role));
}

export default function LiveMatchdayPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [selectedFixtureId, setSelectedFixtureId] = useState('');
  const [matchday, setMatchday] = useState<Matchday | null>(null);
  const [roster, setRoster] = useState<Registration[]>([]);
  const [lineupDraft, setLineupDraft] = useState<Record<string, LineupDraft>>({});
  const [eventDraft, setEventDraft] = useState({ type: 'GOAL' as EventType, teamId: '', playerId: '', relatedPlayerId: '', minute: '1', addedTime: '', notes: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);

  const canManageMatch = canManageMatchday(currentUser?.roles ?? []);
  const fixtures = useMemo(() => tournament?.competitions.flatMap((competition) => competition.fixtures.map((fixture) => ({ ...fixture, code: competition.code }))) ?? [], [tournament]);
  const selectedFixture = fixtures.find((fixture) => fixture.id === selectedFixtureId);
  const teamPlayers = (teamId: string) => roster.filter((registration) => registration.status === 'ACTIVE' && registration.team.id === teamId);
  const selectedTeamPlayers = teamPlayers(eventDraft.teamId).filter((registration) => lineupDraft[registration.player.id]);
  const eventPlayers = eventDraft.type === 'GOALKEEPER_SAVE'
    ? selectedTeamPlayers.filter((registration) => lineupDraft[registration.player.id]?.isGoalkeeper)
    : eventDraft.type === 'SUBSTITUTION'
      ? selectedTeamPlayers.filter((registration) => lineupDraft[registration.player.id]?.role === 'SUBSTITUTE')
      : selectedTeamPlayers;

  async function loadFixture(fixtureId: string, token: string, fixtureOverride?: Fixture): Promise<void> {
    const fixture = fixtureOverride ?? fixtures.find((item) => item.id === fixtureId);
    if (!fixture) return;
    const [detail, players] = await Promise.all([
      apiRequest<Matchday>(`/fixtures/${fixtureId}/matchday`, undefined, token),
      apiRequest<Registration[]>(`/competitions/${fixture.competitionId}/players`, undefined, token)
    ]);
    const nextDraft: Record<string, LineupDraft> = {};
    detail.lineups.forEach((lineup) => { nextDraft[lineup.playerId] = { playerId: lineup.playerId, teamId: lineup.teamId, role: lineup.role, isCaptain: lineup.isCaptain, isGoalkeeper: lineup.isGoalkeeper, shirtNumber: lineup.shirtNumber ?? undefined }; });
    setMatchday(detail);
    setRoster(players);
    setLineupDraft(nextDraft);
    setEventDraft((current) => ({ ...current, teamId: detail.homeTeam.id, playerId: '', relatedPlayerId: '' }));
  }

  async function refresh(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) { window.location.href = '/login'; return; }
    try {
      const authUser = await apiRequest<StoredAuthUser>('/auth/me', undefined, token);
      setCurrentUser(authUser);
      window.localStorage.setItem('otwetiri_auth_user', JSON.stringify(authUser));
      const tournaments = await apiRequest<Tournament[]>('/matchday/tournaments', undefined, token);
      const selectedTournamentId = getPreferredTournamentId(tournaments);
      const detail = tournaments.find((item) => item.id === selectedTournamentId);
      if (!detail) { setTournament(null); return; }
      setTournament(detail);
      const firstFixture = selectedFixtureId || detail.competitions[0]?.fixtures[0]?.id || '';
      setSelectedFixtureId(firstFixture);
      const fixture = detail.competitions.flatMap((competition) => competition.fixtures).find((item) => item.id === firstFixture);
      if (firstFixture && fixture) await loadFixture(firstFixture, token, fixture);
    } catch { setError('The matchday console could not load.'); } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  function togglePlayer(registration: Registration): void {
    setLineupDraft((current) => {
      if (current[registration.player.id]) {
        const next = { ...current };
        delete next[registration.player.id];
        return next;
      }
      return { ...current, [registration.player.id]: { playerId: registration.player.id, teamId: registration.team.id, role: 'STARTER', isCaptain: false, isGoalkeeper: false } };
    });
  }

  async function saveLineup(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch) return;
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/lineup`, { method: 'POST', body: JSON.stringify({ entries: Object.values(lineupDraft) }) }, token);
      setMessage('Match-day lineup saved.');
      await loadFixture(selectedFixtureId, token);
    } catch { setError('Lineup could not be saved. Check active registrations and captain selections.'); } finally { setBusy(false); }
  }

  async function startMatch(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch) return;
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/start`, { method: 'POST' }, token);
      setMessage('Match started. Live events can now be recorded.');
      await refresh();
    } catch { setError('The match could not be started. Save the lineup first.'); } finally { setBusy(false); }
  }

  async function addEvent(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId) return;
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/events`, { method: 'POST', body: JSON.stringify({ ...eventDraft, minute: Number(eventDraft.minute), addedTime: eventDraft.addedTime ? Number(eventDraft.addedTime) : undefined, relatedPlayerId: eventDraft.relatedPlayerId || undefined, notes: eventDraft.notes || undefined }) }, token);
      setMessage('Live event recorded and player statistics updated.');
      await loadFixture(selectedFixtureId, token);
      setEventDraft((current) => ({ ...current, playerId: '', relatedPlayerId: '', notes: '' }));
    } catch { setError('Event could not be recorded. Make sure the player is in the selected lineup and is marked as a goalkeeper for saves.'); } finally { setBusy(false); }
  }

  async function removeEvent(eventId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canManageMatch) return;
    setBusy(true);
    try { await apiRequest(`/match-events/${eventId}`, { method: 'DELETE' }, token); await loadFixture(selectedFixtureId, token); setMessage('Event removed and score/statistics recalculated.'); } catch { setError('The event could not be removed.'); } finally { setBusy(false); }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading matchday console…</div>;
  if (!tournament || fixtures.length === 0) return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Generate fixtures before opening the matchday console.</div>;

  return (
    <div className="space-y-6">
      <section><Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/fixtures"><ArrowLeft size={16} />Back to fixtures</Link><p className="mt-6 text-sm font-semibold text-coral">Matchday operations</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Lineups and live events.</h2><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">Use this field-friendly console to save the match-day squad, start the match, and record goals, assists, cards, substitutions, goalkeeper saves, penalties, and injuries.</p></section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      {!canManageMatch && <p className="rounded-xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700">Live reporter mode: you can submit field events, but lineups, match start, and corrections are controlled by match officials.</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"><label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Select fixture<select className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 text-sm font-semibold text-pitch-950" value={selectedFixtureId} onChange={(event) => { const id = event.target.value; setSelectedFixtureId(id); const token = getStoredAuthToken(); if (token) void loadFixture(id, token); }}>{fixtures.map((fixture) => <option key={fixture.id} value={fixture.id}>{fixture.code} · Match {fixture.matchNumber} · {fixture.homeTeam.name} vs {fixture.awayTeam.name}</option>)}</select></label></section>
      {matchday && selectedFixture && <>
        <section className="rounded-2xl bg-pitch-900 p-5 text-white shadow-soft sm:p-7"><div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-coral">{selectedFixture.code} · Match {selectedFixture.matchNumber} · {matchday.status.replaceAll('_', ' ')}</p><div className="mt-4 flex items-center gap-3 text-xl font-bold sm:text-3xl"><span>{matchday.homeTeam.name}</span><span className="text-white/40">{matchday.result?.homeGoals ?? 0} — {matchday.result?.awayGoals ?? 0}</span><span>{matchday.awayTeam.name}</span></div></div><Activity className="text-coral" size={28} /></div>{canManageMatch && <div className="mt-5 flex flex-wrap gap-3"><button className="inline-flex items-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 disabled:opacity-50" disabled={busy || matchday.status === 'IN_PROGRESS' || matchday.status === 'COMPLETED'} onClick={() => void saveLineup()} type="button"><Save size={16} />Save lineup</button><button className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40" disabled={busy || matchday.status === 'IN_PROGRESS' || matchday.status === 'COMPLETED'} onClick={() => void startMatch()} type="button"><Play size={16} />Start match</button></div>}</section>
        <section className="grid gap-6 lg:grid-cols-2">{[matchday.homeTeam, matchday.awayTeam].map((team) => <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft" key={team.id}><div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">{team.suburbName}</p><h3 className="mt-1 text-xl font-bold text-pitch-950">{team.name}</h3></div><span className="text-xs text-slate-400">{teamPlayers(team.id).filter((item) => lineupDraft[item.player.id]).length} selected</span></div><div className="mt-4 space-y-2">{teamPlayers(team.id).map((registration) => { const entry = lineupDraft[registration.player.id]; return <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3" key={registration.player.id}><input checked={Boolean(entry)} disabled={!canManageMatch || matchday.status === 'IN_PROGRESS' || matchday.status === 'COMPLETED'} onChange={() => togglePlayer(registration)} type="checkbox" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-pitch-950">{registration.player.fullName}</p>{entry && <div className="mt-2 flex flex-wrap gap-2"><select className="rounded-lg border border-slate-200 px-2 py-1 text-xs" disabled={!canManageMatch || matchday.status === 'IN_PROGRESS'} value={entry.role} onChange={(event) => setLineupDraft((current) => ({ ...current, [registration.player.id]: { ...entry, role: event.target.value as LineupRole } }))}><option value="STARTER">Starter</option><option value="SUBSTITUTE">Substitute</option></select><label className="flex items-center gap-1 text-xs text-slate-500"><input checked={entry.isCaptain} disabled={!canManageMatch || matchday.status === 'IN_PROGRESS'} onChange={(event) => setLineupDraft((current) => ({ ...current, [registration.player.id]: { ...entry, isCaptain: event.target.checked } }))} type="checkbox" />Captain</label><label className="flex items-center gap-1 text-xs text-slate-500"><input checked={entry.isGoalkeeper} disabled={!canManageMatch || matchday.status === 'IN_PROGRESS'} onChange={(event) => setLineupDraft((current) => ({ ...current, [registration.player.id]: { ...entry, isGoalkeeper: event.target.checked } }))} type="checkbox" />Goalkeeper</label></div>}</div></div>; })}{teamPlayers(team.id).length === 0 && <p className="text-sm text-slate-400">No active players registered.</p>}</div></div>)}</section>
        {matchday.status === 'IN_PROGRESS' && <section className="rounded-2xl border border-coral/40 bg-white p-5 shadow-soft"><div className="flex items-center gap-3"><Activity className="text-coral" size={20} /><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Live event entry</p><h3 className="mt-1 text-xl font-bold text-pitch-950">Record what happens on the field.</h3></div></div><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><select className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" value={eventDraft.type} onChange={(event) => setEventDraft({ ...eventDraft, type: event.target.value as EventType, playerId: '', relatedPlayerId: '' })}>{eventTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select><select className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" value={eventDraft.teamId} onChange={(event) => setEventDraft({ ...eventDraft, teamId: event.target.value, playerId: '', relatedPlayerId: '' })}><option value="">Select team</option><option value={matchday.homeTeam.id}>{matchday.homeTeam.name}</option><option value={matchday.awayTeam.id}>{matchday.awayTeam.name}</option></select><input className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" min="0" max="130" placeholder="Minute" type="number" value={eventDraft.minute} onChange={(event) => setEventDraft({ ...eventDraft, minute: event.target.value })} /><select className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" value={eventDraft.playerId} onChange={(event) => setEventDraft({ ...eventDraft, playerId: event.target.value })}><option value="">Select player</option>{eventPlayers.map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}</select>{(eventDraft.type === 'SUBSTITUTION' || eventDraft.type === 'GOAL') && <select className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" value={eventDraft.relatedPlayerId} onChange={(event) => setEventDraft({ ...eventDraft, relatedPlayerId: event.target.value })}><option value="">{eventDraft.type === 'GOAL' ? 'Assist (optional)' : 'Player leaving'}</option>{selectedTeamPlayers.filter((registration) => registration.player.id !== eventDraft.playerId).map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}</select>}<input className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Optional note" value={eventDraft.notes} onChange={(event) => setEventDraft({ ...eventDraft, notes: event.target.value })} /></div><button className="mt-4 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy || !eventDraft.teamId || !eventDraft.playerId} onClick={() => void addEvent()} type="button">Record event</button><div className="mt-6 space-y-2">{matchday.events.map((event) => <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={event.id}><span className="w-12 font-bold text-coral">{event.minute}'</span><div className="min-w-0 flex-1"><p className="font-semibold text-pitch-950">{eventLabels[event.type]} · {event.player?.fullName}</p><p className="text-xs text-slate-500">{event.team.name}{event.relatedPlayer ? ` · ${event.relatedPlayer.fullName}` : ''}{event.notes ? ` · ${event.notes}` : ''}</p></div>{canManageMatch && <button className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" disabled={busy} onClick={() => void removeEvent(event.id)} type="button" aria-label="Remove event"><Trash2 size={16} /></button>}</div>)}{matchday.events.length === 0 && <p className="text-sm text-slate-400">No live events recorded yet.</p>}</div></section>}
      </>}
    </div>
  );
}
