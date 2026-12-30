'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock3,
  Globe2,
  LockKeyhole,
  MapPin,
  RefreshCw,
  Save,
  Shuffle
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken } from '../../../lib/api-client';

type FixtureStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'AWAITING_RESULT' | 'COMPLETED' | 'POSTPONED' | 'CANCELLED';

interface Team {
  id: string;
  name: string;
  suburbName: string;
}

interface Fixture {
  id: string;
  matchNumber: number;
  matchDate: string | null;
  kickOffTime: string | null;
  venue: string | null;
  status: FixtureStatus;
  phase: 'NOT_STARTED' | 'FIRST_HALF' | 'HALF_TIME' | 'SECOND_HALF' | 'FULL_TIME';
  isPublished: boolean;
  homeTeam: Team;
  awayTeam: Team;
}

interface Competition {
  id: string;
  name: string;
  code: 'JUNIOR' | 'SENIOR';
  teams: Team[];
  ballot: { status: 'DRAFT' | 'CONFIRMED' } | null;
  fixtures: Fixture[];
}

interface Tournament {
  id: string;
  name: string;
  location: string | null;
  competitions: Competition[];
}

interface FixtureDraft {
  matchDate: string;
  kickOffTime: string;
  venue: string;
  status: FixtureStatus;
}

const fixtureStatuses: { value: FixtureStatus; label: string }[] = [
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'POSTPONED', label: 'Postponed' },
  { value: 'CANCELLED', label: 'Cancelled' }
];

function fixtureStatusLabel(status: FixtureStatus): string {
  return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase());
}

function matchLabel(matchNumber: number): string {
  const suffix = matchNumber === 1 ? 'st' : matchNumber === 2 ? 'nd' : matchNumber === 3 ? 'rd' : 'th';
  return `${matchNumber}${suffix} Match`;
}

function dateInputValue(value: string | null): string {
  return value ? value.slice(0, 10) : '';
}

function initialDraft(fixture: Fixture): FixtureDraft {
  return {
    matchDate: dateInputValue(fixture.matchDate),
    kickOffTime: fixture.kickOffTime ?? '',
    venue: fixture.venue ?? '',
    status: fixture.status
  };
}

