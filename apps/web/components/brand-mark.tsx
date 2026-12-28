import { Trophy } from 'lucide-react';

export function BrandMark({ compact = false, tone = 'dark' }: { compact?: boolean; tone?: 'dark' | 'light' }) {
  return (
    <div className="flex shrink-0 items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-coral text-pitch-950 shadow-lg shadow-coral/20">
        <Trophy size={19} strokeWidth={2.5} />
      </div>
      {!compact && (
        <div className="min-w-0">
          <p className={`whitespace-nowrap text-sm font-bold uppercase tracking-[0.28em] ${tone === 'light' ? 'text-pitch-950' : 'text-white'}`}>
            OTWETIRI
          </p>
          <p className={`whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.2em] ${tone === 'light' ? 'text-slate-500' : 'text-white/45'}`}>
            Football tournament
          </p>
        </div>
      )}
    </div>
  );
}
