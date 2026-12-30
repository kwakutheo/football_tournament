'use client';

import { AlertTriangle, ArrowLeft, BarChart3, RefreshCw, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken } from '../../../lib/api-client';

type CompetitionCode = 'JUNIOR' | 'SENIOR';

interface Competition {
  id: string;
  name: string;
  code: CompetitionCode;
}

interface Tournament {
  id: string;
  name: string;
  competitions: Competition[];
}

interface StandingRow {
  rank: number;
  teamId: string;
  teamName: string;
  suburbName: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  requiresCommitteeDecision: boolean;
  tiedTeamIds: string[];
}

interface TieGroup {
  position: number;
  teamIds: string[];
  teams: Array<{ id: string; name: string }>;
}

interface TieBreakerRuling {
  id: string;
  position: number;
  reason: string;
  decidedAt: string;
  decidedBy: { id: string; fullName: string; username: string };
  teamIds: string[];
  teams: Array<{ id: string; name: string; rank: number }>;
}

interface StandingsResponse {
  competitionId: string;
  competitionCode: CompetitionCode;
  competitionName: string;
  approvedResultCount: number;
  standings: StandingRow[];
  tieGroups: TieGroup[];
  unresolvedTies: TieGroup[];
  tieBreakerRulings: TieBreakerRuling[];
}

function ordinal(rank: number): string {
  if (rank === 1) return '1st';
  if (rank === 2) return '2nd';
  if (rank === 3) return '3rd';
  return `${rank}th`;
}

