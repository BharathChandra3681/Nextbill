import { fyRange, fyForDate } from '@billing/shared';
import { todayIso } from '@/lib/utils';
import { Input } from './ui/input';
import { cn } from '@/lib/utils';

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function presetRange(
  preset: 'this-month' | 'last-month' | 'this-quarter' | 'this-fy',
  today = todayIso(),
) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (preset === 'this-month')
    return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
  if (preset === 'last-month') {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(lastDay(py, pm))}` };
  }
  if (preset === 'this-quarter') {
    // Financial-year quarters: Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar
    const qStart = m >= 4 ? Math.floor((m - 4) / 3) * 3 + 4 : 1;
    const qEnd = qStart + 2;
    return { from: `${y}-${pad(qStart)}-01`, to: `${y}-${pad(qEnd)}-${pad(lastDay(y, qEnd))}` };
  }
  return fyRange(fyForDate(today));
}

const PRESETS = [
  ['this-month', 'This month'],
  ['last-month', 'Last month'],
  ['this-quarter', 'This quarter'],
  ['this-fy', 'This FY'],
] as const;

export function DateRange({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (r: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PRESETS.map(([k, label]) => {
        const r = presetRange(k);
        const active = r.from === from && r.to === to;
        return (
          <button
            key={k}
            type="button"
            onClick={() => onChange(r)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs',
              active
                ? 'border-brand-500 bg-brand-50 text-brand-700'
                : 'border-slate-300 text-slate-600 hover:bg-slate-50',
            )}
          >
            {label}
          </button>
        );
      })}
      <Input
        type="date"
        value={from}
        onChange={(e) => onChange({ from: e.target.value, to })}
        className="h-8 w-36"
        aria-label="From"
      />
      <span className="text-slate-400">–</span>
      <Input
        type="date"
        value={to}
        onChange={(e) => onChange({ from, to: e.target.value })}
        className="h-8 w-36"
        aria-label="To"
      />
    </div>
  );
}
