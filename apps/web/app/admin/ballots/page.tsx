'use client';

import Link from 'next/link';
import { ArrowLeft, Check, LockKeyhole, Save, Shuffle, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken } from '../../../lib/api-client';

interface Team {
  id: string;
  name: string;
  suburbName: string;
  teamNumber: number | null;
}

interface Ballot {
  id: string;
  status: 'DRAFT' | 'CONFIRMED';
  assignments: { teamId: string; drawnNumber: number; team: Team }[];
}

interface Competition {
  id: string;
  name: string;
  code: 'JUNIOR' | 'SENIOR';
  teams: Team[];
  ballot: Ballot | null;
}

interface Tournament {
  id: string;
  name: string;
  competitions: Competition[];
}

type AssignmentMap = Record<string, Record<string, string>>;

export default function BallotsPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [assignments, setAssignments] = useState<AssignmentMap>({});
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
      const nextAssignments: AssignmentMap = {};
      for (const competition of detail.competitions) {
        const competitionAssignments: Record<string, string> = {};
        for (const assignment of competition.ballot?.assignments ?? []) {
          competitionAssignments[assignment.teamId] = String(assignment.drawnNumber);
        }
        nextAssignments[competition.id] = competitionAssignments;
      }
      setAssignments(nextAssignments);
    } catch {
      setError('Could not load ballots. Confirm the API is running and sign in again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function createBallot(competitionId: string): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) return;
    setBusyId(competitionId);
    setError('');
    try {
      await apiRequest<Ballot>(`/competitions/${competitionId}/ballot`, { method: 'POST' }, token);
      setMessage('Ballot created. Assign numbers 1–4, then confirm it.');
      await refresh();
    } catch {
      setError('Ballot could not be created.');
    } finally {
      setBusyId('');
    }
  }

  async function saveAssignments(competition: Competition): Promise<void> {
    const token = getStoredAuthToken();
    const ballot = competition.ballot;
    if (!token || !ballot) return;
    const values = Object.entries(assignments[competition.id] ?? {})
      .filter(([, drawnNumber]) => drawnNumber !== '')
      .map(([teamId, drawnNumber]) => ({ teamId, drawnNumber: Number(drawnNumber) }));
    setBusyId(ballot.id);
    setError('');
    try {
      await apiRequest<Ballot>(`/ballots/${ballot.id}/assignments`, {
        method: 'POST',
        body: JSON.stringify({ assignments: values })
      }, token);
      setMessage(`${competition.name} ballot assignments saved.`);
      await refresh();
    } catch {
      setError('Assignments could not be saved. Each team and number must be unique.');
    } finally {
      setBusyId('');
    }
  }

  async function confirmBallot(competition: Competition): Promise<void> {
    const token = getStoredAuthToken();
    if (!token || !competition.ballot) return;
    setBusyId(competition.ballot.id);
    setError('');
    try {
      await apiRequest<Ballot>(`/ballots/${competition.ballot.id}/confirm`, { method: 'POST' }, token);
      setMessage(`${competition.name} ballot confirmed and locked.`);
      await refresh();
    } catch {
      setError('A ballot needs four teams with numbers 1, 2, 3, and 4 before it can be confirmed.');
    } finally {
      setBusyId('');
    }
  }

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading ballots…</div>;
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/setup"><ArrowLeft size={16} />Back to setup</Link><p className="mt-6 text-sm font-semibold text-coral">Independent balloting</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">Assign the official team numbers.</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Junior and Senior ballots are separate. Once confirmed, the drawn numbers are locked and become the fixture identifiers for that competition.</p></div><div className="rounded-xl bg-pitch-50 p-3 text-pitch-700"><Shuffle size={22} /></div></section>
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
      {!tournament ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><UsersRound className="mx-auto text-slate-300" size={28} /><p className="mt-4 font-semibold text-pitch-950">Create a tournament first</p><Link className="mt-4 inline-flex text-sm font-semibold text-pitch-700" href="/admin/setup">Open tournament setup <ArrowLeft className="ml-2 rotate-180" size={16} /></Link></div> : <div className="grid gap-5 xl:grid-cols-2">{tournament.competitions.map((competition) => { const ballot = competition.ballot; const values = assignments[competition.id] ?? {}; const complete = competition.teams.length === 4 && competition.teams.every((team) => values[team.id]) && new Set(Object.values(values).filter(Boolean)).size === 4; return <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft sm:p-6" key={competition.id}><div className="flex items-start justify-between gap-4"><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code} ballot</p><h3 className="mt-2 break-words text-lg font-bold text-pitch-950 sm:text-xl">{competition.name}</h3></div>{ballot?.status === 'CONFIRMED' ? <div className="inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700"><LockKeyhole size={13} />Locked</div> : <div className="shrink-0 rounded-xl bg-pitch-50 p-3 text-pitch-700"><Shuffle size={19} /></div>}</div>{!ballot ? <div className="mt-6 rounded-xl bg-slate-50 p-4 sm:mt-8 sm:p-5"><p className="text-sm text-slate-500">No ballot has been opened for this competition.</p><button className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" disabled={busyId === competition.id || competition.teams.length !== 4} onClick={() => void createBallot(competition.id)} type="button"><Shuffle size={15} />{competition.teams.length !== 4 ? 'Add four teams first' : 'Open ballot'}</button></div> : <><div className="mt-6 space-y-3">{competition.teams.map((team) => <label className="flex min-h-[52px] items-center gap-3 rounded-xl border border-slate-100 px-3 py-3 sm:px-4" key={team.id}><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{team.name}</p><p className="truncate text-xs text-slate-400">{team.suburbName}</p></div><select className="min-h-[40px] shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold text-pitch-900 outline-none disabled:bg-slate-50 sm:px-3" disabled={ballot.status === 'CONFIRMED'} value={values[team.id] ?? ''} onChange={(event) => setAssignments((current) => ({ ...current, [competition.id]: { ...values, [team.id]: event.target.value } }))}><option value="">Draw</option>{[1, 2, 3, 4].map((number) => <option key={number} value={number}>Team {number}</option>)}</select></label>)}</div><div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">{ballot.status === 'CONFIRMED' ? <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700"><Check size={16} />Confirmed and locked</p> : <><span className="text-xs font-semibold text-slate-400">{complete ? 'Ready to confirm' : 'Assign each team a unique number'}</span><div className="flex w-full gap-2 sm:w-auto"><button className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-pitch-900 disabled:opacity-50 sm:flex-none" disabled={busyId === ballot.id} onClick={() => void saveAssignments(competition)} type="button"><Save size={15} />Save</button><button className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-pitch-900 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:flex-none" disabled={!complete || busyId === ballot.id} onClick={() => void confirmBallot(competition)} type="button"><Check size={15} />Confirm</button></div></>}</div></>}</section>; })}</div>}
    </div>
  );
}
