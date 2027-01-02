'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  Clock3,
  Flag,
  History,
  LockKeyhole,
  Save,
  Send,
  XCircle
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken, getStoredAuthUser } from '../../../lib/api-client';

type ResultStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

interface Team {
  id: string;
  name: string;
  suburbName: string;
}

interface MatchResult {
  id: string;
  homeGoals: number | null;
  awayGoals: number | null;
  referee: string | null;
  assistantReferees: string | null;
  remarks: string | null;
  status: ResultStatus;
  statsOverrideReason?: string | null;
  isForfeit?: boolean;
  forfeitedTeamId?: string | null;
  forfeitReason?: string | null;
}

interface Fixture {
  id: string;
  matchNumber: number;
  status: string;
  phase: string;
  homeTeam: Team;
  awayTeam: Team;
  result: MatchResult | null;
}

interface Competition {
  id: string;
  name: string;
  code: 'JUNIOR' | 'SENIOR';
  fixtures: Fixture[];
}

interface Tournament {
  id: string;
  name: string;
  competitions: Competition[];
}

interface ResultDraft {
  homeGoals: string;
  awayGoals: string;
  referee: string;
  assistantReferees: string;
  remarks: string;
}

interface HistoryEntry {
  id: string;
  action: string;
  reason: string | null;
  performedAt: string;
  performedBy: { fullName: string; username: string };
}

function matchLabel(matchNumber: number): string {
  const suffix = matchNumber === 1 ? 'st' : matchNumber === 2 ? 'nd' : matchNumber === 3 ? 'rd' : 'th';
  return `${matchNumber}${suffix} Match`;
}

function resultLabel(status: ResultStatus): string {
  return status === 'NOT_SUBMITTED' ? 'Draft' : status === 'SUBMITTED' ? 'Pending approval' : status === 'APPROVED' ? 'Approved' : 'Rejected';
}

function initialDraft(result: MatchResult | null): ResultDraft {
  return {
    homeGoals: result?.homeGoals === null || result?.homeGoals === undefined ? '' : String(result.homeGoals),
    awayGoals: result?.awayGoals === null || result?.awayGoals === undefined ? '' : String(result.awayGoals),
    referee: result?.referee ?? '',
    assistantReferees: result?.assistantReferees ?? '',
    remarks: result?.remarks ?? ''
  };
}

function requestErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export default function ResultsPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ResultDraft>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [overrideOpen, setOverrideOpen] = useState<Record<string, boolean>>({});
  const [overrideReasons, setOverrideReasons] = useState<Record<string, string>>({});
  const [forfeitOpen, setForfeitOpen] = useState<Record<string, boolean>>({});
  const [forfeitTeams, setForfeitTeams] = useState<Record<string, string>>({});
  const [forfeitReasons, setForfeitReasons] = useState<Record<string, string>>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [correctionReasons, setCorrectionReasons] = useState<Record<string, string>>({});
  const [correctionOpen, setCorrectionOpen] = useState<Record<string, boolean>>({});
  const [histories, setHistories] = useState<Record<string, HistoryEntry[]>>({});
  const [historyOpen, setHistoryOpen] = useState<Record<string, boolean>>({});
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
    const storedUser = getStoredAuthUser();
    setIsAdmin(Boolean(storedUser?.roles.some((role) => role === 'SUPER_ADMIN' || role === 'COMMITTEE_ADMIN')));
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
      const nextDrafts: Record<string, ResultDraft> = {};
      for (const competition of detail.competitions) {
        for (const fixture of competition.fixtures ?? []) {
          nextDrafts[fixture.id] = initialDraft(fixture.result);
        }
      }
      setDrafts(nextDrafts);
    } catch {
      setError('Could not load results. Confirm the API is running and sign in again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function updateDraft(fixtureId: string, field: keyof ResultDraft, value: string): void {
    setDrafts((current) => ({
      ...current,
      [fixtureId]: { ...current[fixtureId], [field]: value } as ResultDraft
    }));
  }

  function resultPayload(fixtureId: string) {
    const draft = drafts[fixtureId];
    if (!draft) throw new Error('Result draft is not available');
    return {
      homeGoals: Number(draft.homeGoals),
      awayGoals: Number(draft.awayGoals),
      referee: draft.referee.trim(),
      assistantReferees: draft.assistantReferees.trim(),
      remarks: draft.remarks.trim()
    };
  }

  function draftIsComplete(fixtureId: string): boolean {
    const draft = drafts[fixtureId];
    return Boolean(draft && draft.homeGoals !== '' && draft.awayGoals !== '');
  }

  function resultIsSaved(fixture: Fixture): boolean {
    const result = fixture.result;
    const draft = drafts[fixture.id];
    if (!result || !draft || !draftIsComplete(fixture.id)) return false;
    return Number(draft.homeGoals) === result.homeGoals &&
      Number(draft.awayGoals) === result.awayGoals &&
      draft.referee.trim() === (result.referee ?? '') &&
      draft.assistantReferees.trim() === (result.assistantReferees ?? '') &&
      draft.remarks.trim() === (result.remarks ?? '');
  }

  async function saveResult(fixture: Fixture): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !draftIsComplete(fixture.id)) return;
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      const payload = resultPayload(fixture.id);
      if (fixture.result) {
        await apiRequest<MatchResult>(`/results/${fixture.result.id}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);
      } else {
        await apiRequest<MatchResult>(`/fixtures/${fixture.id}/results`, { method: 'POST', body: JSON.stringify(payload) }, token);
      }
      setMessage(`${matchLabel(fixture.matchNumber)} result saved as a draft.`);
      await refresh();
    } catch (error) {
      setError(requestErrorMessage(error, 'The result could not be saved. Goals must be non-negative whole numbers.'));
    } finally {
      setBusyId('');
    }
  }

  async function submitResult(fixture: Fixture, allowIncompleteStats = false): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !fixture.result) return;
    const overrideReason = overrideReasons[fixture.id]?.trim();
    if (allowIncompleteStats && (!overrideReason || overrideReason.length < 2)) {
      setError('Enter an override reason (at least 2 characters) before submitting with incomplete stats.');
      return;
    }
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      await apiRequest<MatchResult>(`/results/${fixture.result.id}/submit`, {
        method: 'POST',
        body: JSON.stringify(allowIncompleteStats ? { allowIncompleteStats: true, overrideReason } : {})
      }, token);
      setOverrideOpen((current) => ({ ...current, [fixture.id]: false }));
      setMessage(allowIncompleteStats ? `${matchLabel(fixture.matchNumber)} submitted with admin override.` : `${matchLabel(fixture.matchNumber)} submitted for approval.`);
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The result could not be submitted.');
    } finally {
      setBusyId('');
    }
  }

  async function approveResult(fixture: Fixture, overrideIncompleteStats = false): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !fixture.result) return;
    const overrideReason = overrideReasons[fixture.id]?.trim();
    if (overrideIncompleteStats && (!overrideReason || overrideReason.length < 2)) {
      setError('Enter an override reason (at least 2 characters) before approving with incomplete stats.');
      return;
    }
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      await apiRequest<MatchResult>(`/results/${fixture.result.id}/approve`, {
        method: 'POST',
        body: JSON.stringify(overrideIncompleteStats ? { overrideIncompleteStats: true, overrideReason } : {})
      }, token);
      setOverrideOpen((current) => ({ ...current, [fixture.id]: false }));
      setMessage(overrideIncompleteStats ? `${matchLabel(fixture.matchNumber)} approved with admin override.` : `${matchLabel(fixture.matchNumber)} approved as an official result.`);
      await refresh();
    } catch (error) {
      setError(requestErrorMessage(error, 'Only submitted results can be approved, and administrator access is required.'));
    } finally {
      setBusyId('');
    }
  }

  async function rejectResult(fixture: Fixture): Promise<void> {
    const token = getStoredAuthToken();
    const reason = rejectReasons[fixture.id]?.trim();
    if (!token || !fixture.result || !reason) return;
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      await apiRequest<MatchResult>(`/results/${fixture.result.id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }, token);
      setMessage(`${matchLabel(fixture.matchNumber)} was returned for correction.`);
      await refresh();
    } catch (error) {
      setError(requestErrorMessage(error, 'A rejection reason is required and administrator access is required.'));
    } finally {
      setBusyId('');
    }
  }

  async function correctResult(fixture: Fixture): Promise<void> {
    const token = getStoredAuthToken();
    const reason = correctionReasons[fixture.id]?.trim();
    if (!token || !fixture.result || !reason || !draftIsComplete(fixture.id)) return;
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      await apiRequest<MatchResult>(`/results/${fixture.result.id}/correct`, { method: 'POST', body: JSON.stringify({ ...resultPayload(fixture.id), reason }) }, token);
      setCorrectionOpen((current) => ({ ...current, [fixture.id]: false }));
      setMessage(`${matchLabel(fixture.matchNumber)} was corrected and remains official.`);
      await refresh();
    } catch (error) {
      setError(requestErrorMessage(error, 'Corrections require complete result details, a reason, and administrator access.'));
    } finally {
      setBusyId('');
    }
  }

  async function forfeitFixture(fixture: Fixture): Promise<void> {
    const token = getStoredAuthToken();
    const forfeitedTeamId = forfeitTeams[fixture.id] || fixture.awayTeam.id;
    const reason = forfeitReasons[fixture.id]?.trim();
    if (!token || !isAdmin) return;
    if (!reason || reason.length < 2) {
      setError('Enter a forfeit reason (at least 2 characters).');
      return;
    }
    setBusyId(fixture.id);
    setMessage('');
    setError('');
    try {
      await apiRequest<MatchResult>(`/fixtures/${fixture.id}/forfeit`, {
        method: 'POST',
        body: JSON.stringify({ forfeitedTeamId, reason })
      }, token);
      const winner = forfeitedTeamId === fixture.homeTeam.id ? fixture.awayTeam : fixture.homeTeam;
      const loser = forfeitedTeamId === fixture.homeTeam.id ? fixture.homeTeam : fixture.awayTeam;
      setForfeitOpen((current) => ({ ...current, [fixture.id]: false }));
      setMessage(`${matchLabel(fixture.matchNumber)} awarded 3 – 0 to ${winner.name} (${loser.name} forfeited). League table updated.`);
      await refresh();
    } catch (requestError) {
      setError(requestErrorMessage(requestError, 'Could not record forfeit. Administrator access is required.'));
    } finally {
      setBusyId('');
    }
  }

  async function toggleHistory(resultId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    if (!histories[resultId]) {
      try {
        const history = await apiRequest<HistoryEntry[]>(`/results/${resultId}/history`, undefined, token);
        setHistories((current) => ({ ...current, [resultId]: history }));
      } catch {
        setError('Result history could not be loaded.');
        return;
      }
    }
    setHistoryOpen((current) => ({ ...current, [resultId]: !current[resultId] }));
  }

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading results…</div>;
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/fixtures"><ArrowLeft size={16} />Back to fixtures</Link>
          <p className="mt-6 text-sm font-semibold text-coral">Match results</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Record the official full-time score.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Enter results from the fixture record, submit them for review, and preserve the approval history of every official score.</p>
        </div>
      </section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      {!tournament ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><ClipboardCheck className="mx-auto text-slate-300" size={28} /><p className="mt-4 font-semibold text-pitch-950">Create fixtures before entering results</p><Link className="mt-4 inline-flex text-sm font-semibold text-pitch-700" href="/admin/fixtures">Open fixture workspace <ArrowLeft className="ml-2 rotate-180" size={16} /></Link></div>
      ) : (
        <div className="space-y-6">
          {tournament.competitions.map((competition) => (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft" key={competition.id}>
              <div className="border-b border-slate-100 pb-5"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code} competition</p><h3 className="mt-2 text-xl font-bold text-pitch-950">{competition.name}</h3><p className="mt-1 text-sm text-slate-500">{competition.fixtures.length} fixtures available for result entry</p></div>
              <div className="mt-5 space-y-4">
                {competition.fixtures.length === 0 && <div className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">Generate and publish fixtures before entering match results.</div>}
                {competition.fixtures.map((fixture) => {
                  const result = fixture.result;
                  const draft = drafts[fixture.id] ?? initialDraft(result);
                  const editable = fixture.phase === 'FULL_TIME' && (!result || result.status === 'NOT_SUBMITTED' || result.status === 'REJECTED');
                  const saved = resultIsSaved(fixture);
                  const correcting = result?.status === 'APPROVED' && correctionOpen[fixture.id];
                  return (
                    <div className="rounded-2xl border border-slate-200 p-4 sm:p-5" key={fixture.id}>
                      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                        <div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-pitch-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-pitch-700">{matchLabel(fixture.matchNumber)}</span>{result ? <span className={`rounded-full px-3 py-1 text-xs font-bold ${result.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' : result.status === 'SUBMITTED' ? 'bg-amber-50 text-amber-700' : result.status === 'REJECTED' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-500'}`}>{resultLabel(result.status)}</span> : <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-500">No result</span>}{result?.isForfeit && <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">Forfeit / Walkover</span>}</div><p className="mt-4 text-sm font-bold text-pitch-950">{fixture.homeTeam.name} <span className="px-2 text-slate-300">vs</span> {fixture.awayTeam.name}</p><p className="mt-1 text-xs text-slate-400">{fixture.homeTeam.suburbName} · {fixture.awayTeam.suburbName} · Fixture status: {fixture.status.replaceAll('_', ' ')}</p></div>
                        {result?.status === 'APPROVED' && <LockKeyhole className="shrink-0 text-emerald-600" size={19} />}
                      </div>
                      {result && !editable && !correcting ? <div className="mt-5 rounded-xl bg-slate-50 p-4"><p className="text-2xl font-bold tracking-tight text-pitch-950 sm:text-3xl">{result.homeGoals} <span className="px-2 text-slate-300">—</span> {result.awayGoals}</p><p className="mt-2 text-xs text-slate-500">{result.isForfeit ? `Forfeited by ${result.forfeitedTeamId === fixture.homeTeam.id ? fixture.homeTeam.name : fixture.awayTeam.name}${result.forfeitReason ? ` · ${result.forfeitReason}` : ''}` : `Referee: ${result.referee || 'Not recorded'}`}{result.remarks ? ` · ${result.remarks}` : ''}</p></div> : <div className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-6">
                        <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400 lg:col-span-1">Home goals<input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-bold normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500" disabled={!editable && !correcting} min="0" max="99" type="number" value={draft.homeGoals} onChange={(event) => updateDraft(fixture.id, 'homeGoals', event.target.value)} /></label>
                        <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400 lg:col-span-1">Away goals<input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-bold normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500" disabled={!editable && !correcting} min="0" max="99" type="number" value={draft.awayGoals} onChange={(event) => updateDraft(fixture.id, 'awayGoals', event.target.value)} /></label>
                        <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400 lg:col-span-2">Referee (optional)<input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500" disabled={!editable && !correcting} value={draft.referee} onChange={(event) => updateDraft(fixture.id, 'referee', event.target.value)} /></label>
                        <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400 lg:col-span-2">Assistant referee(s) (optional)<input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500" disabled={!editable && !correcting} value={draft.assistantReferees} onChange={(event) => updateDraft(fixture.id, 'assistantReferees', event.target.value)} /></label>
                        <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400 sm:col-span-2 lg:col-span-6">Remarks (optional)<textarea className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500" disabled={!editable && !correcting} value={draft.remarks} onChange={(event) => updateDraft(fixture.id, 'remarks', event.target.value)} /></label>
                      </div>}
                      {result?.status === 'REJECTED' && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-xs font-medium text-red-700">This result was rejected. Review its history, correct the details, save, and submit again.</p>}
                      {fixture.phase !== 'FULL_TIME' && <p className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-xs font-medium text-blue-700">The official result form will unlock after the match is marked full-time in the live matchday console.</p>}
                      {editable && fixture.phase === 'FULL_TIME' && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">Before submitting: save the score here (referee, assistant referees, and remarks are optional), then open <Link className="font-bold underline" href="/admin/match-statistics">Player statistics &amp; MOTM</Link>, review participants (and optional Man of the Match), and save.</p>}
                      {result?.status === 'SUBMITTED' && <div className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"><span className="inline-flex items-center gap-2 font-semibold"><Clock3 size={15} />Waiting for administrator approval.</span></div>}
                      {result?.statsOverrideReason && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">Admin override recorded: {result.statsOverrideReason}</p>}
                      {isAdmin && forfeitOpen[fixture.id] && fixture.status !== 'COMPLETED' && fixture.status !== 'CANCELLED' && result?.status !== 'APPROVED' && (() => {
                        const selectedForfeiterId = forfeitTeams[fixture.id] || fixture.awayTeam.id;
                        const forfeiter = selectedForfeiterId === fixture.homeTeam.id ? fixture.homeTeam : fixture.awayTeam;
                        const winner = selectedForfeiterId === fixture.homeTeam.id ? fixture.awayTeam : fixture.homeTeam;
                        return (
                          <div className="mt-4 space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
                            <p className="text-xs font-bold uppercase tracking-[0.12em] text-rose-800">Record match forfeit (3 – 0 walkover)</p>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {[fixture.homeTeam, fixture.awayTeam].map((team) => (
                                <button
                                  className={`min-h-[42px] rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${selectedForfeiterId === team.id ? 'border-rose-600 bg-rose-600 text-white' : 'border-rose-200 bg-white text-pitch-950 hover:bg-rose-100/60'}`}
                                  key={team.id}
                                  onClick={() => setForfeitTeams((current) => ({ ...current, [fixture.id]: team.id }))}
                                  type="button"
                                >
                                  Forfeited by: {team.name}
                                </button>
                              ))}
                            </div>
                            <p className="text-xs font-medium text-rose-900">
                              Outcome: <strong>{winner.name}</strong> gets <strong>3 pts &amp; 3 goals</strong> ({selectedForfeiterId === fixture.awayTeam.id ? '3 – 0' : '0 – 3'}); <strong>{forfeiter.name}</strong> gets <strong>0 pts &amp; -3 goal difference</strong>.
                            </p>
                            <input
                              className="min-h-[42px] w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-rose-500"
                              onChange={(event) => setForfeitReasons((current) => ({ ...current, [fixture.id]: event.target.value }))}
                              placeholder="Forfeit reason (e.g. team did not show up / abandoned match)"
                              value={forfeitReasons[fixture.id] ?? ''}
                            />
                            <div className="flex flex-wrap gap-2">
                              <button className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-50" disabled={busyId === fixture.id || (forfeitReasons[fixture.id]?.trim().length ?? 0) < 2} onClick={() => void forfeitFixture(fixture)} type="button"><Flag size={13} />Confirm forfeit (3 – 0)</button>
                              <button className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setForfeitOpen((current) => ({ ...current, [fixture.id]: false }))} type="button">Cancel</button>
                            </div>
                          </div>
                        );
                      })()}
                      {isAdmin && overrideOpen[fixture.id] && (result?.status === 'SUBMITTED' || editable) && (
                        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
                          <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-800">Admin override (missing lineups / stats / unlisted events)</p>
                          <input
                            className="min-h-[42px] w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-amber-500"
                            onChange={(event) => setOverrideReasons((current) => ({ ...current, [fixture.id]: event.target.value }))}
                            placeholder="Explain why this result is proceeding without complete lineups or stats"
                            value={overrideReasons[fixture.id] ?? ''}
                          />
                          <div className="flex flex-wrap gap-2">
                            {editable && <button className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50" disabled={busyId === fixture.id || !saved || (overrideReasons[fixture.id]?.trim().length ?? 0) < 2} onClick={() => void submitResult(fixture, true)} type="button"><Send size={13} />Submit with override</button>}
                            {result?.status === 'SUBMITTED' && <button className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50" disabled={busyId === fixture.id || (overrideReasons[fixture.id]?.trim().length ?? 0) < 2} onClick={() => void approveResult(fixture, true)} type="button"><Check size={13} />Approve with override</button>}
                            <button className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setOverrideOpen((current) => ({ ...current, [fixture.id]: false }))} type="button">Cancel</button>
                          </div>
                        </div>
                      )}
                      {result?.status === 'APPROVED' && correcting && <div className="mt-5 border-t border-slate-100 pt-5"><label className="block text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Correction reason<input className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case tracking-normal text-slate-700 outline-none focus:border-pitch-500" placeholder="Explain why the official result is changing" value={correctionReasons[fixture.id] ?? ''} onChange={(event) => setCorrectionReasons((current) => ({ ...current, [fixture.id]: event.target.value }))} /></label></div>}
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                          <div className="flex flex-wrap items-center gap-4"><button className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-pitch-900" onClick={() => result && void toggleHistory(result.id)} type="button"><History size={15} />{result && historyOpen[result.id] ? 'Hide history' : 'View history'}</button><Link className="text-xs font-semibold text-pitch-700 hover:text-pitch-950" href="/admin/match-statistics">Player statistics & MOTM</Link></div>
                        <div className="flex flex-wrap gap-2">
                          {isAdmin && fixture.status !== 'COMPLETED' && fixture.status !== 'CANCELLED' && result?.status !== 'APPROVED' && !forfeitOpen[fixture.id] && (
                            <button className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800 hover:bg-rose-100" onClick={() => { setForfeitTeams((current) => ({ ...current, [fixture.id]: current[fixture.id] || fixture.awayTeam.id })); setOverrideOpen((current) => ({ ...current, [fixture.id]: false })); setForfeitOpen((current) => ({ ...current, [fixture.id]: true })); }} type="button"><Flag size={14} />Record forfeit</button>
                          )}
                          {editable && <><button className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-pitch-900 disabled:opacity-50" disabled={busyId === fixture.id || !draftIsComplete(fixture.id)} onClick={() => void saveResult(fixture)} type="button"><Save size={15} />Save result</button>{result?.status !== 'SUBMITTED' && <button className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-pitch-900 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busyId === fixture.id || !saved} onClick={() => void submitResult(fixture)} title={!saved ? 'Save the result details before submitting' : undefined} type="button"><Send size={15} />Submit</button>}{isAdmin && saved && !overrideOpen[fixture.id] && <button className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100" onClick={() => { setForfeitOpen((current) => ({ ...current, [fixture.id]: false })); setOverrideOpen((current) => ({ ...current, [fixture.id]: true })); }} type="button">Override</button>}</>}
                          {result?.status === 'SUBMITTED' && <><button className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busyId === fixture.id} onClick={() => void approveResult(fixture)} type="button"><Check size={15} />Approve</button>{isAdmin && !overrideOpen[fixture.id] && <button className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100" onClick={() => { setOverrideReasons((current) => (current[fixture.id] ? current : { ...current, [fixture.id]: result.statsOverrideReason ?? '' })); setForfeitOpen((current) => ({ ...current, [fixture.id]: false })); setOverrideOpen((current) => ({ ...current, [fixture.id]: true })); }} type="button">Override</button>}<input className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm sm:w-48" placeholder="Rejection reason" value={rejectReasons[fixture.id] ?? ''} onChange={(event) => setRejectReasons((current) => ({ ...current, [fixture.id]: event.target.value }))} /><button className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-700 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busyId === fixture.id || !rejectReasons[fixture.id]?.trim()} onClick={() => void rejectResult(fixture)} type="button"><XCircle size={15} />Reject</button></>}
                          {result?.status === 'APPROVED' && <>{correcting ? <button className="inline-flex items-center gap-2 rounded-xl bg-pitch-900 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busyId === fixture.id || !correctionReasons[fixture.id]?.trim() || !draftIsComplete(fixture.id)} onClick={() => void correctResult(fixture)} type="button"><Save size={15} />Save correction</button> : <button className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-pitch-900" onClick={() => setCorrectionOpen((current) => ({ ...current, [fixture.id]: true }))} type="button"><ClipboardCheck size={15} />Correct result</button>}</>}
                        </div>
                      </div>
                      {result && historyOpen[result.id] && <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4">{(histories[result.id] ?? []).map((entry) => <div className="flex flex-col gap-1 border-b border-slate-200 pb-2 text-xs last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between" key={entry.id}><span className="font-bold text-pitch-900">{entry.action.replaceAll('_', ' ')}</span><span className="text-slate-500">{entry.performedBy.fullName} · {new Date(entry.performedAt).toLocaleString()}{entry.reason ? ` · ${entry.reason}` : ''}</span></div>)}</div>}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
