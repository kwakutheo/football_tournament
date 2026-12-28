'use client';

import Link from 'next/link';
import { ArrowLeft, History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getStoredAuthToken } from '../../../lib/api-client';

interface AuditEntry { id: string; action: string; entityType: string; entityId: string; reason: string | null; oldValues: unknown; newValues: unknown; createdAt: string; user: { fullName: string; username: string } | null; }

function jsonLabel(value: unknown): string {
  if (!value) return '—';
  const text = JSON.stringify(value);
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

export default function AuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load(): Promise<void> {
    const token = getStoredAuthToken();
    if (!token) { window.location.href = '/login'; return; }
    setLoading(true);
    try { setEntries(await apiRequest<AuditEntry[]>(filter ? `/audit-logs?entityType=${encodeURIComponent(filter)}` : '/audit-logs', undefined, token)); } catch { setError('The audit trail could not be loaded.'); } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [filter]);

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading audit trail…</div>;

  return (
    <div className="space-y-6">
      <section>
        <Link className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-pitch-700" href="/admin"><ArrowLeft size={16} className="shrink-0" />Back to overview</Link>
        <div className="mt-4 flex flex-col justify-between gap-4 sm:mt-6 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-coral">Governance</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-pitch-950 sm:text-3xl">Audit trail.</h2>
            <p className="mt-2.5 max-w-2xl text-sm leading-6 text-slate-500 sm:mt-3">Every important tournament change is recorded with the responsible user, action, reason, and before/after values.</p>
          </div>
          <History className="hidden shrink-0 text-coral sm:block" size={28} />
        </div>
      </section>
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
        <label className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Filter by entity
          <select className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-pitch-950 sm:w-64" value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">All changes</option>
            <option value="MATCH_RESULT">Match results</option>
            <option value="MATCH_EVENT">Match events</option>
            <option value="FIXTURE">Fixtures</option>
            <option value="COMPETITION">Competitions</option>
            <option value="PLAYER">Players</option>
          </select>
        </label>
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="divide-y divide-slate-100 md:hidden">
          {entries.map((entry) => (
            <div className="space-y-2 p-4 text-sm" key={entry.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-pitch-50 px-2.5 py-1 text-xs font-bold text-pitch-700">{entry.action.replaceAll('_', ' ')}</span>
                <span className="text-xs text-slate-400">{new Date(entry.createdAt).toLocaleString()}</span>
              </div>
              <div>
                <p className="font-semibold text-pitch-950">{entry.user?.fullName || 'System'}</p>
                <p className="text-xs text-slate-400">{entry.user?.username || 'system'} · {entry.entityType}</p>
              </div>
              {entry.reason && <p className="text-xs text-slate-600">{entry.reason}</p>}
              <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] leading-5 text-slate-500 break-all">
                <p>Before: {jsonLabel(entry.oldValues)}</p>
                <p className="mt-1">After: {jsonLabel(entry.newValues)}</p>
              </div>
            </div>
          ))}
          {entries.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-400">No audit records match this filter.</p>}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-[0.14em] text-slate-400"><tr><th className="px-5 py-4">When</th><th className="px-5 py-4">User</th><th className="px-5 py-4">Action</th><th className="px-5 py-4">Entity</th><th className="px-5 py-4">Reason</th><th className="px-5 py-4">Change snapshot</th></tr></thead>
            <tbody>{entries.map((entry) => <tr className="border-t border-slate-100 align-top" key={entry.id}><td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">{new Date(entry.createdAt).toLocaleString()}</td><td className="px-5 py-4"><p className="font-semibold text-pitch-950">{entry.user?.fullName || 'System'}</p><p className="text-xs text-slate-400">{entry.user?.username || 'system'}</p></td><td className="px-5 py-4"><span className="rounded-full bg-pitch-50 px-2.5 py-1 text-xs font-bold text-pitch-700">{entry.action.replaceAll('_', ' ')}</span></td><td className="px-5 py-4 text-xs text-slate-500">{entry.entityType}<br />{entry.entityId}</td><td className="max-w-xs px-5 py-4 text-xs text-slate-500">{entry.reason || '—'}</td><td className="max-w-sm break-all px-5 py-4 text-[11px] leading-5 text-slate-400"><p>Before: {jsonLabel(entry.oldValues)}</p><p className="mt-1">After: {jsonLabel(entry.newValues)}</p></td></tr>)}{entries.length === 0 && <tr><td className="px-5 py-8 text-center text-sm text-slate-400" colSpan={6}>No audit records match this filter.</td></tr>}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
