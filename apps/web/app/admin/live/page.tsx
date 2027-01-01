'use client';

import Link from 'next/link';
import { Activity, ArrowLeft, ChevronDown, CloudUpload, Pause, Play, RefreshCw, Save, Square, Trash2, WifiOff, X } from 'lucide-react';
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
interface Event { id: string; type: EventType; period: 'FIRST_HALF' | 'SECOND_HALF'; minute: number; addedTime: number | null; notes: string | null; createdAt: string; team: Team; player: { id: string; fullName: string } | null; relatedPlayer: { id: string; fullName: string } | null; }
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

function parseQueuedEventBody(body: string): { type?: string; minute?: number; addedTime?: number; notes?: string } {
  try {
    return JSON.parse(body) as { type?: string; minute?: number; addedTime?: number; notes?: string };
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
  const [eventDraft, setEventDraft] = useState({ type: 'GOAL' as EventType, teamId: '', playerId: '', relatedPlayerId: '', minute: '', addedTime: '', notes: '' });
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
  const lineupLocked = Boolean(matchday && matchday.status !== 'SCHEDULED' && matchday.status !== 'POSTPONED');
  const fixtures = useMemo(() => tournament?.competitions.flatMap((competition) => competition.fixtures.map((fixture) => ({ ...fixture, code: competition.code }))) ?? [], [tournament]);
  const selectedFixture = fixtures.find((fixture) => fixture.id === selectedFixtureId);
  const teamPlayers = (teamId: string) => roster.filter((registration) => registration.status === 'ACTIVE' && registration.team.id === teamId);
  const selectedTeamPlayers = teamPlayers(eventDraft.teamId).filter((registration) => lineupDraft[registration.player.id]);
  function activePlayerIds(teamId: string): Set<string> {
    const activePlayers = new Set(Object.values(lineupDraft).filter((entry) => entry.teamId === teamId && entry.role === 'STARTER').map((entry) => entry.playerId));
    matchday?.events
      .filter((event) => event.team.id === teamId && event.type === 'SUBSTITUTION')
      .sort((left, right) => eventSortValue(left) - eventSortValue(right))
      .forEach((event) => {
        if (event.relatedPlayer) activePlayers.delete(event.relatedPlayer.id);
        if (event.player) activePlayers.add(event.player.id);
      });
    return activePlayers;
  }
  const lineupValidation = useMemo(() => {
    if (!matchday) return { issues: [] as string[] };
    const issues: string[] = [];
    for (const team of [matchday.homeTeam, matchday.awayTeam]) {
      const entries = Object.values(lineupDraft).filter((entry) => entry.teamId === team.id);
      const starters = entries.filter((entry) => entry.role === 'STARTER');
      const startingGoalkeepers = starters.filter((entry) => entry.isGoalkeeper);
      const captains = entries.filter((entry) => entry.isCaptain);
      if (starters.length !== 11) issues.push(`${team.name}: select exactly 11 starters (${starters.length}/11 selected)`);
      if (startingGoalkeepers.length !== 1) issues.push(`${team.name}: designate exactly one starting goalkeeper`);
      if (captains.length > 1) issues.push(`${team.name}: select only one captain`);
    }
    return { issues };
  }, [lineupDraft, matchday]);
  const eventPlayers = eventDraft.type === 'GOALKEEPER_SAVE'
    ? selectedTeamPlayers.filter((registration) => activePlayerIds(eventDraft.teamId).has(registration.player.id) && lineupDraft[registration.player.id]?.isGoalkeeper)
    : eventDraft.type === 'SUBSTITUTION'
      ? selectedTeamPlayers.filter((registration) => lineupDraft[registration.player.id]?.role === 'SUBSTITUTE' && !activePlayerIds(eventDraft.teamId).has(registration.player.id))
      : selectedTeamPlayers.filter((registration) => activePlayerIds(eventDraft.teamId).has(registration.player.id));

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
      const firstFixture = selectedFixtureId || selectDefaultFixtureId(detail.competitions);
      setSelectedFixtureId(firstFixture);
      const fixture = detail.competitions.flatMap((competition) => competition.fixtures).find((item) => item.id === firstFixture);
      if (firstFixture && fixture) await loadFixture(firstFixture, token, fixture);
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
      if (token && selectedFixtureId) void loadFixture(selectedFixtureId, token).catch(() => setError('The matchday console could not refresh after offline sync.'));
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

  async function saveLineup(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch) return;
    if (lineupValidation.issues.length > 0) {
      setError(lineupValidation.issues.join(' · '));
      return;
    }
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/lineup`, { method: 'POST', body: JSON.stringify({ entries: Object.values(lineupDraft) }) }, token);
      setMessage('Match-day lineup saved.');
      await loadFixture(selectedFixtureId, token);
    } catch (error) { setError(error instanceof Error ? error.message : 'Lineup could not be saved. Check active registrations and captain selections.'); } finally { setBusy(false); }
  }

  async function startMatch(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !selectedFixtureId || !canManageMatch) return;
    if (lineupValidation.issues.length > 0) {
      setError(lineupValidation.issues.join(' · '));
      return;
    }
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/start`, { method: 'POST' }, token);
      setMessage('Match started. Live events can now be recorded.');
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
    setBusy(true); setMessage(''); setError('');
    try {
      await apiRequest(`/fixtures/${selectedFixtureId}/events`, { method: 'POST', body: JSON.stringify({ ...eventDraft, minute: parsedMatchTime.minute, addedTime: parsedMatchTime.addedTime, relatedPlayerId: eventDraft.relatedPlayerId || undefined, notes: eventDraft.notes || undefined }) }, token);
      setMessage('Live event recorded with the match time and player statistics updated.');
      await loadFixture(selectedFixtureId, token);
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

  async function removeEvent(eventId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canManageMatch) return;
    setBusy(true);
    try { await apiRequest(`/match-events/${eventId}`, { method: 'DELETE' }, token); await loadFixture(selectedFixtureId, token); setMessage('Event removed and score/statistics recalculated.'); } catch (error) { setError(error instanceof Error ? error.message : 'The event could not be removed.'); } finally { setBusy(false); }
  }

  function substitutionsUsed(teamId: string): number {
    return matchday?.events.filter((event) => event.type === 'SUBSTITUTION' && event.team.id === teamId).length ?? 0;
  }

  function clearEventDraft(): void {
    setEventDraft((current) => ({ ...current, playerId: '', relatedPlayerId: '', minute: '', addedTime: '', notes: '' }));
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
                        {labelType}{minuteLabel ? ` · ${minuteLabel}` : ''}{payload.notes ? ` · ${payload.notes}` : ''}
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
                <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy || lineupLocked || lineupValidation.issues.length > 0} onClick={() => void saveLineup()} type="button"><Save size={16} />Save lineup</button>
                <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold text-white transition disabled:opacity-40 sm:w-auto" disabled={busy || lineupValidation.issues.length > 0} onClick={() => void startMatch()} type="button"><Play size={16} />Start first half</button>
              </>}
              {matchday.phase === 'FIRST_HALF' && <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy} onClick={() => void changeMatchPhase('half-time', 'First half ended. Match is now at half-time.')} type="button"><Pause size={16} />End first half</button>}
              {matchday.phase === 'HALF_TIME' && <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy} onClick={() => void changeMatchPhase('second-half', 'Second half started.')} type="button"><Play size={16} />Start second half</button>}
              {matchday.phase === 'SECOND_HALF' && <button className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-bold text-pitch-950 transition disabled:opacity-50 sm:w-auto" disabled={busy} onClick={() => void changeMatchPhase('full-time', 'Match ended. Enter and submit the official result.')} type="button"><Square size={16} />End match</button>}
            </div>
          )}
        </section>

        <section className="grid gap-5 lg:grid-cols-2 lg:gap-6">
          {[matchday.homeTeam, matchday.awayTeam].map((team) => (
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-5" key={team.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">{team.suburbName}</p>
                  <h3 className="mt-1 break-words text-lg font-bold text-pitch-950 sm:text-xl">{team.name}</h3>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">{teamPlayers(team.id).filter((item) => lineupDraft[item.player.id]).length} selected</span>
              </div>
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
                {teamPlayers(team.id).length === 0 && <p className="text-sm text-slate-400">No active players registered.</p>}
              </div>
            </div>
          ))}
        </section>

        {matchday.phase === 'NOT_STARTED' && (
          <section className={`rounded-2xl border p-4 shadow-soft sm:p-5 ${lineupValidation.issues.length > 0 ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
            <p className={`text-xs font-bold uppercase tracking-[0.14em] ${lineupValidation.issues.length > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>Lineup readiness</p>
            {lineupValidation.issues.length > 0 ? <ul className="mt-2 space-y-1 text-sm font-medium text-amber-800">{lineupValidation.issues.map((issue) => <li key={issue}>• {issue}</li>)}</ul> : <p className="mt-2 text-sm font-medium text-emerald-800">Both teams have valid starting elevens and designated goalkeepers.</p>}
          </section>
        )}

        {matchday.phase === 'HALF_TIME' && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-soft sm:p-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-700">Half-time</p>
            <p className="mt-2 text-sm font-medium text-amber-800">Live event entry is paused. Confirm the break, then start the second half when play resumes.</p>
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
              <select className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.type} onChange={(event) => setEventDraft({ ...eventDraft, type: event.target.value as EventType, playerId: '', relatedPlayerId: '' })}>{eventTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select>
              <select className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.teamId} onChange={(event) => setEventDraft({ ...eventDraft, teamId: event.target.value, playerId: '', relatedPlayerId: '' })}><option value="">Select team</option><option value={matchday.homeTeam.id}>{matchday.homeTeam.name}</option><option value={matchday.awayTeam.id}>{matchday.awayTeam.name}</option></select>
               <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" inputMode="text" pattern="[0-9]{1,2}(\+[0-9]{1,2})?" placeholder="Minute (1–25 or 25+2)" required type="text" value={eventDraft.minute} onChange={(event) => setEventDraft({ ...eventDraft, minute: event.target.value })} />
               <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" min="1" max="30" placeholder="Stoppage separately (optional)" type="number" value={eventDraft.addedTime} onChange={(event) => setEventDraft({ ...eventDraft, addedTime: event.target.value })} />
              <select className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.playerId} onChange={(event) => setEventDraft({ ...eventDraft, playerId: event.target.value })}><option value="">{eventDraft.type === 'SUBSTITUTION' && eventDraft.teamId && eventPlayers.length === 0 ? 'No substitutes saved' : 'Select player'}</option>{eventPlayers.map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}</select>
              {(eventDraft.type === 'SUBSTITUTION' || eventDraft.type === 'GOAL') && <select className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" value={eventDraft.relatedPlayerId} onChange={(event) => setEventDraft({ ...eventDraft, relatedPlayerId: event.target.value })}><option value="">{eventDraft.type === 'GOAL' ? 'Assist (optional)' : 'Player leaving'}</option>{selectedTeamPlayers.filter((registration) => registration.player.id !== eventDraft.playerId && (eventDraft.type !== 'SUBSTITUTION' || activePlayerIds(eventDraft.teamId).has(registration.player.id))).map((registration) => <option key={registration.player.id} value={registration.player.id}>{registration.player.fullName}</option>)}</select>}
              <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Optional note" value={eventDraft.notes} onChange={(event) => setEventDraft({ ...eventDraft, notes: event.target.value })} />
            </div>
            {eventDraft.type === 'SUBSTITUTION' && eventDraft.teamId && eventPlayers.length === 0 && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-800">No substitute players were saved for this team. Select bench players in the lineup before starting the match.</p>}
            {eventDraft.type === 'SUBSTITUTION' && eventDraft.teamId && substitutionsUsed(eventDraft.teamId) >= 5 && <p className="mt-3 text-sm font-medium text-red-600">This team has used all five substitutions.</p>}
             <p className="mt-3 text-xs text-slate-400">Enter stoppage time directly, for example <strong>25+2</strong>, or use the separate field.</p>
             <button className="mt-4 min-h-[46px] w-full rounded-xl bg-pitch-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-800 disabled:opacity-50 sm:w-auto" disabled={busy || !eventDraft.minute || !eventDraft.teamId || !eventDraft.playerId || (eventDraft.type === 'SUBSTITUTION' && substitutionsUsed(eventDraft.teamId) >= 5)} onClick={() => void addEvent()} type="button">Record event</button>
            <div className="mt-6 space-y-2">
              {matchday.events.map((event) => (
                <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={event.id}>
                  <span className="w-14 shrink-0 font-bold text-coral">{eventTimeLabel(event)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold text-pitch-950">{eventLabels[event.type]} · {event.player?.fullName}</p>
                    <p className="break-words text-xs text-slate-500">{event.team.name}{event.relatedPlayer ? ` · ${event.relatedPlayer.fullName}` : ''}{event.notes ? ` · ${event.notes}` : ''}</p>
                  </div>
                  {canManageMatch && <button className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600" disabled={busy} onClick={() => void removeEvent(event.id)} type="button" aria-label="Remove event"><Trash2 size={16} /></button>}
                </div>
              ))}
              {matchday.events.length === 0 && <p className="text-sm text-slate-400">No live events recorded yet.</p>}
            </div>
          </section>
        )}
      </>}
    </div>
  );
}
