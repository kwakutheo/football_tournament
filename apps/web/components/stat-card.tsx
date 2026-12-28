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
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-pitch-950">{value}</p>
          <p className="mt-2 text-xs font-medium text-slate-400">{detail}</p>
        </div>
        <div className={`rounded-xl p-3 ${toneClasses[tone]}`}><Icon size={19} /></div>
      </div>
    </div>
  );
}