export default function StandingsPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [standings, setStandings] = useState<Record<string, StandingsResponse>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rulingOrders, setRulingOrders] = useState<Record<string, string[]>>({});
  const [rulingReasons, setRulingReasons] = useState<Record<string, string>>({});
  const [savingRuling, setSavingRuling] = useState('');
  const [rulingMessage, setRulingMessage] = useState('');

  async function refresh(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) {
      window.location.href = '/login';
      return;
    }

    setLoading(true);
    setError('');
    try {
      const tournaments = await apiRequest<Tournament[]>('/tournaments', undefined, token);
      const selectedTournamentId = getPreferredTournamentId(tournaments);
      if (!selectedTournamentId) {
        setTournament(null);
        setStandings({});
        return;
      }

      const detail = await apiRequest<Tournament>(`/tournaments/${selectedTournamentId}`, undefined, token);
      const responses = await Promise.all(detail.competitions.map((competition) => (
        apiRequest<StandingsResponse>(`/competitions/${competition.id}/standings`, undefined, token)
      )));
      setTournament(detail);
      setStandings(Object.fromEntries(responses.map((response) => [response.competitionId, response])));
    } catch {
      setError('Could not load league tables. Confirm the API is running and sign in again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function rulingKey(competitionId: string, position: number): string {
    return `${competitionId}:${position}`;
  }

  function updateRulingOrder(key: string, index: number, teamId: string, currentOrder: string[]): void {
    setRulingOrders((current) => {
      const next = [...(current[key] ?? currentOrder)];
      const previousIndex = next.indexOf(teamId);
      if (previousIndex >= 0 && previousIndex !== index) {
        [next[index], next[previousIndex]] = [next[previousIndex]!, next[index]!];
      } else {
        next[index] = teamId;
      }
      return { ...current, [key]: next };
    });
  }

  async function saveRuling(competitionId: string, group: TieGroup, existing?: TieBreakerRuling): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) {
      window.location.href = '/login';
      return;
    }
    const key = rulingKey(competitionId, group.position);
    const teamIds = rulingOrders[key] ?? existing?.teamIds ?? group.teamIds;
    const reason = (rulingReasons[key] ?? existing?.reason ?? '').trim();
    if (reason.length < 2) {
      setRulingMessage('Add the committee reason before saving the ruling.');
      return;
    }
    setSavingRuling(key);
    setRulingMessage('');
    try {
      const response = await apiRequest<StandingsResponse>(`/competitions/${competitionId}/tie-breaker-rulings`, {
        method: 'POST',
        body: JSON.stringify({ position: group.position, teamIds, reason })
      }, token);
      setStandings((current) => ({ ...current, [competitionId]: response }));
      setRulingMessage('Committee ruling saved. The official table has been updated.');
    } catch (saveError) {
      setRulingMessage(saveError instanceof Error ? saveError.message : 'Could not save the committee ruling.');
    } finally {
      setSavingRuling('');
    }
  }

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading league tables…</div>;
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin/results"><ArrowLeft size={16} />Back to match results</Link>
          <p className="mt-6 text-sm font-semibold text-coral">Automated standings</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-pitch-950">The table after every official result.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Junior and Senior standings are calculated from approved results only. Pending, rejected, and draft results never affect the official table.</p>
        </div>
        <button className="inline-flex items-center gap-2 text-sm font-semibold text-pitch-700" onClick={() => void refresh()} type="button"><RefreshCw size={16} />Refresh tables</button>
      </section>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}

      {!tournament ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <BarChart3 className="mx-auto text-slate-300" size={28} />
          <p className="mt-4 font-semibold text-pitch-950">Create a tournament first</p>
          <Link className="mt-4 inline-flex text-sm font-semibold text-pitch-700" href="/admin/setup">Open tournament setup <ArrowLeft className="ml-2 rotate-180" size={16} /></Link>
        </div>
      ) : (
        <div className="space-y-6">
          {tournament.competitions.map((competition) => {
            const response = standings[competition.id];
            return (
              <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-soft" key={competition.id}>
                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <div className={`rounded-xl p-3 ${competition.code === 'JUNIOR' ? 'bg-coral/15 text-coral' : 'bg-pitch-50 text-pitch-700'}`}><Trophy size={21} /></div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">{competition.code} competition</p>
                      <h3 className="mt-1 text-xl font-bold text-pitch-950">{competition.name}</h3>
                    </div>
                  </div>
                  <p className="text-sm text-slate-500">{response?.approvedResultCount ?? 0} approved result{response?.approvedResultCount === 1 ? '' : 's'}</p>
                </div>

                {!response || response.standings.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500">Add teams to this competition to start the table.</div>
                ) : (
                  <>
                    <div className="divide-y divide-slate-100 md:hidden">
                      {response.standings.map((row) => (
                        <div className={`flex items-center gap-3 p-4 ${row.requiresCommitteeDecision ? 'bg-amber-50/70' : ''}`} key={row.teamId}>
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pitch-50 text-xs font-bold text-pitch-900">{ordinal(row.rank)}</span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold text-pitch-950">{row.teamName}</p>
                            <p className="truncate text-xs text-slate-400">{row.suburbName}</p>
                            <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                              P {row.played} · W {row.wins} · D {row.draws} · L {row.losses} · GF {row.goalsFor} · GA {row.goalsAgainst} · GD {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                            </p>
                            {row.requiresCommitteeDecision && <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertTriangle size={13} />Committee decision required</p>}
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xl font-extrabold leading-none text-pitch-950">{row.points}</p>
                            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">pts</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                          <tr>
                            <th className="sticky left-0 bg-slate-50 px-6 py-4">Pos</th>
                            <th className="px-4 py-4">Team</th>
                            <th className="px-3 py-4 text-center">P</th>
                            <th className="px-3 py-4 text-center">W</th>
                            <th className="px-3 py-4 text-center">D</th>
                            <th className="px-3 py-4 text-center">L</th>
                            <th className="px-3 py-4 text-center">GF</th>
                            <th className="px-3 py-4 text-center">GA</th>
                            <th className="px-3 py-4 text-center">GD</th>
                            <th className="px-6 py-4 text-center">Pts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {response.standings.map((row) => (
                            <tr className={row.requiresCommitteeDecision ? 'bg-amber-50/70' : ''} key={row.teamId}>
                              <td className={`sticky left-0 px-6 py-5 font-bold text-pitch-900 ${row.requiresCommitteeDecision ? 'bg-amber-50/70' : 'bg-white'}`}>{ordinal(row.rank)}</td>
                              <td className="px-4 py-5">
                                <div><p className="font-bold text-pitch-950">{row.teamName}</p><p className="mt-0.5 text-xs text-slate-400">{row.suburbName}</p></div>
                                {row.requiresCommitteeDecision && <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertTriangle size={13} />Committee decision required</p>}
                              </td>
                              <td className="px-3 py-5 text-center text-slate-600">{row.played}</td>
                              <td className="px-3 py-5 text-center text-slate-600">{row.wins}</td>
                              <td className="px-3 py-5 text-center text-slate-600">{row.draws}</td>
                              <td className="px-3 py-5 text-center text-slate-600">{row.losses}</td>
                              <td className="px-3 py-5 text-center text-slate-600">{row.goalsFor}</td>
                              <td className="px-3 py-5 text-center text-slate-600">{row.goalsAgainst}</td>
                              <td className="px-3 py-5 text-center font-semibold text-slate-700">{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                              <td className="px-6 py-5 text-center text-base font-extrabold text-pitch-950">{row.points}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {response.tieGroups.length > 0 && (
                      <div className="border-t border-slate-100 bg-slate-50/70 p-6">
                        <div className="flex items-start gap-3">
                          <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={18} />
                          <div>
                            <h4 className="font-bold text-pitch-950">Committee tie-breaker decisions</h4>
                            <p className="mt-1 text-sm leading-6 text-slate-500">Use this only when the official tie-break rules cannot separate teams. The order you save becomes the official table order and is audited.</p>
                          </div>
                        </div>
                        <div className="mt-5 space-y-4">
                          {response.tieGroups.map((group) => {
                            const existing = response.tieBreakerRulings.find((ruling) => ruling.position === group.position);
                            const key = rulingKey(competition.id, group.position);
                            const order = rulingOrders[key] ?? existing?.teamIds ?? group.teamIds;
                            const reason = rulingReasons[key] ?? existing?.reason ?? '';
                            return (
                              <div className="rounded-2xl border border-slate-200 bg-white p-4" key={key}>
                                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                  <div>
                                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Tied at position {group.position}</p>
                                    <p className="mt-1 text-sm text-slate-500">Choose the final order from first place in this tied group.</p>
                                  </div>
                                  {existing && <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">Decision recorded</span>}
                                </div>
                                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                  {order.map((teamId, index) => (
                                    <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400" key={`${key}-${index}`}>
                                      {ordinal(index + group.position)} place
                                      <select
                                        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-medium normal-case tracking-normal text-pitch-950 outline-none focus:border-coral"
                                        onChange={(event) => updateRulingOrder(key, index, event.target.value, order)}
                                        value={teamId}
                                      >
                                        {group.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                                      </select>
                                    </label>
                                  ))}
                                </div>
                                <label className="mt-4 block text-xs font-bold uppercase tracking-[0.12em] text-slate-400">
                                  Committee reason
                                  <textarea
                                    className="mt-2 min-h-20 w-full rounded-xl border border-slate-200 px-3 py-3 text-sm font-medium normal-case tracking-normal text-pitch-950 outline-none focus:border-coral"
                                    onChange={(event) => setRulingReasons((current) => ({ ...current, [key]: event.target.value }))}
                                    placeholder="Explain why the committee selected this order"
                                    value={reason}
                                  />
                                </label>
                                <div className="mt-4 flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                                  {existing ? <p className="text-slate-400">Last decided by {existing.decidedBy.fullName}</p> : <p className="text-amber-700">No final decision recorded yet.</p>}
                                  <button className="rounded-xl bg-pitch-950 px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={savingRuling === key} onClick={() => void saveRuling(competition.id, group, existing)} type="button">
                                    {savingRuling === key ? 'Saving…' : existing ? 'Update ruling' : 'Save ruling'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {rulingMessage && <p className="mt-4 rounded-xl bg-white px-4 py-3 text-sm font-medium text-slate-600">{rulingMessage}</p>}
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
