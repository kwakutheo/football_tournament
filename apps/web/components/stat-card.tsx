import type { LucideIcon } from 'lucide-react';

export function StatCard({ label, value, detail, icon: Icon, tone }: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone: 'green' | 'orange' | 'blue';
}) {
  const toneClasses = {
    green: 'bg-emerald-50 text-emerald-700',
    orange: 'bg-orange-50 text-orange-700',
    blue: 'bg-sky-50 text-sky-700'
  };

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
          <p className="mt-2.5 text-2xl font-bold tracking-tight text-pitch-950 sm:mt-3 sm:text-3xl">{value}</p>
          <p className="mt-1.5 text-xs font-medium text-slate-400 sm:mt-2">{detail}</p>
        </div>
        <div className={`shrink-0 rounded-xl p-2.5 sm:p-3 ${toneClasses[tone]}`}><Icon size={19} /></div>
      </div>
    </div>
  );
}
