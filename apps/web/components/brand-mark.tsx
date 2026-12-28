import { Trophy } from 'lucide-react';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-coral text-pitch-950 shadow-lg shadow-coral/20">
        <Trophy size={19} strokeWidth={2.5} />
      </div>
      {!compact && (
        <div>
          <p className="text-sm font-bold tracking-tight text-white">O  T  W  E  T  I  R  I</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-white/45">Football tournament</p>
        </div>
      )}
    </div>
  );
}
