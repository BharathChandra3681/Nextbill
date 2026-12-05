import {
  formatMoney,
  formatQty,
  OUTSIDE_INDIA_CODE,
  stateName,
  UNIT_LABELS,
  type CurrencyInfo,
} from '@billing/shared';
import type { PaperLine } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (iso: string) => ({
  y: Number(iso.slice(0, 4)),
  m: Number(iso.slice(5, 7)),
  d: Number(iso.slice(8, 10)),
});

/** "1–30 Nov 2026", "15 Nov – 14 Dec 2026", "20 Dec 2026 – 10 Jan 2027" */
export function formatPeriod(start: string | null, end: string | null): string {
  if (!start && !end) return '';
  if (!start || !end) {
    const p = parts((start ?? end)!);
    return `${start ? 'From' : 'Until'} ${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
  }
  const a = parts(start);
  const b = parts(end);
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  if (a.y === b.y) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  return `${a.d} ${MONTHS[a.m - 1]} ${a.y} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
}

export function placeOfSupplyLabel(code: string | null): string {
  if (!code) return '';
  if (code === OUTSIDE_INDIA_CODE) return 'Outside India (96)';
  return `${stateName(code)} (${code})`;
}

export function unitLabel(unit: string, qty?: string): string {
  if (unit === 'month' && qty && Number(qty) > 1) return 'months';
  return UNIT_LABELS[unit] ?? unit;
}

/** Third line of a staff-augmentation row: "Overtime 6 hrs × $60.00; Leave −1 day". */
export function overtimeLine(l: PaperLine, cur: CurrencyInfo): string {
  const bits: string[] = [];
  if (l.otQuantity && Number(l.otQuantity) > 0 && l.otRateMinor)
    bits.push(
      `Overtime ${formatQty(l.otQuantity)} ${unitLabel(l.unit, l.otQuantity)} × ${formatMoney(l.otRateMinor, cur)}`,
    );
  if (l.deductionQuantity && Number(l.deductionQuantity) > 0)
    bits.push(
      `${l.deductionNote || 'Deduction'} −${formatQty(l.deductionQuantity)} ${unitLabel(l.unit, l.deductionQuantity)}`,
    );
  return bits.join('; ');
}

export function rateLabel(rates: string[]): string {
  const uniq = [...new Set(rates.map((r) => Number(r)))];
  return uniq.length === 1 ? ` @ ${uniq[0]}%` : '';
}

export function trimRate(r: string | null | undefined): string {
  if (!r) return '';
  const n = Number(r);
  return Number.isFinite(n) ? n.toFixed(Math.max(2, (String(n).split('.')[1] ?? '').length)) : r;
}
