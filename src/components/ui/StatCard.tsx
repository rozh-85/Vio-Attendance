import { cn } from '@/utils/cn';

type Tone = 'neutral' | 'success' | 'info' | 'warning' | 'danger' | 'note';

const tones: Record<Tone, string> = {
  neutral: 'bg-card border-slate-200 text-ink-900',
  success: 'bg-emerald-50/70 border-emerald-100 text-emerald-700',
  info: 'bg-brand-50/70 border-brand-100 text-brand-700',
  warning: 'bg-amber-50/70 border-amber-100 text-amber-700',
  danger: 'bg-rose-50/70 border-rose-100 text-rose-700',
  note: 'bg-violet-50/70 border-violet-100 text-violet-700',
};

export function StatCard({
  value,
  label,
  tone = 'neutral',
}: {
  value: number | string;
  label: string;
  tone?: Tone;
}) {
  return (
    <div className={cn('min-w-0 rounded-2xl border p-3 sm:p-5', tones[tone])}>
      <div className="text-2xl font-semibold tabular-nums sm:text-3xl">{value}</div>
      <div className="mt-1 text-xs font-medium text-ink-500 sm:text-sm">{label}</div>
    </div>
  );
}
