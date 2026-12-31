'use client';

import {
  CalendarDays,
  Check,
  Clock3,
  Globe2,
  Handshake,
  MapPin,
  Pause,
  Play,
  Save,
  Square,
  Trash2
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getStoredAuthToken, getStoredAuthUser, type StoredAuthUser } from '../../../lib/api-client';
import { formatMatchEventTime, parseMatchTimeInput } from '../../../lib/match-time';

type FixtureStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'POSTPONED' | 'CANCELLED';
type MatchPhase = 'NOT_STARTED' | 'FIRST_HALF' | 'HALF_TIME' | 'SECOND_HALF' | 'FULL_TIME';
type FriendlyTeamSide = 'HOME' | 'AWAY';

interface FriendlyEvent {
  id: string;
  side: FriendlyTeamSide;
  type: 'GOAL';
  period: 'FIRST_HALF' | 'SECOND_HALF';
  minute: number;
  addedTime: number | null;
  scorerName: string | null;
  notes: string | null;
}

interface FriendlyMatch {
  id: string;
  homeTeamName: string;
  awayTeamName: string;
  matchDate: string | null;
  kickOffTime: string | null;
  venue: string | null;
  status: FixtureStatus;
  phase: MatchPhase;
  isPublished: boolean;
  result: { homeGoals: number; awayGoals: number } | null;
  events?: FriendlyEvent[];
}

interface FriendlyDraft {
  homeTeamName: string;
  awayTeamName: string;
  matchDate: string;
  kickOffTime: string;
  venue: string;
}

interface EventDraft {
  side: FriendlyTeamSide;
  minute: string;
  addedTime: string;
  scorerName: string;
  notes: string;
}

const initialDraft: FriendlyDraft = { homeTeamName: '', awayTeamName: '', matchDate: '', kickOffTime: '', venue: '' };
const initialEventDraft: EventDraft = { side: 'HOME', minute: '', addedTime: '', scorerName: '', notes: '' };

function phaseLabel(phase: MatchPhase): string {
  return phase === 'NOT_STARTED' ? 'Not started' : phase === 'FIRST_HALF' ? 'First half' : phase === 'HALF_TIME' ? 'Half-time' : phase === 'SECOND_HALF' ? 'Second half' : 'Full-time';
}

function eventTime(event: FriendlyEvent): string {
  return formatMatchEventTime(event.period, event.minute, event.addedTime);
}

function dateInputValue(value: string | null): string {
  return value ? value.slice(0, 10) : '';
}

function canManage(user: StoredAuthUser | null): boolean {
  return Boolean(user?.roles.some((role) => ['SUPER_ADMIN', 'COMMITTEE_ADMIN', 'RESULT_RECORDER'].includes(role)));
}

