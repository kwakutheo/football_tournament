'use client';

import Link from 'next/link';
import { Activity, ArrowLeft, ChevronDown, CloudUpload, Copy, Flag, Pause, Play, RefreshCw, Save, Square, Trash2, UserCheck, UserPlus, WifiOff, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken, getStoredAuthUser, OfflineQueueUnavailableError, OfflineQueuedError, StoredAuthUser } from '../../../lib/api-client';
import { clearFailedOfflineEvents, flushOfflineEventQueue, getOfflineQueueSummary, getQueuedLiveEvents, offlineEventsSyncedEventName, offlineQueueUpdatedEventName, removeQueuedLiveEvent, retryFailedOfflineEvents, OfflineQueueSummary, QueuedLiveEvent } from '../../../lib/offline-event-queue';
import { formatMatchEventTime, parseMatchTimeInput } from '../../../lib/match-time';

type LineupRole = 'STARTER' | 'SUBSTITUTE';
type EventType = 'GOAL' | 'PENALTY_SCORED' | 'PENALTY_MISSED' | 'GOALKEEPER_SAVE' | 'SUBSTITUTION' | 'YELLOW_CARD' | 'RED_CARD' | 'INJURY';

interface Team { id: string; name: string; suburbName: string; }
interface Fixture { id: string; competitionId: string; matchNumber: number; status: string; phase: string; homeTeam: Team; awayTeam: Team; result: { homeGoals: number | null; awayGoals: number | null; status: string } | null; }
interface Competition { id: string; code: string; fixtures: Fixture[]; }
interface Tournament { id: string; name: string; seasonLabel?: string | null; status?: string; competitions: Competition[]; }
interface Registration { status: 'ACTIVE' | 'INACTIVE'; player: { id: string; fullName: string }; team: Team; }
interface Lineup { id: string; playerId: string; teamId: string; role: LineupRole; isCaptain: boolean; isGoalkeeper: boolean; shirtNumber: number | null; player: { id: string; fullName: string }; team: Team; }
interface Event { id: string; type: EventType; period: 'FIRST_HALF' | 'SECOND_HALF'; minute: number; addedTime: number | null; notes: string | null; createdAt: string; team: Team; player: { id: string; fullName: string } | null; relatedPlayer: { id: string; fullName: string } | null; unlistedPlayerName?: string | null; unlistedRelatedPlayerName?: string | null; }
interface PreviousLineupResponse { sourceFixture: { id: string; matchNumber: number; matchDate: string | null } | null; entries: LineupDraft[]; }
interface Matchday { id: string; status: string; phase: 'NOT_STARTED' | 'FIRST_HALF' | 'HALF_TIME' | 'SECOND_HALF' | 'FULL_TIME'; homeTeam: Team; awayTeam: Team; result: Fixture['result']; lineups: Lineup[]; events: Event[]; }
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

function canAdminister(roles: string[]): boolean {
  return roles.some((role) => role === 'SUPER_ADMIN' || role === 'COMMITTEE_ADMIN');
}

function isLiveFixture(fixture: Pick<Fixture, 'status' | 'phase'>): boolean {
  return fixture.status === 'IN_PROGRESS' || fixture.phase === 'FIRST_HALF' || fixture.phase === 'HALF_TIME' || fixture.phase === 'SECOND_HALF';
}

function selectDefaultFixtureId(competitions: Competition[]): string {
  const orderedCompetitions = [...competitions].sort((left, right) => {
    if (left.code === right.code) return 0;
    if (left.code === 'JUNIOR') return -1;
    if (right.code === 'JUNIOR') return 1;
    return left.code.localeCompare(right.code);
  });
  const orderedFixtures = orderedCompetitions.flatMap((competition) => (
    [...competition.fixtures].sort((left, right) => left.matchNumber - right.matchNumber)
  ));
  const liveFixture = orderedFixtures.find(isLiveFixture);
  if (liveFixture) return liveFixture.id;
  const nextScheduled = orderedFixtures.find((fixture) => fixture.status === 'SCHEDULED' && fixture.phase === 'NOT_STARTED');
  if (nextScheduled) return nextScheduled.id;
  const nextPostponed = orderedFixtures.find((fixture) => fixture.status === 'POSTPONED' && fixture.phase === 'NOT_STARTED');
  if (nextPostponed) return nextPostponed.id;
  return orderedFixtures[orderedFixtures.length - 1]?.id ?? orderedFixtures[0]?.id ?? '';
}

function phaseLabel(phase: Matchday['phase']): string {
  return phase === 'NOT_STARTED' ? 'Not started' : phase === 'FIRST_HALF' ? 'First half' : phase === 'HALF_TIME' ? 'Half-time' : phase === 'SECOND_HALF' ? 'Second half' : 'Full-time';
}

function eventTimeLabel(event: Event): string {
  return formatMatchEventTime(event.period, event.minute, event.addedTime);
}

function parseQueuedEventBody(body: string): { type?: string; minute?: number; addedTime?: number; notes?: string; unlistedPlayerName?: string; unlistedRelatedPlayerName?: string } {
  try {
    return JSON.parse(body) as { type?: string; minute?: number; addedTime?: number; notes?: string; unlistedPlayerName?: string; unlistedRelatedPlayerName?: string };
  } catch {
    return {};
  }
}

function queuedFixtureIdFromUrl(url: string): string | null {
  const match = /\/fixtures\/([^/]+)\/events/.exec(url);
  return match?.[1] ?? null;
}

function eventSortValue(event: Pick<Event, 'period' | 'minute' | 'addedTime' | 'createdAt'>): number {
  return (event.period === 'SECOND_HALF' ? 1_000_000_000_000_000 : 0) + event.minute * 1_000_000_000_000 + (event.addedTime ?? 0) * 1_000_000_000 + new Date(event.createdAt).getTime();
}

