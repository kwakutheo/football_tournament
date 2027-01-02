'use client';

import Link from 'next/link';
import { ArrowLeft, ChevronDown, Save, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getPreferredTournamentId, getStoredAuthToken } from '../../../lib/api-client';

type ResultStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

interface Player { id: string; fullName: string; }
interface Team { id: string; name: string; suburbName: string; }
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
interface MatchRecord { fixture: Fixture; entries: StatEntry[]; motmPlayerId: string; reason: string; }

function requestErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export default function MatchStatisticsPage() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [records, setRecords] = useState<Record<string, MatchRecord>>({});
  const [expandedResultIds, setExpandedResultIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function refresh(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) { window.location.href = '/login'; return; }
    setLoading(true);
    try {
      const tournaments = await apiRequest<Tournament[]>('/tournaments', undefined, token);
      const selectedTournamentId = getPreferredTournamentId(tournaments);
      if (!selectedTournamentId) { setTournament(null); return; }
      const detail = await apiRequest<Tournament>(`/tournaments/${selectedTournamentId}`, undefined, token);
      const nextRecords: Record<string, MatchRecord> = {};
      for (const competition of detail.competitions) {
        for (const fixture of competition.fixtures ?? []) {
          if (!fixture.result) continue;
          const saved = await apiRequest<StatsResponse>(`/results/${fixture.result.id}/player-stats`, undefined, token);
          nextRecords[fixture.result.id] = { fixture, entries: saved.stats, motmPlayerId: saved.motm?.playerId ?? '', reason: '' };
        }
      }
      setTournament(detail);
      setRecords(nextRecords);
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
      return { ...current, [resultId]: { ...record, entries: record.entries.map((entry) => entry.playerId === playerId ? { ...entry, [field]: value } : entry) } };
    });
  }

  function updateRecord(resultId: string, update: Partial<MatchRecord>): void {
    setRecords((current) => {
      const record = current[resultId];
      if (!record) return current;
      return { ...current, [resultId]: { ...record, ...update } };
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
        await apiRequest(`/results/${result.id}/player-stats/correct`, { method: 'POST', body: JSON.stringify({ ...payload, reason: record.reason }) }, token);
        setMessage('Approved player statistics corrected with an audit trail.');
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
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">Saved lineup players are prefilled as participants, live events update their statistics, and minutes are calculated from starters and substitutions. Man of the Match is optional.</p>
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
              const editable = fixture.phase === 'FULL_TIME' && result.status !== 'SUBMITTED';
              const playersExpanded = Boolean(expandedResultIds[result.id]);
              const playedCount = record.entries.filter((entry) => entry.appeared).length;
              const homeCount = record.entries.filter((entry) => entry.teamId === fixture.homeTeam.id).length;
              const awayCount = record.entries.filter((entry) => entry.teamId === fixture.awayTeam.id).length;
              const isPartialLineup = homeCount < 11 || awayCount < 11;
              const playersPanelId = `match-players-${result.id}`;
              const numberFields: Array<keyof Pick<StatEntry, 'minutesPlayed' | 'goals' | 'assists' | 'yellowCards' | 'redCards' | 'saves' | 'goalsConceded'>> = ['minutesPlayed', 'goals', 'assists', 'yellowCards', 'redCards', 'saves', 'goalsConceded'];
              return (
                <div className="rounded-2xl border border-slate-200 p-4 sm:p-5" key={fixture.id}>
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-pitch-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-pitch-700">Match {fixture.matchNumber}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-500">{result.status.replaceAll('_', ' ')}</span>{isPartialLineup && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Partial lineup</span>}</div><p className="mt-4 text-sm font-bold text-pitch-950">{fixture.homeTeam.name} <span className="px-2 text-slate-300">vs</span> {fixture.awayTeam.name}</p><p className="mt-1 text-3xl font-bold text-pitch-950">{result.homeGoals} <span className="px-2 text-slate-300">—</span> {result.awayGoals}</p></div><Trophy className="text-coral" size={20} /></div>
                  {result.status === 'SUBMITTED' && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">This result is awaiting approval; player statistics cannot be changed until review is complete.</p>}
                  {fixture.phase !== 'FULL_TIME' && <p className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-700">Player statistics unlock after the match is marked full-time. Live events remain the source for in-match updates.</p>}
                  <button
                    aria-controls={playersPanelId}
                    aria-expanded={playersExpanded}
                    className="mt-5 flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-left text-sm font-semibold text-pitch-950 transition hover:border-pitch-200 hover:bg-pitch-50/60"
                    onClick={() => togglePlayersList(result.id)}
                    type="button"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span>{playersExpanded ? 'Hide players list' : 'Show players list'}</span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-500">{record.entries.length} players · {playedCount} played</span>
                    </span>
                    <ChevronDown className={`shrink-0 text-slate-500 transition-transform ${playersExpanded ? 'rotate-180' : ''}`} size={18} />
                  </button>
                  {playersExpanded && (
                    <div id={playersPanelId}>
                      <div className="mt-4 space-y-3 lg:hidden">
                        {record.entries.map((entry) => (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5" key={entry.playerId}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-pitch-950">{entry.player.fullName}</p>
                                <p className="truncate text-[11px] text-slate-400">{entry.teamId === fixture.homeTeam.id ? fixture.homeTeam.name : fixture.awayTeam.name}</p>
                              </div>
                              <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
                                <label className="inline-flex min-h-[36px] items-center gap-1.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.appeared} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'appeared', event.target.checked)} type="checkbox" />Played</label>
                                <label className="inline-flex min-h-[36px] items-center gap-1.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.cleanSheet} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'cleanSheet', event.target.checked)} type="checkbox" />CS</label>
                              </div>
                            </div>
                            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                              {numberFields.map((field) => (
                                <label className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400" key={field}>
                                  {field === 'minutesPlayed' ? 'Auto min' : field === 'yellowCards' ? 'YC' : field === 'redCards' ? 'RC' : field === 'goalsConceded' ? 'Conceded' : field}
                                  <input className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold normal-case tracking-normal text-pitch-950 read-only:bg-slate-100" disabled={!editable || (field === 'minutesPlayed' && result.status !== 'APPROVED')} min="0" type="number" value={entry[field]} onChange={(event) => updateEntry(result.id, entry.playerId, field, Number(event.target.value))} />
                                </label>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 hidden overflow-x-auto lg:block"><table className="w-full min-w-[980px] text-left text-xs"><thead className="text-[10px] uppercase tracking-[0.12em] text-slate-400"><tr><th className="sticky left-0 bg-white pb-3 pr-3">Player</th><th className="pb-3">Played</th>{numberFields.map((field) => <th className="pb-3" key={field}>{field === 'minutesPlayed' ? 'Auto min' : field === 'yellowCards' ? 'YC' : field === 'redCards' ? 'RC' : field === 'goalsConceded' ? 'Conceded' : field}</th>)}<th className="pb-3">Clean sheet</th></tr></thead><tbody>{record.entries.map((entry) => <tr className="border-t border-slate-100" key={entry.playerId}><td className="sticky left-0 bg-white py-2.5 pr-3 font-semibold text-pitch-950">{entry.player.fullName}<span className="ml-2 text-[10px] font-normal text-slate-400">{entry.teamId === fixture.homeTeam.id ? fixture.homeTeam.name : fixture.awayTeam.name}</span></td><td className="py-2.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.appeared} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'appeared', event.target.checked)} type="checkbox" /></td>{numberFields.map((field) => <td className="py-2.5 pr-2" key={field}><input className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-xs read-only:bg-slate-100" disabled={!editable || (field === 'minutesPlayed' && result.status !== 'APPROVED')} min="0" type="number" value={entry[field]} onChange={(event) => updateEntry(result.id, entry.playerId, field, Number(event.target.value))} /></td>)}<td className="py-2.5"><input className="h-4 w-4 accent-pitch-800" checked={entry.cleanSheet} disabled={!editable} onChange={(event) => updateEntry(result.id, entry.playerId, 'cleanSheet', event.target.checked)} type="checkbox" /></td></tr>)}</tbody></table></div>
                    </div>
                  )}
                  <div className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2"><label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Man of the Match (optional)<select className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-slate-700" disabled={!editable} value={record.motmPlayerId} onChange={(event) => updateRecord(result.id, { motmPlayerId: event.target.value })}><option value="">No MOTM selected</option>{record.entries.filter((entry) => entry.appeared).map((entry) => <option key={entry.playerId} value={entry.playerId}>{entry.player.fullName}</option>)}</select></label>{result.status === 'APPROVED' && <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Correction reason<input className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case tracking-normal text-slate-700" value={record.reason} onChange={(event) => updateRecord(result.id, { reason: event.target.value })} placeholder="Explain the correction" /></label>}</div>
                  <button className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-pitch-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto" disabled={!editable || busyId === result.id || (result.status === 'APPROVED' && !record.reason.trim())} onClick={() => void save(record)} type="button"><Save size={16} />{result.status === 'APPROVED' ? 'Correct statistics' : 'Save statistics'}</button>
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