export default function FriendlyMatchesPage() {
  const [matches, setMatches] = useState<FriendlyMatch[]>([]);
  const [currentUser, setCurrentUser] = useState<StoredAuthUser | null>(null);
  const [createDraft, setCreateDraft] = useState<FriendlyDraft>(initialDraft);
  const [drafts, setDrafts] = useState<Record<string, FriendlyDraft>>({});
  const [eventDrafts, setEventDrafts] = useState<Record<string, EventDraft>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const canEdit = canManage(currentUser);

  async function refresh(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) {
      window.location.href = '/login';
      return;
    }
    setLoading(true);
    try {
      const [friendlyMatches, authUser] = await Promise.all([
        apiRequest<FriendlyMatch[]>('/friendly-matches', undefined, token),
        apiRequest<StoredAuthUser>('/auth/me', undefined, token)
      ]);
      setMatches(friendlyMatches);
      setCurrentUser(authUser);
      window.localStorage.setItem('otwetiri_auth_user', JSON.stringify(authUser));
      const nextDrafts: Record<string, FriendlyDraft> = {};
      friendlyMatches.forEach((match) => {
        nextDrafts[match.id] = {
          homeTeamName: match.homeTeamName,
          awayTeamName: match.awayTeamName,
          matchDate: dateInputValue(match.matchDate),
          kickOffTime: match.kickOffTime ?? '',
          venue: match.venue ?? ''
        };
      });
      setDrafts(nextDrafts);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Friendly matches could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function updateCreate(field: keyof FriendlyDraft, value: string): void {
    setCreateDraft((current) => ({ ...current, [field]: value }));
  }

  function updateDraft(id: string, field: keyof FriendlyDraft, value: string): void {
    setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? initialDraft), [field]: value } }));
  }

  function updateEventDraft(id: string, field: keyof EventDraft, value: string): void {
    setEventDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? initialEventDraft), [field]: value } }));
  }

  async function createMatch(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canEdit) return;
    if (!createDraft.homeTeamName.trim() || !createDraft.awayTeamName.trim()) {
      setError('Enter both team names before creating the friendly match.');
      return;
    }
    setBusyId('create');
    setMessage('');
    setError('');
    try {
      await apiRequest('/friendly-matches', { method: 'POST', body: JSON.stringify({ ...createDraft, matchDate: createDraft.matchDate || null, kickOffTime: createDraft.kickOffTime || null, venue: createDraft.venue || null }) }, token);
      setCreateDraft(initialDraft);
      setMessage('Friendly match created.');
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Friendly match could not be created.');
    } finally {
      setBusyId('');
    }
  }

  async function saveMatch(match: FriendlyMatch): Promise<void> {
    const token = getStoredAuthToken();
    const draft = drafts[match.id];
    if (!token || !draft || !canEdit) return;
    setBusyId(match.id);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/friendly-matches/${match.id}`, { method: 'PATCH', body: JSON.stringify({ ...draft, matchDate: draft.matchDate || null, kickOffTime: draft.kickOffTime || null, venue: draft.venue || null }) }, token);
      setMessage('Friendly match details saved.');
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Friendly match could not be updated.');
    } finally {
      setBusyId('');
    }
  }

  async function publishMatch(match: FriendlyMatch): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canEdit) return;
    setBusyId(match.id);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/friendly-matches/${match.id}/publish`, { method: 'POST' }, token);
      setMessage('Friendly match published to the public pages.');
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Friendly match could not be published.');
    } finally {
      setBusyId('');
    }
  }

  async function changePhase(match: FriendlyMatch, endpoint: 'start' | 'half-time' | 'second-half' | 'full-time'): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canEdit) return;
    setBusyId(match.id);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/friendly-matches/${match.id}/${endpoint}`, { method: 'POST' }, token);
      setMessage(endpoint === 'start' ? 'Friendly match started.' : endpoint === 'half-time' ? 'First half ended.' : endpoint === 'second-half' ? 'Second half started.' : 'Friendly match ended.');
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The friendly match phase could not be changed.');
    } finally {
      setBusyId('');
    }
  }

  async function recordGoal(match: FriendlyMatch): Promise<void> {
    const token = getStoredAuthToken();
    const draft = eventDrafts[match.id] ?? initialEventDraft;
    const parsedMatchTime = parseMatchTimeInput(draft.minute, draft.addedTime);
    if (!token || !parsedMatchTime) {
      setError('Enter a valid minute from 1 to 25, optionally in the form 25+2.');
      return;
    }
    setBusyId(`event-${match.id}`);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/friendly-matches/${match.id}/events`, {
        method: 'POST',
        body: JSON.stringify({ type: 'GOAL', side: draft.side, minute: parsedMatchTime.minute, addedTime: parsedMatchTime.addedTime, scorerName: draft.scorerName || undefined, notes: draft.notes || undefined })
      }, token);
      setMessage('Friendly-match goal recorded.');
      setEventDrafts((current) => ({ ...current, [match.id]: { ...draft, minute: '', addedTime: '', scorerName: '', notes: '' } }));
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The goal could not be recorded.');
    } finally {
      setBusyId('');
    }
  }

  async function removeGoal(eventId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !canEdit) return;
    setBusyId(eventId);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/friendly-matches/events/${eventId}`, { method: 'DELETE' }, token);
      setMessage('Goal removed and the friendly score recalculated.');
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The goal could not be removed.');
    } finally {
      setBusyId('');
    }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading friendly matches…</div>;

  return (
    <div className="space-y-6">
      <section>
        <p className="text-sm font-semibold text-coral">Additional matchday operations</p>
        <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Friendly matches.</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">Record matches outside the official tournament. No team sheets are required, and friendly goals never affect league tables or official player statistics.</p>
      </section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}

      {canEdit && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:p-6">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4"><Handshake className="text-coral" size={22} /><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">New friendly match</p><h3 className="mt-1 text-xl font-bold text-pitch-950">Create a simple match record.</h3></div></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Home team" value={createDraft.homeTeamName} onChange={(event) => updateCreate('homeTeamName', event.target.value)} />
            <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Away team" value={createDraft.awayTeamName} onChange={(event) => updateCreate('awayTeamName', event.target.value)} />
            <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" type="date" value={createDraft.matchDate} onChange={(event) => updateCreate('matchDate', event.target.value)} />
            <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" type="time" value={createDraft.kickOffTime} onChange={(event) => updateCreate('kickOffTime', event.target.value)} />
            <input className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm" placeholder="Venue (optional)" value={createDraft.venue} onChange={(event) => updateCreate('venue', event.target.value)} />
          </div>
          <button className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busyId === 'create'} onClick={() => void createMatch()} type="button"><Handshake size={16} />Create friendly match</button>
        </section>
      )}

      {matches.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No friendly matches have been created yet.</section>
      ) : (
        <section className="space-y-5">
          {matches.map((match) => {
            const draft = drafts[match.id] ?? initialDraft;
            const eventDraft = eventDrafts[match.id] ?? initialEventDraft;
            const active = match.phase === 'FIRST_HALF' || match.phase === 'SECOND_HALF';
            return (
              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft" key={match.id}>
                <div className="bg-pitch-900 p-4 text-white sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-coral/20 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-coral">Friendly match</span><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/70">{phaseLabel(match.phase)}</span>{match.isPublished && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-200"><Globe2 size={13} />Published</span>}</div><span className="text-xs font-semibold text-white/60">{match.status.replaceAll('_', ' ')}</span></div>
                  <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center sm:gap-4"><span className="break-words text-base font-bold sm:text-2xl">{match.homeTeamName}</span><span className="whitespace-nowrap rounded-xl bg-white/10 px-3 py-1.5 text-2xl font-bold text-coral sm:text-3xl">{match.result?.homeGoals ?? 0} – {match.result?.awayGoals ?? 0}</span><span className="break-words text-base font-bold sm:text-2xl">{match.awayTeamName}</span></div>
                  <p className="mt-3 text-center text-xs text-white/50">{match.venue || 'Venue TBA'} · {match.kickOffTime || 'Kick-off time TBA'}</p>
                  {canEdit && <div className="mt-5 flex flex-wrap gap-2">{match.phase === 'NOT_STARTED' && <button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-coral px-4 py-2 text-sm font-bold text-pitch-950 disabled:opacity-50" disabled={busyId === match.id} onClick={() => void changePhase(match, 'start')} type="button"><Play size={16} />Start first half</button>}{match.phase === 'FIRST_HALF' && <button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-coral px-4 py-2 text-sm font-bold text-pitch-950 disabled:opacity-50" disabled={busyId === match.id} onClick={() => void changePhase(match, 'half-time')} type="button"><Pause size={16} />End first half</button>}{match.phase === 'HALF_TIME' && <button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-coral px-4 py-2 text-sm font-bold text-pitch-950 disabled:opacity-50" disabled={busyId === match.id} onClick={() => void changePhase(match, 'second-half')} type="button"><Play size={16} />Start second half</button>}{match.phase === 'SECOND_HALF' && <button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-coral px-4 py-2 text-sm font-bold text-pitch-950 disabled:opacity-50" disabled={busyId === match.id} onClick={() => void changePhase(match, 'full-time')} type="button"><Square size={16} />End match</button>}{!match.isPublished && <button className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busyId === match.id} onClick={() => void publishMatch(match)} type="button"><Globe2 size={16} />Publish</button>}</div>}
                </div>

                {canEdit && match.phase === 'NOT_STARTED' && (
                  <div className="border-b border-slate-100 p-4 sm:p-6">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Match details</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" value={draft.homeTeamName} onChange={(event) => updateDraft(match.id, 'homeTeamName', event.target.value)} /><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" value={draft.awayTeamName} onChange={(event) => updateDraft(match.id, 'awayTeamName', event.target.value)} /><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" type="date" value={draft.matchDate} onChange={(event) => updateDraft(match.id, 'matchDate', event.target.value)} /><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" type="time" value={draft.kickOffTime} onChange={(event) => updateDraft(match.id, 'kickOffTime', event.target.value)} /><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Venue" value={draft.venue} onChange={(event) => updateDraft(match.id, 'venue', event.target.value)} /></div>
                    <button className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-pitch-900 disabled:opacity-50" disabled={busyId === match.id} onClick={() => void saveMatch(match)} type="button"><Save size={15} />Save details</button>
                  </div>
                )}

                {active && (
                  <div className="border-b border-slate-100 p-4 sm:p-6">
                    <div className="flex items-center gap-2"><Clock3 className="text-coral" size={18} /><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Live goal entry</p><p className="mt-1 text-sm text-slate-500">Record the actual goal time. Scorer name is optional.</p></div></div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><select className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={eventDraft.side} onChange={(event) => updateEventDraft(match.id, 'side', event.target.value)}><option value="HOME">{match.homeTeamName}</option><option value="AWAY">{match.awayTeamName}</option></select><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" inputMode="text" pattern="[0-9]{1,2}(\+[0-9]{1,2})?" placeholder="Minute (1–25 or 25+2)" type="text" value={eventDraft.minute} onChange={(event) => updateEventDraft(match.id, 'minute', event.target.value)} /><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" min="1" max="30" placeholder="Stoppage separately (optional)" type="number" value={eventDraft.addedTime} onChange={(event) => updateEventDraft(match.id, 'addedTime', event.target.value)} /><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Scorer (optional)" value={eventDraft.scorerName} onChange={(event) => updateEventDraft(match.id, 'scorerName', event.target.value)} /><input className="min-h-[42px] rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Note (optional)" value={eventDraft.notes} onChange={(event) => updateEventDraft(match.id, 'notes', event.target.value)} /></div>
                    <p className="mt-3 text-xs text-slate-400">Enter stoppage time directly, for example <strong>25+2</strong>, or use the separate field.</p>
                    <button className="mt-3 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-pitch-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busyId === `event-${match.id}` || !eventDraft.minute} onClick={() => void recordGoal(match)} type="button"><Check size={16} />Record goal</button>
                  </div>
                )}

                {(match.events?.length ?? 0) > 0 && <div className="space-y-2 p-4 sm:p-6">{match.events?.map((event) => <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={event.id}><span className="w-14 shrink-0 font-bold text-coral">{eventTime(event)}</span><div className="min-w-0 flex-1"><p className="font-semibold text-pitch-950">Goal · {event.side === 'HOME' ? match.homeTeamName : match.awayTeamName}</p><p className="text-xs text-slate-500">{event.scorerName || 'Scorer not recorded'}{event.notes ? ` · ${event.notes}` : ''}</p></div>{canEdit && active && <button className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600" disabled={busyId === event.id} onClick={() => void removeGoal(event.id)} type="button" aria-label="Remove friendly goal"><Trash2 size={15} /></button>}</div>)}</div>}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