export default function LiveMatchdayPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [selectedFixtureId, setSelectedFixtureId] = useState('');
  const [matchday, setMatchday] = useState<Matchday | null>(null);
  const [roster, setRoster] = useState<Registration[]>([]);
  const [lineupDraft, setLineupDraft] = useState<Record<string, LineupDraft>>({});
  const [eventDraft, setEventDraft] = useState({
    type: 'GOAL' as EventType,
    teamId: '',
    playerMode: 'LINEUP' as 'LINEUP' | 'UNLISTED',
    playerId: '',
    unlistedPlayerName: '',
    relatedPlayerMode: 'LINEUP' as 'LINEUP' | 'UNLISTED',
    relatedPlayerId: '',
    unlistedRelatedPlayerName: '',
    minute: '',
    addedTime: '',
    notes: ''
  });
  const [confirmQuickStart, setConfirmQuickStart] = useState(false);
  const [forfeitPanelOpen, setForfeitPanelOpen] = useState(false);
  const [forfeitTeamId, setForfeitTeamId] = useState('');
  const [forfeitReason, setForfeitReason] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState<Record<string, boolean>>({});
  const [quickAddDraft, setQuickAddDraft] = useState<Record<string, { fullName: string; isOutsideOtwetiri: boolean }>>({});
  const [assigningEventId, setAssigningEventId] = useState<string | null>(null);
  const [assignDraft, setAssignDraft] = useState<{ playerId: string; relatedPlayerId: string }>({ playerId: '', relatedPlayerId: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueSummary>({ pending: 0, failed: 0, total: 0 });
  const [failedEvents, setFailedEvents] = useState<QueuedLiveEvent[]>([]);
  const [showFailedQueue, setShowFailedQueue] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [syncingOfflineEvents, setSyncingOfflineEvents] = useState(false);
  const syncingOfflineEventsRef = useRef(false);

  const canManageMatch = canManageMatchday(currentUser?.roles ?? []);
  const isAdmin = canAdminister(currentUser?.roles ?? []);
  const lineupLocked = Boolean(
    matchday && (
      matchday.status === 'COMPLETED' ||
      matchday.status === 'CANCELLED' ||
      matchday.result?.status === 'SUBMITTED' ||
      matchday.result?.status === 'APPROVED'
    )
  );
  const fixtures = useMemo(() => tournament?.competitions.flatMap((competition) => competition.fixtures.map((fixture) => ({ ...fixture, code: competition.code }))) ?? [], [tournament]);
  const selectedFixture = fixtures.find((fixture) => fixture.id === selectedFixtureId);
  const teamPlayers = (teamId: string) => roster.filter((registration) => registration.status === 'ACTIVE' && registration.team.id === teamId);
  function getTeamLineupErrors(team: Team): string[] {
    const entries = Object.values(lineupDraft).filter((entry) => entry.teamId === team.id);
    const starters = entries.filter((entry) => entry.role === 'STARTER');
    const startingGoalkeepers = starters.filter((entry) => entry.isGoalkeeper);
    const captains = entries.filter((entry) => entry.isCaptain);
    const errors: string[] = [];
    if (starters.length > 11) errors.push(`${team.name}: maximum 11 starters allowed (${starters.length}/11 selected)`);
    if (startingGoalkeepers.length > 1) errors.push(`${team.name}: select only one starting goalkeeper`);
    if (captains.length > 1) errors.push(`${team.name}: select only one captain`);
    return errors;
  }
  function getTeamPartialNotes(team: Team): string[] {
    const entries = Object.values(lineupDraft).filter((entry) => entry.teamId === team.id);
    const starters = entries.filter((entry) => entry.role === 'STARTER');
    const startingGoalkeepers = starters.filter((entry) => entry.isGoalkeeper);
    const notes: string[] = [];
    if (starters.length < 11) notes.push(`${team.name}: ${starters.length}/11 starters selected (partial lineup allowed)`);
    if (startingGoalkeepers.length === 0) notes.push(`${team.name}: no starting goalkeeper marked yet`);
    return notes;
  }
  function teamDraftHasChanges(team: Team): boolean {
    const draftEntries = Object.values(lineupDraft).filter((entry) => entry.teamId === team.id);
    const savedEntries = matchday?.lineups.filter((entry) => entry.teamId === team.id) ?? [];
    if (draftEntries.length !== savedEntries.length) return true;
    const savedMap = new Map(savedEntries.map((entry) => [entry.playerId, entry]));
    return draftEntries.some((entry) => {
      const saved = savedMap.get(entry.playerId);
      return !saved || saved.role !== entry.role || saved.isCaptain !== entry.isCaptain || saved.isGoalkeeper !== entry.isGoalkeeper;
    });
  }
  function activePlayerIds(teamId: string): Set<string> {
    const savedTeamLineups = matchday?.lineups.filter((entry) => entry.teamId === teamId) ?? [];
    const activePlayers = new Set(savedTeamLineups.filter((entry) => entry.role === 'STARTER').map((entry) => entry.playerId));
    matchday?.events
      .filter((event) => event.team.id === teamId && (event.type === 'SUBSTITUTION' || event.type === 'RED_CARD'))
      .sort((left, right) => eventSortValue(left) - eventSortValue(right))
      .forEach((event) => {
        if (event.type === 'RED_CARD') {
          if (event.player) activePlayers.delete(event.player.id);
          return;
        }
        if (event.relatedPlayer) activePlayers.delete(event.relatedPlayer.id);
        if (event.player) activePlayers.add(event.player.id);
      });
    return activePlayers;
  }
  const lineupValidation = useMemo(() => {
    if (!matchday) return { errors: [] as string[], partialNotes: [] as string[], isFull: false };
    const errors: string[] = [];
    const partialNotes: string[] = [];
    for (const team of [matchday.homeTeam, matchday.awayTeam]) {
      errors.push(...getTeamLineupErrors(team));
      partialNotes.push(...getTeamPartialNotes(team));
    }
    return { errors, partialNotes, isFull: errors.length === 0 && partialNotes.length === 0 };
  }, [lineupDraft, matchday]);
  const unassignedEventCount = useMemo(() => (
    matchday?.events.filter((event) => (!event.player && event.unlistedPlayerName) || (!event.relatedPlayer && event.unlistedRelatedPlayerName)).length ?? 0
  ), [matchday]);
  const savedLineupIds = useMemo(() => new Set(matchday?.lineups.map((entry) => entry.playerId) ?? []), [matchday]);
  const savedStarterCountForEventTeam = useMemo(
    () => matchday?.lineups.filter((entry) => entry.teamId === eventDraft.teamId && entry.role === 'STARTER').length ?? 0,
    [eventDraft.teamId, matchday]
  );
  const savedTeamRosterPlayers = teamPlayers(eventDraft.teamId).filter((registration) => savedLineupIds.has(registration.player.id));
  const unsavedTeamRosterPlayers = teamPlayers(eventDraft.teamId).filter((registration) => !savedLineupIds.has(registration.player.id));
  const teamHasSavedGk = Boolean(matchday?.lineups.some((entry) => entry.teamId === eventDraft.teamId && entry.role === 'STARTER' && entry.isGoalkeeper));
  const eventPlayers = eventDraft.type === 'GOALKEEPER_SAVE'
    ? savedTeamRosterPlayers.filter((registration) => {
        const saved = matchday?.lineups.find((entry) => entry.playerId === registration.player.id);
        return activePlayerIds(eventDraft.teamId).has(registration.player.id) && (Boolean(saved?.isGoalkeeper) || (!teamHasSavedGk && saved?.role === 'STARTER'));
      })
    : eventDraft.type === 'SUBSTITUTION'
      ? savedTeamRosterPlayers.filter((registration) => {
          const saved = matchday?.lineups.find((entry) => entry.playerId === registration.player.id);
          return saved?.role === 'SUBSTITUTE' && !activePlayerIds(eventDraft.teamId).has(registration.player.id);
        })
      : savedTeamRosterPlayers.filter((registration) => activePlayerIds(eventDraft.teamId).has(registration.player.id));
  const autoAddRosterPlayers = eventDraft.type === 'SUBSTITUTION'
    ? unsavedTeamRosterPlayers
    : (eventDraft.type === 'GOALKEEPER_SAVE' && teamHasSavedGk) || savedStarterCountForEventTeam >= 11
      ? []
      : unsavedTeamRosterPlayers;
  const totalSelectedCount = useMemo(() => Object.keys(lineupDraft).length, [lineupDraft]);
  const eventPrimaryReady = eventDraft.playerMode === 'LINEUP'
    ? Boolean(eventDraft.playerId)
    : eventDraft.unlistedPlayerName.trim().length >= 2;
  const eventRelatedReady = eventDraft.type !== 'SUBSTITUTION'
    ? (eventDraft.relatedPlayerMode === 'LINEUP' || !eventDraft.unlistedRelatedPlayerName.trim() || eventDraft.unlistedRelatedPlayerName.trim().length >= 2)
    : (eventDraft.relatedPlayerMode === 'LINEUP' ? Boolean(eventDraft.relatedPlayerId) : eventDraft.unlistedRelatedPlayerName.trim().length >= 2);

  async function loadFixture(fixtureId: string, token: string, fixtureOverride?: Fixture, preserveEventTeam = false): Promise<void> {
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
    setConfirmQuickStart(false);
    setForfeitPanelOpen(false);
    setForfeitTeamId(detail.awayTeam.id);
    setForfeitReason('');
    setAssigningEventId(null);
    setEventDraft((current) => {
      const validTeamIds = new Set([detail.homeTeam.id, detail.awayTeam.id]);
      const nextTeamId = preserveEventTeam && validTeamIds.has(current.teamId)
        ? current.teamId
        : detail.homeTeam.id;
      const teamHasSelectablePlayers = detail.lineups.some((lineup) => lineup.teamId === nextTeamId) ||
        players.some((registration) => registration.status === 'ACTIVE' && registration.team.id === nextTeamId);
      return {
        ...current,
        teamId: nextTeamId,
        playerMode: teamHasSelectablePlayers ? 'LINEUP' : 'UNLISTED',
        playerId: '',
        unlistedPlayerName: '',
        relatedPlayerMode: teamHasSelectablePlayers ? 'LINEUP' : 'UNLISTED',
        relatedPlayerId: '',
        unlistedRelatedPlayerName: ''
      };
    });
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
      const firstFixture = selectedFixtureId || selectDefaultFixtureId(detail.competitions);
      setSelectedFixtureId(firstFixture);
      const fixture = detail.competitions.flatMap((competition) => competition.fixtures).find((item) => item.id === firstFixture);
      if (firstFixture && fixture) await loadFixture(firstFixture, token, fixture, Boolean(selectedFixtureId));
    } catch { setError('The matchday console could not load.'); } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  async function refreshOfflineQueue(): Promise<void> {
    try {
      const [summary, records] = await Promise.all([getOfflineQueueSummary(), getQueuedLiveEvents()]);
      setOfflineQueue(summary);
      const nextFailed = records.filter((record) => record.status === 'FAILED');
      setFailedEvents(nextFailed);
      if (nextFailed.length === 0) setShowFailedQueue(false);
    } catch {
      // ignore IndexedDB read errors during status refresh
    }
  }

  async function dismissFailedEvent(id: string): Promise<void> {
    try {
      await removeQueuedLiveEvent(id);
      setMessage('Queued offline event dismissed.');
      await refreshOfflineQueue();
    } catch {
      setError('Could not remove the queued event from this device.');
    }
  }

  async function dismissAllFailedEvents(): Promise<void> {
    try {
      await clearFailedOfflineEvents();
      setMessage('All failed offline events dismissed.');
      await refreshOfflineQueue();
    } catch {
      setError('Could not clear failed offline events from this device.');
    }
  }

  async function syncOfflineEvents(retryFailed = false): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (syncingOfflineEventsRef.current) return;
    syncingOfflineEventsRef.current = true;
    setSyncingOfflineEvents(true);
    const token = getStoredAuthToken();
    const authUserId = getStoredAuthUser()?.sub;
    try {
      const result = retryFailed ? await retryFailedOfflineEvents(token, authUserId) : await flushOfflineEventQueue(token, authUserId);
      setOfflineQueue(result);
      await refreshOfflineQueue();
      if (result.synced > 0) setMessage(`${result.synced} offline event${result.synced === 1 ? '' : 's'} synced successfully.`);
    } catch {
      setError('Offline events could not be synchronized. Keep this page open and try again.');
    } finally {
      syncingOfflineEventsRef.current = false;
      setSyncingOfflineEvents(false);
    }
  }

  useEffect(() => {
    const updateQueueStatus = () => { void refreshOfflineQueue(); };
    const handleOnline = () => { setIsOnline(true); void syncOfflineEvents(); };
    const handleOffline = () => setIsOnline(false);
    setIsOnline(navigator.onLine);
    updateQueueStatus();
    if (navigator.onLine) void syncOfflineEvents();
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(offlineQueueUpdatedEventName(), updateQueueStatus);
    const retryTimer = window.setInterval(() => { if (navigator.onLine) void syncOfflineEvents(); }, 15000);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(offlineQueueUpdatedEventName(), updateQueueStatus);
      window.clearInterval(retryTimer);
    };
  }, []);

  useEffect(() => {
    const handleSyncedEvents = () => {
      const token = getStoredAuthToken();
      if (token && selectedFixtureId) void loadFixture(selectedFixtureId, token, undefined, true).catch(() => setError('The matchday console could not refresh after offline sync.'));
    };
    window.addEventListener(offlineEventsSyncedEventName(), handleSyncedEvents);
    return () => window.removeEventListener(offlineEventsSyncedEventName(), handleSyncedEvents);
  }, [selectedFixtureId]);

  function togglePlayer(registration: Registration): void {
    setLineupDraft((current) => {
      if (current[registration.player.id]) {
        const next = { ...current };
        delete next[registration.player.id];
        return next;
      }
      const starterCount = Object.values(current).filter((entry) => entry.teamId === registration.team.id && entry.role === 'STARTER').length;
      return { ...current, [registration.player.id]: { playerId: registration.player.id, teamId: registration.team.id, role: starterCount >= 11 ? 'SUBSTITUTE' : 'STARTER', isCaptain: false, isGoalkeeper: false } };
    });
  }

  function updateCaptain(playerId: string, teamId: string, checked: boolean): void {
    setLineupDraft((current) => {
      const next = { ...current };
      Object.entries(next).forEach(([currentPlayerId, draft]) => {
        if (draft.teamId === teamId) next[currentPlayerId] = { ...draft, isCaptain: checked && currentPlayerId === playerId };
      });
      return next;
    });
  }

  function updateGoalkeeper(playerId: string, teamId: string, checked: boolean): void {
    setLineupDraft((current) => {
      const next = { ...current };
      Object.entries(next).forEach(([currentPlayerId, draft]) => {
        if (currentPlayerId === playerId) next[currentPlayerId] = { ...draft, isGoalkeeper: checked };
        else if (checked && draft.teamId === teamId && draft.role === 'STARTER') next[currentPlayerId] = { ...draft, isGoalkeeper: false };
      });
      return next;
    });
  }

  async function saveLineup(team?: Team): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch) return;
    const errors = team ? getTeamLineupErrors(team) : lineupValidation.errors;
    if (errors.length > 0) {
      setError(errors.join(' · '));
      return;
    }
    const entries = team
      ? Object.values(lineupDraft).filter((entry) => entry.teamId === team.id)
      : Object.values(lineupDraft);
    if (entries.length === 0) {
      setError(team ? `Select at least one player for ${team.name} before saving.` : 'Select at least one player before saving lineups.');
      return;
    }
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/lineup`, {
        method: 'POST',
        body: JSON.stringify(team ? { teamId: team.id, entries } : { entries })
      }, token);
      setMessage(team ? `${team.name} lineup saved (${entries.length} player${entries.length === 1 ? '' : 's'}).` : `Match-day lineups saved (${entries.length} players).`);
      await loadFixture(selectedFixtureId, token, undefined, true);
    } catch (error) { setError(error instanceof Error ? error.message : 'Lineup could not be saved. Check active registrations and captain selections.'); } finally { setBusy(false); }
  }

  async function copyPreviousLineup(team: Team): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch || lineupLocked) return;
    setBusy(true); setMessage(''); setError('');
    try {
      const response = await apiRequest<PreviousLineupResponse>(`/fixtures/${selectedFixtureId}/previous-lineup/${team.id}`, undefined, token);
      if (!response.sourceFixture || response.entries.length === 0) {
        setError(`No previous lineup found for ${team.name}.`);
        return;
      }
      setLineupDraft((current) => {
        const next: Record<string, LineupDraft> = {};
        Object.entries(current).forEach(([playerId, draft]) => {
          if (draft.teamId !== team.id) next[playerId] = draft;
        });
        response.entries.forEach((entry) => {
          next[entry.playerId] = { ...entry };
        });
        return next;
      });
      setMessage(`Copied ${response.entries.length} players for ${team.name} from Match ${response.sourceFixture.matchNumber}. Review and save the lineup.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : `Could not copy a previous lineup for ${team.name}.`);
    } finally {
      setBusy(false);
    }
  }

  async function quickAddPlayer(team: Team): Promise<void> {
    const token = getStoredAuthToken();
    const draft = quickAddDraft[team.id] ?? { fullName: '', isOutsideOtwetiri: false };
    const trimmedName = draft.fullName.trim();
    if (!token || !isAdmin || lineupLocked || trimmedName.length < 2) {
      setError(isAdmin ? 'Enter a player name (at least 2 characters) to add them.' : 'Only administrators can add new players.');
      return;
    }
    setBusy(true); setMessage(''); setError('');
    try {
      const registration = await apiRequest<Registration>(`/teams/${team.id}/players`, {
        method: 'POST',
        body: JSON.stringify({ fullName: trimmedName, isOutsideOtwetiri: draft.isOutsideOtwetiri })
      }, token);
      setRoster((current) => (
        current.some((item) => item.player.id === registration.player.id && item.team.id === team.id)
          ? current
          : [...current, registration].sort((left, right) => left.player.fullName.localeCompare(right.player.fullName))
      ));
      setLineupDraft((current) => {
        if (current[registration.player.id]) return current;
        const starterCount = Object.values(current).filter((entry) => entry.teamId === team.id && entry.role === 'STARTER').length;
        return {
          ...current,
          [registration.player.id]: {
            playerId: registration.player.id,
            teamId: team.id,
            role: starterCount >= 11 ? 'SUBSTITUTE' : 'STARTER',
            isCaptain: false,
            isGoalkeeper: false
          }
        };
      });
      setQuickAddDraft((current) => ({ ...current, [team.id]: { fullName: '', isOutsideOtwetiri: false } }));
      setMessage(`${registration.player.fullName} added to ${team.name} and selected in the lineup.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Player could not be added. Check suburb and outside-player eligibility rules.');
    } finally {
      setBusy(false);
    }
  }

  async function startMatch(allowWithoutLineups = false): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch || !matchday) return;
    if (lineupValidation.errors.length > 0) {
      setError(lineupValidation.errors.join(' · '));
      return;
    }
    if (!allowWithoutLineups && !lineupValidation.isFull) {
      setError(lineupValidation.partialNotes.join(' · '));
      return;
    }
    setBusy(true); setMessage(''); setError('');
    try {
      const hasUnsavedDraft = [matchday.homeTeam, matchday.awayTeam].some(teamDraftHasChanges);
      if (hasUnsavedDraft && totalSelectedCount > 0) {
        await apiRequest(`/fixtures/${selectedFixtureId}/lineup`, {
          method: 'POST',
          body: JSON.stringify({ entries: Object.values(lineupDraft) })
        }, token);
      }
      await apiRequest(`/fixtures/${selectedFixtureId}/start`, {
        method: 'POST',
        body: JSON.stringify(allowWithoutLineups ? { allowWithoutLineups: true } : {})
      }, token);
      setConfirmQuickStart(false);
      setMessage(allowWithoutLineups ? 'Match started. Any player name you type or select during live events will be added to the lineup automatically.' : 'Match started. Live events can now be recorded.');
      await refresh();
    } catch (error) { setError(error instanceof Error ? error.message : 'The match could not be started.'); } finally { setBusy(false); }
  }

  async function changeMatchPhase(endpoint: 'half-time' | 'second-half' | 'full-time', successMessage: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch) return;
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/${endpoint}`, { method: 'POST' }, token);
      setMessage(successMessage);
      await refresh();
    } catch (error) { setError(error instanceof Error ? error.message : 'The match phase could not be changed.'); } finally { setBusy(false); }
  }

  async function recordForfeit(): Promise<void> {
    const token = getStoredAuthToken();
    const targetTeamId = forfeitTeamId || matchday?.awayTeam.id;
    const trimmedReason = forfeitReason.trim();
    if (!token || !selectedFixtureId || !isAdmin || !matchday || !targetTeamId) return;
    if (trimmedReason.length < 2) {
      setError('Enter a forfeit reason (at least 2 characters).');
      return;
    }
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/forfeit`, {
        method: 'POST',
        body: JSON.stringify({ forfeitedTeamId: targetTeamId, reason: trimmedReason })
      }, token);
      const winner = targetTeamId === matchday.homeTeam.id ? matchday.awayTeam : matchday.homeTeam;
      const loser = targetTeamId === matchday.homeTeam.id ? matchday.homeTeam : matchday.awayTeam;
      setForfeitPanelOpen(false);
      setForfeitReason('');
      setMessage(`Forfeit recorded: ${winner.name} awarded 3 – 0 (${loser.name} forfeited). Standings updated.`);
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not record the match forfeit.');
    } finally {
      setBusy(false);
    }
  }

  async function addEvent(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId) return;
    const parsedMatchTime = parseMatchTimeInput(eventDraft.minute, eventDraft.addedTime);
    if (!parsedMatchTime) {
      setError('Enter a valid minute from 1 to 25, optionally in the form 25+2.');
      return;
    }
    if (eventDraft.type === 'SUBSTITUTION' && eventDraft.teamId && substitutionsUsed(eventDraft.teamId) >= 5) {
      setError('This team has already used all five substitutions.');
      return;
    }
    const payload: Record<string, unknown> = {
      type: eventDraft.type,
      teamId: eventDraft.teamId,
      minute: parsedMatchTime.minute,
      addedTime: parsedMatchTime.addedTime,
      notes: eventDraft.notes.trim() || undefined
    };
    if (eventDraft.playerMode === 'LINEUP') {
      payload.playerId = eventDraft.playerId;
    } else {
      const typedName = eventDraft.unlistedPlayerName.trim();
      if (typedName.length < 2) {
        setError('Type the player name (at least 2 characters).');
        return;
      }
      payload.unlistedPlayerName = typedName;
    }
    if (eventDraft.type === 'GOAL' || eventDraft.type === 'SUBSTITUTION') {
      if (eventDraft.relatedPlayerMode === 'LINEUP' && eventDraft.relatedPlayerId) {
        payload.relatedPlayerId = eventDraft.relatedPlayerId;
      } else if (eventDraft.relatedPlayerMode === 'UNLISTED' && eventDraft.unlistedRelatedPlayerName.trim()) {
        if (eventDraft.unlistedRelatedPlayerName.trim().length < 2) {
          setError('Typed second player name must contain at least 2 characters.');
          return;
        }
        payload.unlistedRelatedPlayerName = eventDraft.unlistedRelatedPlayerName.trim();
      }
    }
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/events`, { method: 'POST', body: JSON.stringify(payload) }, token);
      setMessage(
        eventDraft.playerMode === 'UNLISTED' || (eventDraft.playerId && !savedLineupIds.has(eventDraft.playerId))
          ? 'Live event recorded — player added to the team lineup and statistics updated.'
          : 'Live event recorded with the match time and player statistics updated.'
      );
      await loadFixture(selectedFixtureId, token, undefined, true);
      clearEventDraft();
    } catch (error) {
      if (error instanceof OfflineQueuedError) {
        setError('');
        setMessage(error.message);
        clearEventDraft();
        setOfflineQueue(await getOfflineQueueSummary().catch(() => offlineQueue));
      } else if (error instanceof OfflineQueueUnavailableError) {
        setError(error.message);
      } else {
        setError(error instanceof Error ? error.message : 'Event could not be recorded. Check the selected player and event details.');
      }
    } finally { setBusy(false); }
  }

  async function assignEventPlayer(event: Event): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canManageMatch || !assignDraft.playerId) return;
    setBusy(true); setMessage(''); setError('');
    try {
      const body: Record<string, string> = { playerId: assignDraft.playerId };
      if (assignDraft.relatedPlayerId) body.relatedPlayerId = assignDraft.relatedPlayerId;
      await apiRequest(`/match-events/${event.id}/assign-player`, { method: 'PATCH', body: JSON.stringify(body) }, token);
      setAssigningEventId(null);
      setAssignDraft({ playerId: '', relatedPlayerId: '' });
      setMessage('Event linked to registered player and statistics updated.');
      await loadFixture(selectedFixtureId, token, undefined, true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not link this event to the selected player.');
    } finally {
      setBusy(false);
    }
  }

  async function removeEvent(eventId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canManageMatch) return;
    setBusy(true);
    try { await apiRequest(`/match-events/${eventId}`, { method: 'DELETE' }, token); await loadFixture(selectedFixtureId, token, undefined, true); setMessage('Event removed and score/statistics recalculated.'); } catch (error) { setError(error instanceof Error ? error.message : 'The event could not be removed.'); } finally { setBusy(false); }
  }

  function substitutionsUsed(teamId: string): number {
    return matchday?.events.filter((event) => event.type === 'SUBSTITUTION' && event.team.id === teamId).length ?? 0;
  }

  function clearEventDraft(): void {
    setEventDraft((current) => ({
      ...current,
      playerId: '',
      unlistedPlayerName: '',
      relatedPlayerId: '',
      unlistedRelatedPlayerName: '',
      minute: '',
      addedTime: '',
      notes: ''
    }));
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading matchday console…</div>;
  if (!tournament || fixtures.length === 0) return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Generate fixtures before opening the matchday console.</div>;

  return (
    <div className="space-y-6">
      <section>
        <Link className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/fixtures"><ArrowLeft size={16} className="shrink-0" />Back to fixtures</Link>
        <p className="mt-4 text-sm font-semibold text-coral sm:mt-6">Matchday operations</p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-pitch-950 sm:text-3xl">Lineups and live events.</h2>
        <p className="mt-2.5 max-w-3xl text-sm leading-6 text-slate-500 sm:mt-3">Use this field-friendly console to save the match-day squad, start the match, and record goals, assists, cards, substitutions, goalkeeper saves, penalties, and injuries.</p>
      </section>
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        {!isOnline && <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-2 text-amber-800"><WifiOff size={14} />Offline mode</span>}
        {offlineQueue.pending > 0 && <div className="flex flex-wrap items-center gap-2"><button className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-2 text-blue-800 disabled:opacity-50" disabled={syncingOfflineEvents || !isOnline} onClick={() => void syncOfflineEvents()} title="Retry sending pending live events now" type="button"><CloudUpload size={14} />Pending sync: {offlineQueue.pending}</button>{offlineQueue.lastError && <span className="text-xs font-medium text-blue-700">{offlineQueue.lastError}</span>}</div>}
        {offlineQueue.failed > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-red-100 px-3 py-2 text-red-800 disabled:opacity-50" disabled={syncingOfflineEvents || !isOnline} onClick={() => void syncOfflineEvents(true)} title={offlineQueue.lastError || 'A queued event was rejected by the API'} type="button"><RefreshCw size={14} />Retry failed: {offlineQueue.failed}</button>
            <button aria-expanded={showFailedQueue} className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-red-200 bg-white px-3 py-2 text-red-700 hover:bg-red-50" onClick={() => setShowFailedQueue((open) => !open)} type="button">
              {showFailedQueue ? 'Hide details' : 'View details'}
              <ChevronDown className={`transition-transform ${showFailedQueue ? 'rotate-180' : ''}`} size={14} />
            </button>
            <button className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-2 text-slate-600 hover:bg-slate-50" onClick={() => void dismissAllFailedEvents()} type="button">
              <X size={14} />Dismiss{offlineQueue.failed > 1 ? ' all' : ''}
            </button>
            {offlineQueue.lastError && !showFailedQueue && <span className="text-xs font-medium text-red-700">{offlineQueue.lastError}</span>}
          </div>
        )}
      </div>
      {showFailedQueue && failedEvents.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-red-200 bg-red-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-red-700">Failed offline events on this device</p>
            {failedEvents.length > 1 && (
              <button className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50" onClick={() => void dismissAllFailedEvents()} type="button">
                <Trash2 size={13} />Dismiss all
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {failedEvents.map((record) => {
              const payload = parseQueuedEventBody(record.body);
              const queuedFixtureId = queuedFixtureIdFromUrl(record.url);
              const queuedFixture = queuedFixtureId ? fixtures.find((fixture) => fixture.id === queuedFixtureId) : undefined;
              const labelType = payload.type ? (eventLabels[payload.type as EventType] ?? payload.type.replaceAll('_', ' ')) : 'Live event';
              const minuteLabel = payload.minute !== undefined ? `${payload.minute}${payload.addedTime ? `+${payload.addedTime}` : ''}'` : '';
              const fixtureEnded = queuedFixture ? (queuedFixture.phase === 'FULL_TIME' || queuedFixture.status === 'COMPLETED' || queuedFixture.status === 'AWAITING_RESULT') : false;
              const outsidePlayError = Boolean(record.lastError?.toLowerCase().includes('first or second half'));
              return (
                <div className="rounded-xl border border-red-200/80 bg-white p-3.5 text-sm" key={record.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-bold text-pitch-950">
                        {queuedFixture
                          ? `${queuedFixture.code} · Match ${queuedFixture.matchNumber} · ${queuedFixture.homeTeam.name} vs ${queuedFixture.awayTeam.name}`
                          : 'Earlier fixture (not in selected season)'}
                      </p>
                      <p className="text-xs font-semibold text-slate-600">
                        {labelType}{minuteLabel ? ` · ${minuteLabel}` : ''}{payload.unlistedPlayerName ? ` · ${payload.unlistedPlayerName}` : ''}{payload.unlistedRelatedPlayerName ? ` (${payload.unlistedRelatedPlayerName})` : ''}{payload.notes ? ` · ${payload.notes}` : ''}
                      </p>
                      <p className="text-xs font-medium text-red-700">{record.lastError || 'Rejected by the API'}</p>
                      {(fixtureEnded || outsidePlayError) && (
                        <p className="text-xs text-slate-500">If this match has already ended, record any missing stat in <Link className="font-semibold text-pitch-700 underline" href="/admin/match-statistics">Match statistics</Link> and dismiss this stale event.</p>
                      )}
                      <p className="text-[11px] text-slate-400">Saved {new Date(record.createdAt).toLocaleString()} · {record.attempts} attempt{record.attempts === 1 ? '' : 's'}</p>
                    </div>
                    <button
                      aria-label={`Dismiss failed ${labelType} event`}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700"
                      onClick={() => void dismissFailedEvent(record.id)}
                      type="button"
                    >
                      <Trash2 size={14} />Dismiss
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      {!canManageMatch && <p className="rounded-xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700">Live reporter mode: you can submit field events, but lineups, match start, and corrections are controlled by match officials.</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
        <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Select fixture
          <select className="mt-2 min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-pitch-950" value={selectedFixtureId} onChange={(event) => { const id = event.target.value; setSelectedFixtureId(id); const token = getStoredAuthToken(); if (token) void loadFixture(id, token); }}>
            {fixtures.map((fixture) => <option key={fixture.id} value={fixture.id}>{fixture.code} · Match {fixture.matchNumber} · {fixture.homeTeam.name} vs {fixture.awayTeam.name}</option>)}
          </select>
        </label>
      </section>
      {matchday && selectedFixture && <>
        <section className="rounded-2xl bg-pitch-900 p-4 text-white shadow-soft sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-coral">{selectedFixture.code} · Match {selectedFixture.matchNumber} · {phaseLabel(matchday.phase)}</p>
            <Activity className="shrink-0 text-coral" size={24} />
          </div>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center sm:flex sm:flex-wrap sm:items-center sm:justify-start sm:gap-4 sm:text-left">
            <span className="break-words text-base font-bold sm:text-3xl">{matchday.homeTeam.name}</span>
            <span className="whitespace-nowrap rounded-xl bg-white/10 px-3 py-1.5 text-xl font-bold text-coral sm:bg-transparent sm:p-0 sm:text-3xl sm:text-white/50">{matchday.result?.homeGoals ?? 0} – {matchday.result?.awayGoals ?? 0}</span>
            <span className="break-words text-base font-bold sm:text-3xl">{matchday.awayTeam.name}</span>
          </div>
          {canManageMatch && (
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
              {matchday.phase === 'NOT_STARTED' && <>
                <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy || lineupLocked || totalSelectedCount === 0 || lineupValidation.errors.length > 0} onClick={() => void saveLineup()} type="button"><Save size={16} />Save {lineupValidation.isFull ? 'both lineups' : 'available lineups'}</button>
                <button
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/25 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10 disabled:opacity-40 sm:w-auto"
                  disabled={busy || lineupValidation.errors.length > 0}
                  onClick={() => {
                    if (lineupValidation.isFull) {
                      void startMatch(false);
                    } else {
                      setForfeitPanelOpen(false);
                      setConfirmQuickStart(true);
                    }
                  }}
                  type="button"
                >
                  <Play size={16} />Start first half
                </button>
              </>}
              {matchday.phase === 'FIRST_HALF' && <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy} onClick={() => void changeMatchPhase('half-time', 'First half ended. Match is now at half-time.')} type="button"><Pause size={16} />End first half</button>}
              {matchday.phase === 'HALF_TIME' && <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy} onClick={() => void changeMatchPhase('second-half', 'Second half started.')} type="button"><Play size={16} />Start second half</button>}
              {matchday.phase === 'SECOND_HALF' && <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy} onClick={() => void changeMatchPhase('full-time', 'Match ended. Enter and submit the official result.')} type="button"><Square size={16} />End match</button>}
              {isAdmin && matchday.status !== 'COMPLETED' && matchday.status !== 'CANCELLED' && matchday.result?.status !== 'APPROVED' && (
                <button
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-300/60 bg-rose-500/20 px-4 py-2.5 text-sm font-bold text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-40 sm:w-auto"
                  disabled={busy}
                  onClick={() => {
                    setForfeitTeamId((current) => current || matchday.awayTeam.id);
                    setConfirmQuickStart(false);
                    setForfeitPanelOpen((open) => !open);
                  }}
                  type="button"
                >
                  <Flag size={16} />Record forfeit
                </button>
              )}
            </div>
          )}
          {isAdmin && forfeitPanelOpen && matchday.status !== 'COMPLETED' && matchday.status !== 'CANCELLED' && matchday.result?.status !== 'APPROVED' && (() => {
            const activeForfeiterId = forfeitTeamId || matchday.awayTeam.id;
            const winner = activeForfeiterId === matchday.homeTeam.id ? matchday.awayTeam : matchday.homeTeam;
            const loser = activeForfeiterId === matchday.homeTeam.id ? matchday.homeTeam : matchday.awayTeam;
            return (
              <div className="mt-4 space-y-3 rounded-xl border border-rose-300/40 bg-rose-950/50 p-4 text-sm">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-rose-200">Record match forfeit (3 – 0 walkover)</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[matchday.homeTeam, matchday.awayTeam].map((team) => (
                    <button
                      className={`min-h-[40px] rounded-lg border px-3 py-2 text-left text-xs font-bold transition ${activeForfeiterId === team.id ? 'border-rose-400 bg-rose-500 text-white' : 'border-white/20 bg-white/10 text-white hover:bg-white/20'}`}
                      key={team.id}
                      onClick={() => setForfeitTeamId(team.id)}
                      type="button"
                    >
                      Forfeited by: {team.name}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-rose-100">
                  <strong>{winner.name}</strong> receives <strong>3 pts &amp; 3 goals</strong> ({activeForfeiterId === matchday.awayTeam.id ? '3 – 0' : '0 – 3'}); <strong>{loser.name}</strong> receives <strong>0 pts &amp; -3 goal difference</strong>.
                </p>
                <input
                  className="min-h-[42px] w-full rounded-lg border border-white/20 bg-white px-3 py-2 text-sm text-pitch-950 outline-none"
                  onChange={(event) => setForfeitReason(event.target.value)}
                  placeholder="Forfeit reason (e.g. team walked off / failed to report)"
                  type="text"
                  value={forfeitReason}
                />
                <div className="flex flex-wrap gap-2">
                  <button className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-600 disabled:opacity-50" disabled={busy || forfeitReason.trim().length < 2} onClick={() => void recordForfeit()} type="button"><Flag size={13} />Confirm forfeit (3 – 0)</button>
                  <button className="inline-flex min-h-[38px] items-center rounded-lg border border-white/25 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10" disabled={busy} onClick={() => setForfeitPanelOpen(false)} type="button">Cancel</button>
                </div>
              </div>
            );
          })()}
          {canManageMatch && matchday.phase === 'NOT_STARTED' && confirmQuickStart && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/40 bg-amber-400/10 p-3.5 text-sm">
              <p className="text-amber-100">Not every team has 11 starters and a goalkeeper saved yet. Start the match anyway? Any name you enter during live events will be added to the lineup automatically.</p>
              <div className="flex flex-wrap gap-2">
                <button className="inline-flex min-h-[38px] items-center rounded-lg border border-white/25 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10" disabled={busy} onClick={() => setConfirmQuickStart(false)} type="button">Cancel</button>
                <button className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-pitch-950 hover:bg-amber-300 disabled:opacity-50" disabled={busy} onClick={() => void startMatch(true)} type="button"><Play size={13} />Start match now</button>
              </div>
            </div>
          )}
        </section>

        <section className="grid gap-5 lg:grid-cols-2 lg:gap-6">
          {[matchday.homeTeam, matchday.awayTeam].map((team) => {
            const teamErrors = getTeamLineupErrors(team);
            const teamSelectedCount = Object.values(lineupDraft).filter((entry) => entry.teamId === team.id).length;
            const teamSavedLineups = matchday.lineups.filter((lineup) => lineup.teamId === team.id);
            const teamSavedStarterCount = teamSavedLineups.filter((lineup) => lineup.role === 'STARTER').length;
            const teamSavedHasGk = teamSavedLineups.some((lineup) => lineup.role === 'STARTER' && lineup.isGoalkeeper);
            const hasUnsavedChanges = teamDraftHasChanges(team);
            const quickAdd = quickAddDraft[team.id] ?? { fullName: '', isOutsideOtwetiri: false };
            const isQuickAddOpen = Boolean(quickAddOpen[team.id]);
            return (
              <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-5" key={team.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">{team.suburbName}</p>
                    <h3 className="mt-1 break-words text-lg font-bold text-pitch-950 sm:text-xl">{team.name}</h3>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">{teamPlayers(team.id).filter((item) => lineupDraft[item.player.id]).length} selected</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] ${teamErrors.length > 0 ? 'bg-red-50 text-red-700' : hasUnsavedChanges ? 'bg-amber-50 text-amber-700' : teamSavedStarterCount === 11 && teamSavedHasGk ? 'bg-emerald-50 text-emerald-700' : teamSavedLineups.length > 0 ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
                      {teamErrors.length > 0
                        ? 'Check lineup'
                        : hasUnsavedChanges
                          ? 'Unsaved changes'
                          : teamSavedStarterCount === 11 && teamSavedHasGk
                            ? 'Saved (11/11)'
                            : teamSavedLineups.length > 0
                              ? `Saved (${teamSavedStarterCount}/11)`
                              : 'No names yet'}
                    </span>
                  </div>
                </div>
                {canManageMatch && !lineupLocked && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-pitch-900 transition hover:bg-pitch-50 disabled:opacity-50"
                      disabled={busy}
                      onClick={() => void copyPreviousLineup(team)}
                      type="button"
                    >
                      <Copy size={13} />Copy last lineup
                    </button>
                    {isAdmin && (
                      <button
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-pitch-900 transition hover:bg-pitch-50 disabled:opacity-50"
                        disabled={busy}
                        onClick={() => setQuickAddOpen((current) => ({ ...current, [team.id]: !isQuickAddOpen }))}
                        type="button"
                      >
                        <UserPlus size={13} />{isQuickAddOpen ? 'Close quick add' : 'Quick add player'}
                      </button>
                    )}
                    <button
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pitch-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-pitch-800 disabled:opacity-50"
                      disabled={busy || teamSelectedCount === 0 || teamErrors.length > 0}
                      onClick={() => void saveLineup(team)}
                      type="button"
                    >
                      <Save size={13} />Save team lineup
                    </button>
                  </div>
                )}
                {isAdmin && !lineupLocked && isQuickAddOpen && (
                  <div className="mt-3 space-y-2.5 rounded-xl border border-pitch-200 bg-pitch-50/50 p-3">
                    <input
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-pitch-950 outline-none focus:border-pitch-500"
                      onChange={(event) => setQuickAddDraft((current) => ({ ...current, [team.id]: { ...quickAdd, fullName: event.target.value } }))}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void quickAddPlayer(team);
                        }
                      }}
                      placeholder="New player full name"
                      type="text"
                      value={quickAdd.fullName}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                        <input
                          checked={quickAdd.isOutsideOtwetiri}
                          className="h-4 w-4 accent-pitch-800"
                          onChange={(event) => setQuickAddDraft((current) => ({ ...current, [team.id]: { ...quickAdd, isOutsideOtwetiri: event.target.checked } }))}
                          type="checkbox"
                        />
                        Outside Otwetiri
                      </label>
                      <button
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pitch-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-pitch-800 disabled:opacity-50"
                        disabled={busy || quickAdd.fullName.trim().length < 2}
                        onClick={() => void quickAddPlayer(team)}
                        type="button"
                      >
                        <UserPlus size={13} />Add & select
                      </button>
                    </div>
                  </div>
                )}
                <div className="mt-4 space-y-2">
                  {teamPlayers(team.id).map((registration) => {
                    const entry = lineupDraft[registration.player.id];
                    return (
                      <div className="flex min-h-[48px] items-start gap-3 rounded-xl bg-slate-50 p-3" key={registration.player.id}>
                        <input className="mt-0.5 h-5 w-5 shrink-0 rounded accent-pitch-800" checked={Boolean(entry)} disabled={!canManageMatch || lineupLocked} onChange={() => togglePlayer(registration)} type="checkbox" />
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-semibold text-pitch-950">{registration.player.fullName}</p>
                          {entry && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <select className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium" disabled={!canManageMatch || lineupLocked} value={entry.role} onChange={(event) => {
                                const nextRole = event.target.value as LineupRole;
                                const starterCount = Object.values(lineupDraft).filter((draft) => draft.teamId === registration.team.id && draft.role === 'STARTER').length;
                                if (nextRole === 'STARTER' && entry.role !== 'STARTER' && starterCount >= 11) {
                                  setError(`${registration.team.name} already has 11 starters. Remove or change one before adding another.`);
                                  return;
                                }
                                setError('');
                                setLineupDraft((current) => ({ ...current, [registration.player.id]: { ...entry, role: nextRole, isCaptain: nextRole === 'SUBSTITUTE' ? false : entry.isCaptain } }));
                              }}>
                                <option value="STARTER">Starter</option>
                                <option value="SUBSTITUTE">Substitute</option>
                              </select>
                              <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600"><input className="h-4 w-4 accent-pitch-800" checked={entry.isCaptain} disabled={!canManageMatch || lineupLocked || entry.role === 'SUBSTITUTE'} onChange={(event) => updateCaptain(registration.player.id, registration.team.id, event.target.checked)} type="checkbox" />Captain</label>
                              <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600"><input className="h-4 w-4 accent-pitch-800" checked={entry.isGoalkeeper} disabled={!canManageMatch || lineupLocked} onChange={(event) => updateGoalkeeper(registration.player.id, registration.team.id, event.target.checked)} type="checkbox" />Goalkeeper</label>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {teamPlayers(team.id).length === 0 && <p className="text-sm text-slate-400">{isAdmin ? 'No active players registered. Use Quick add player above to register them now.' : 'No active players registered. Ask an administrator to register players or use Type name during live events.'}</p>}
                </div>
              </div>
            );
          })}
        </section>

        {(matchday.phase === 'NOT_STARTED' || lineupValidation.errors.length > 0 || lineupValidation.partialNotes.length > 0 || unassignedEventCount > 0) && (
          <section className={`rounded-2xl border p-4 shadow-soft sm:p-5 ${lineupValidation.errors.length > 0 ? 'border-red-200 bg-red-50' : lineupValidation.partialNotes.length > 0 || unassignedEventCount > 0 ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
            <p className={`text-xs font-bold uppercase tracking-[0.14em] ${lineupValidation.errors.length > 0 ? 'text-red-700' : lineupValidation.partialNotes.length > 0 || unassignedEventCount > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
              {matchday.phase === 'NOT_STARTED' ? 'Lineup status' : 'Lineup notes'}
            </p>
            {lineupValidation.errors.length > 0 || lineupValidation.partialNotes.length > 0 || unassignedEventCount > 0 ? (
              <ul className={`mt-2 space-y-1 text-sm font-medium ${lineupValidation.errors.length > 0 ? 'text-red-800' : 'text-amber-800'}`}>
                {lineupValidation.errors.map((err) => <li key={err}>• {err}</li>)}
                {lineupValidation.partialNotes.map((note) => <li key={note}>• {note}</li>)}
                {unassignedEventCount > 0 && <li>• {unassignedEventCount} older event{unassignedEventCount === 1 ? ' uses' : 's use'} an unlisted name — click Assign player below once the player is in the lineup.</li>}
              </ul>
            ) : (
              <p className="mt-2 text-sm font-medium text-emerald-800">Both teams have full starting elevens and designated goalkeepers.</p>
            )}
          </section>
        )}

        {matchday.phase === 'HALF_TIME' && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-soft sm:p-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-700">Half-time</p>
            <p className="mt-2 text-sm font-medium text-amber-800">Live event entry is paused. You can still save pending lineups or link typed player names below before starting the second half.</p>
          </section>
        )}

        {matchday.status === 'IN_PROGRESS' && (matchday.phase === 'FIRST_HALF' || matchday.phase === 'SECOND_HALF') && (
          <section className="rounded-2xl border border-coral/40 bg-white p-4 shadow-soft sm:p-5">
            <div className="flex items-center gap-3">
              <Activity className="shrink-0 text-coral" size={20} />
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Live event entry</p>
                <h3 className="mt-1 text-lg font-bold text-pitch-950 sm:text-xl">Record what happens in the {matchday.phase === 'FIRST_HALF' ? 'first' : 'second'} half.</h3>
              </div>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {[matchday.homeTeam, matchday.awayTeam].map((team) => <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-sm" key={team.id}><span className="truncate font-semibold text-pitch-950">{team.name}</span><span className={`shrink-0 font-bold ${substitutionsUsed(team.id) >= 5 ? 'text-red-600' : 'text-pitch-700'}`}>Substitutions: {substitutionsUsed(team.id)}/5</span></div>)}
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <select className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.type} onChange={(event) => setEventDraft({ ...eventDraft, type: event.target.value as EventType, playerId: '', unlistedPlayerName: '', relatedPlayerId: '', unlistedRelatedPlayerName: '' })}>{eventTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select>
              <select className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.teamId} onChange={(event) => {
                const nextTeamId = event.target.value;
                const hasSelectablePlayers = matchday.lineups.some((entry) => entry.teamId === nextTeamId) || teamPlayers(nextTeamId).length > 0;
                setEventDraft({
                  ...eventDraft,
                  teamId: nextTeamId,
                  playerMode: hasSelectablePlayers ? 'LINEUP' : 'UNLISTED',
                  playerId: '',
                  unlistedPlayerName: '',
                  relatedPlayerMode: hasSelectablePlayers ? 'LINEUP' : 'UNLISTED',
                  relatedPlayerId: '',
                  unlistedRelatedPlayerName: ''
                });
              }}><option value="">Select team</option><option value={matchday.homeTeam.id}>{matchday.homeTeam.name}</option><option value={matchday.awayTeam.id}>{matchday.awayTeam.name}</option></select>
              <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" inputMode="text" pattern="[0-9]{1,2}(\+[0-9]{1,2})?" placeholder="Minute (1–25 or 25+2)" required type="text" value={eventDraft.minute} onChange={(event) => setEventDraft({ ...eventDraft, minute: event.target.value })} />
              <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" min="1" max="30" placeholder="Stoppage separately (optional)" type="number" value={eventDraft.addedTime} onChange={(event) => setEventDraft({ ...eventDraft, addedTime: event.target.value })} />

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  <span>{eventDraft.type === 'SUBSTITUTION' ? 'Player coming on' : 'Player'}</span>
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                    <button className={`rounded-md px-2 py-0.5 font-bold transition ${eventDraft.playerMode === 'LINEUP' ? 'bg-pitch-900 text-white' : 'text-slate-500'}`} onClick={() => setEventDraft((current) => ({ ...current, playerMode: 'LINEUP', unlistedPlayerName: '' }))} type="button">Roster</button>
                    <button className={`rounded-md px-2 py-0.5 font-bold transition ${eventDraft.playerMode === 'UNLISTED' ? 'bg-coral text-pitch-950' : 'text-slate-500'}`} onClick={() => setEventDraft((current) => ({ ...current, playerMode: 'UNLISTED', playerId: '' }))} type="button">Type name</button>
                  </div>
                </div>
                {eventDraft.playerMode === 'LINEUP' ? (
                  <select className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.playerId} onChange={(event) => setEventDraft({ ...eventDraft, playerId: event.target.value })}>
                    <option value="">{eventPlayers.length === 0 && autoAddRosterPlayers.length === 0 ? 'No players yet — use Type name' : 'Select player'}</option>
                    {eventPlayers.length > 0 && (
                      <optgroup label="Saved match lineup">
                        {eventPlayers.map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}
                      </optgroup>
                    )}
                    {autoAddRosterPlayers.length > 0 && (
                      <optgroup label="Team roster (adds to lineup)">
                        {autoAddRosterPlayers.map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}
                      </optgroup>
                    )}
                  </select>
                ) : (
                  <input className="min-h-[44px] w-full rounded-xl border border-coral/50 bg-coral/5 px-3 py-2.5 text-sm text-pitch-950 outline-none focus:border-coral" maxLength={120} placeholder="Type new name (adds to lineup)" type="text" value={eventDraft.unlistedPlayerName} onChange={(event) => setEventDraft({ ...eventDraft, unlistedPlayerName: event.target.value })} />
                )}
              </div>

              {(eventDraft.type === 'SUBSTITUTION' || eventDraft.type === 'GOAL') && (
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    <span>{eventDraft.type === 'GOAL' ? 'Assist (optional)' : 'Player leaving'}</span>
                    <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                      <button className={`rounded-md px-2 py-0.5 font-bold transition ${eventDraft.relatedPlayerMode === 'LINEUP' ? 'bg-pitch-900 text-white' : 'text-slate-500'}`} onClick={() => setEventDraft((current) => ({ ...current, relatedPlayerMode: 'LINEUP', unlistedRelatedPlayerName: '' }))} type="button">Roster</button>
                      <button className={`rounded-md px-2 py-0.5 font-bold transition ${eventDraft.relatedPlayerMode === 'UNLISTED' ? 'bg-coral text-pitch-950' : 'text-slate-500'}`} onClick={() => setEventDraft((current) => ({ ...current, relatedPlayerMode: 'UNLISTED', relatedPlayerId: '' }))} type="button">Type name</button>
                    </div>
                  </div>
                  {eventDraft.relatedPlayerMode === 'LINEUP' ? (
                    <select className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.relatedPlayerId} onChange={(event) => setEventDraft({ ...eventDraft, relatedPlayerId: event.target.value })}>
                      <option value="">{eventDraft.type === 'GOAL' ? 'Assist (optional)' : 'Player leaving'}</option>
                      {savedTeamRosterPlayers
                        .filter((registration) => registration.player.id !== eventDraft.playerId && activePlayerIds(eventDraft.teamId).has(registration.player.id))
                        .map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}
                      {savedStarterCountForEventTeam < 11 && unsavedTeamRosterPlayers
                        .filter((registration) => registration.player.id !== eventDraft.playerId)
                        .map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName} (adds to lineup)</option>)}
                    </select>
                  ) : (
                    <input className="min-h-[44px] w-full rounded-xl border border-coral/50 bg-coral/5 px-3 py-2.5 text-sm text-pitch-950 outline-none focus:border-coral" maxLength={120} placeholder={eventDraft.type === 'GOAL' ? 'Assister name (adds to lineup)' : 'Outgoing player name (adds to lineup)'} type="text" value={eventDraft.unlistedRelatedPlayerName} onChange={(event) => setEventDraft({ ...eventDraft, unlistedRelatedPlayerName: event.target.value })} />
                  )}
                </div>
              )}

              <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Optional note" value={eventDraft.notes} onChange={(event) => setEventDraft({ ...eventDraft, notes: event.target.value })} />
            </div>
            {eventDraft.type === 'SUBSTITUTION' && eventDraft.teamId && substitutionsUsed(eventDraft.teamId) >= 5 && <p className="mt-3 text-sm font-medium text-red-600">This team has used all five substitutions.</p>}
            <p className="mt-3 text-xs text-slate-400">Enter stoppage time directly, for example <strong>25+2</strong>, or use the separate field. Use <strong>Type name</strong> when a player is not yet on the team — they will be registered and added to the lineup automatically.</p>
            <button className="mt-4 min-h-[46px] w-full rounded-xl bg-pitch-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800 disabled:opacity-50 sm:w-auto" disabled={busy || !eventDraft.minute || !eventDraft.teamId || !eventPrimaryReady || !eventRelatedReady || (eventDraft.type === 'SUBSTITUTION' && substitutionsUsed(eventDraft.teamId) >= 5)} onClick={() => void addEvent()} type="button">Record event</button>
          </section>
        )}

        {matchday.phase !== 'NOT_STARTED' && (matchday.events.length > 0 || (matchday.status === 'IN_PROGRESS' && (matchday.phase === 'FIRST_HALF' || matchday.phase === 'SECOND_HALF'))) && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-pitch-950 sm:text-lg">Recorded match events</h3>
              {unassignedEventCount > 0 && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">{unassignedEventCount} unlisted name{unassignedEventCount === 1 ? '' : 's'}</span>}
            </div>
            <div className="mt-4 space-y-2">
              {matchday.events.map((event) => {
                const primaryName = event.player?.fullName ?? event.unlistedPlayerName ?? 'Unknown player';
                const relatedName = event.relatedPlayer?.fullName ?? event.unlistedRelatedPlayerName ?? '';
                const needsPlayerLink = (!event.player && Boolean(event.unlistedPlayerName)) || (!event.relatedPlayer && Boolean(event.unlistedRelatedPlayerName));
                const isAssigning = assigningEventId === event.id;
                const savedLineupOptions = matchday.lineups.filter((lineup) => lineup.teamId === event.team.id);
                const primaryLinkOptions = event.type === 'GOALKEEPER_SAVE'
                  ? savedLineupOptions.filter((lineup) => lineup.isGoalkeeper)
                  : event.type === 'SUBSTITUTION'
                    ? savedLineupOptions.filter((lineup) => lineup.role === 'SUBSTITUTE')
                    : savedLineupOptions;
                const canDeleteLiveEvent = canManageMatch && matchday.status === 'IN_PROGRESS' && (matchday.phase === 'FIRST_HALF' || matchday.phase === 'SECOND_HALF');
                return (
                  <div className="rounded-xl bg-slate-50 p-3 text-sm" key={event.id}>
                    <div className="flex items-start gap-3">
                      <span className="w-14 shrink-0 font-bold text-coral">{eventTimeLabel(event)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="break-words font-semibold text-pitch-950">{eventLabels[event.type]} · {primaryName}</p>
                          {needsPlayerLink && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-amber-800">Unlisted name</span>}
                        </div>
                        <p className="break-words text-xs text-slate-500">{event.team.name}{relatedName ? ` · ${relatedName}` : ''}{event.notes ? ` · ${event.notes}` : ''}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {canManageMatch && !lineupLocked && needsPlayerLink && (
                          <button
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                            disabled={busy}
                            onClick={() => {
                              if (isAssigning) {
                                setAssigningEventId(null);
                              } else {
                                setAssigningEventId(event.id);
                                setAssignDraft({ playerId: event.player?.id ?? '', relatedPlayerId: event.relatedPlayer?.id ?? '' });
                              }
                            }}
                            type="button"
                          >
                            <UserCheck size={13} />{isAssigning ? 'Cancel' : 'Assign player'}
                          </button>
                        )}
                        {canDeleteLiveEvent && <button className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600" disabled={busy} onClick={() => void removeEvent(event.id)} type="button" aria-label="Remove event"><Trash2 size={16} /></button>}
                      </div>
                    </div>
                    {isAssigning && (
                      <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                        {savedLineupOptions.length === 0 ? (
                          <p className="text-xs font-medium text-amber-800">Save {event.team.name}&apos;s lineup above before linking this event to a player.</p>
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-2">
                            <select className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium" value={assignDraft.playerId} onChange={(e) => setAssignDraft((current) => ({ ...current, playerId: e.target.value }))}>
                              <option value="">Link {primaryName} to…</option>
                              {primaryLinkOptions.map((lineup) => <option key={lineup.playerId} value={lineup.playerId}>{lineup.player.fullName}</option>)}
                            </select>
                            {(event.type === 'GOAL' || event.type === 'SUBSTITUTION') && (event.unlistedRelatedPlayerName || event.relatedPlayer) && (
                              <select className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium" value={assignDraft.relatedPlayerId} onChange={(e) => setAssignDraft((current) => ({ ...current, relatedPlayerId: e.target.value }))}>
                                <option value="">Link {relatedName || 'second player'} to…</option>
                                {savedLineupOptions.filter((lineup) => lineup.playerId !== assignDraft.playerId).map((lineup) => <option key={lineup.playerId} value={lineup.playerId}>{lineup.player.fullName}</option>)}
                              </select>
                            )}
                          </div>
                        )}
                        {savedLineupOptions.length > 0 && (
                          <button className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pitch-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-pitch-800 disabled:opacity-50" disabled={busy || !assignDraft.playerId} onClick={() => void assignEventPlayer(event)} type="button">
                            <UserCheck size={13} />Save player link
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {matchday.events.length === 0 && <p className="text-sm text-slate-400">No live events recorded yet.</p>}
            </div>
          </section>
        )}
      </>}
    </div>
  );
}