export default function FixturesPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [drafts, setDrafts] = useState<Record<string, FixtureDraft>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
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
      if (tournaments.length === 0) {
        setTournament(null);
        return;
      }
      const selectedTournamentId = getPreferredTournamentId(tournaments);
      if (!selectedTournamentId) {
        setTournament(null);
        return;
      }
      const detail = await apiRequest<Tournament>(`/tournaments/${selectedTournamentId}`, undefined, token);
      setTournament(detail);
      const nextDrafts: Record<string, FixtureDraft> = {};
      for (const competition of detail.competitions) {
        for (const fixture of competition.fixtures ?? []) {
          nextDrafts[fixture.id] = initialDraft(fixture);
        }
      }
      setDrafts(nextDrafts);
    } catch {
      setError('Could not load fixtures. Confirm the API is running and sign in again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function updateDraft(fixtureId: string, field: keyof FixtureDraft, value: string): void {
    setDrafts((current) => ({
      ...current,
      [fixtureId]: { ...current[fixtureId], [field]: value } as FixtureDraft
    }));
  }

  async function generateFixtures(competitionId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setBusyId(competitionId);
    setMessage('');
    setError('');
    try {
      await apiRequest<Fixture[]>(`/competitions/${competitionId}/fixtures/generate`, { method: 'POST' }, token);
      setMessage('Official fixtures generated in the required six-match order.');
      await refresh();
    } catch {
      setError('Fixtures could not be generated. Confirm the ballot is locked and all four teams have numbers.');
    } finally {
      setBusyId('');
    }
  }

  async function saveFixture(fixture: Fixture): Promise<void> {
    const token = getStoredAuthToken();
    const draft = drafts[fixture.id];
    if (!token || !draft) return;
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      await apiRequest<Fixture>(`/fixtures/${fixture.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          matchDate: draft.matchDate || null,
          kickOffTime: draft.kickOffTime || null,
          venue: draft.venue || null,
          status: draft.status
        })
      }, token);
      setMessage(`${matchLabel(fixture.matchNumber)} updated.`);
      await refresh();
    } catch {
      setError('Fixture changes could not be saved. Check the date, time, and venue values.');
    } finally {
      setBusyId('');
    }
  }

  async function publishFixture(fixture: Fixture): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      await apiRequest<Fixture>(`/fixtures/${fixture.id}/publish`, { method: 'POST' }, token);
      setMessage(`${matchLabel(fixture.matchNumber)} is now published.`);
      await refresh();
    } catch {
      setError('A fixture needs a date, kick-off time, and venue before it can be published.');
    } finally {
      setBusyId('');
    }
  }

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading fixtures…</div>;
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/ballots"><ArrowLeft size={16} />Back to balloting</Link>
          <p className="mt-6 text-sm font-semibold text-coral">Fixture scheduling</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Prepare the official matchday.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Generate the fixed round-robin order, schedule each match, and publish fixtures when the details are ready.</p>
        </div>
        <button className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" onClick={() => void refresh()} type="button"><RefreshCw size={16} />Refresh fixtures</button>
      </section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      {!tournament ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <CalendarDays className="mx-auto text-slate-300" size={28} />
          <p className="mt-4 font-semibold text-pitch-950">Create a tournament first</p>
          <Link className="mt-4 inline-flex text-sm font-semibold text-pitch-700" href="/admin/setup">Open tournament setup <ArrowLeft className="ml-2 rotate-180" size={16} /></Link>
        </div>
      ) : (
        <div className="space-y-6">
          {tournament.competitions.map((competition) => {
            const confirmed = competition.ballot?.status === 'CONFIRMED';
            return (
              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft" key={competition.id}>
                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code} competition</p>
                    <h3 className="mt-2 text-xl font-bold text-pitch-950">{competition.name}</h3>
                    <p className="mt-1 text-sm text-slate-500">{competition.fixtures.length}/6 official fixtures generated</p>
                  </div>
                  {competition.fixtures.length === 0 && (
                    <button className="inline-flex items-center gap-2 self-start rounded-xl bg-pitch-900 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={!confirmed || busyId === competition.id} onClick={() => void generateFixtures(competition.id)} type="button">
                      <Shuffle size={16} />{confirmed ? 'Generate fixtures' : 'Confirm ballot first'}
                    </button>
                  )}
                  {competition.fixtures.length === 6 && <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700"><Check size={14} />Order generated</span>}
                </div>
                {competition.fixtures.length === 0 ? (
                  <div className="mt-6 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">Generate fixtures after the {confirmed ? 'confirmed' : 'locked'} ballot is ready.</div>
                ) : (
                  <div className="mt-5 space-y-4">
                    {competition.fixtures.map((fixture) => {
                      const draft = drafts[fixture.id] ?? initialDraft(fixture);
                      const scheduleLocked = fixture.phase !== 'NOT_STARTED';
                      return (
                        <div className="rounded-2xl border border-slate-200 p-5" key={fixture.id}>
                          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-pitch-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-pitch-700">{matchLabel(fixture.matchNumber)}</span>
                                {fixture.isPublished ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700"><Globe2 size={13} />Published</span> : <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-500">Draft</span>}
                              </div>
                              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold text-pitch-950">
                                <span>{fixture.homeTeam.name}</span><span className="text-slate-300">vs</span><span>{fixture.awayTeam.name}</span>
                              </div>
                              <p className="mt-1 text-xs text-slate-400">{fixture.homeTeam.suburbName} · {fixture.awayTeam.suburbName}</p>
                            </div>
                            {fixture.isPublished && <LockKeyhole className="shrink-0 text-emerald-600" size={19} />}
                          </div>
                          <div className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 xl:grid-cols-4">
                            <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400"><span className="inline-flex items-center gap-1"><CalendarDays size={13} />Date</span><input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500 disabled:cursor-not-allowed disabled:bg-slate-50" disabled={scheduleLocked} type="date" value={draft.matchDate} onChange={(event) => updateDraft(fixture.id, 'matchDate', event.target.value)} /></label>
                            <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400"><span className="inline-flex items-center gap-1"><Clock3 size={13} />Kick-off</span><input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500 disabled:cursor-not-allowed disabled:bg-slate-50" disabled={scheduleLocked} type="time" value={draft.kickOffTime} onChange={(event) => updateDraft(fixture.id, 'kickOffTime', event.target.value)} /></label>
                            <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400"><span className="inline-flex items-center gap-1"><MapPin size={13} />Venue</span><input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500 disabled:cursor-not-allowed disabled:bg-slate-50" disabled={scheduleLocked} placeholder="Match venue" value={draft.venue} onChange={(event) => updateDraft(fixture.id, 'venue', event.target.value)} /></label>
                            <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400"><span>Status</span>{scheduleLocked ? <span className="mt-2 flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium normal-case tracking-normal text-slate-500">{fixtureStatusLabel(fixture.status)} · managed by matchday</span> : <select className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500" value={draft.status} onChange={(event) => updateDraft(fixture.id, 'status', event.target.value)}>{fixtureStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select>}</label>
                          </div>
                          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                            <p className="text-xs text-slate-400">{scheduleLocked ? 'Schedule changes are locked after matchday operations begin.' : fixture.isPublished ? 'Changes to published fixtures are recorded in the audit log.' : 'Save the schedule before publishing this fixture.'}</p>
                            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                              {!scheduleLocked && <button className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-pitch-900 disabled:opacity-50 sm:flex-none" disabled={busyId === fixture.id} onClick={() => void saveFixture(fixture)} type="button"><Save size={15} />Save</button>}
                              {!fixture.isPublished && <button className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-pitch-900 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:flex-none" disabled={busyId === fixture.id || !draft.matchDate || !draft.kickOffTime || !draft.venue.trim()} onClick={() => void publishFixture(fixture)} type="button"><Globe2 size={15} />Publish</button>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
