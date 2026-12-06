import { Decimal, formatMoney, type CurrencyInfo } from '@billing/shared';
import type { PaperLine } from '@/components/paper/types';
import type { RateCard } from '@/lib/types';

/** Soft hints under a line: rate differs from the client's rate card, or hours exceed the cap. Never blocking. */
export function lineHintsFor(line: PaperLine, rateCards: RateCard[], currency: CurrencyInfo): string[] {
  if (line.lineKind !== 'staff_aug' || !line.rateCardId) return [];
  const rc = rateCards.find((r) => r.id === line.rateCardId);
  if (!rc) return [];
  const hints: string[] = [];
  if (rc.currency === currency.code && line.rateMinor !== rc.rateMinor)
    hints.push(
      `Differs from rate card (${formatMoney(rc.rateMinor, currency)}${rc.unit === 'fixed' ? ' fixed fee' : ` / ${rc.unit}`})`,
    );
  if (
    rc.currency === currency.code &&
    line.otRateMinor !== null &&
    rc.overtimeRateMinor !== null &&
    line.otRateMinor !== rc.overtimeRateMinor &&
    line.otQuantity
  )
    hints.push(`Overtime rate differs from rate card (${formatMoney(rc.overtimeRateMinor, currency)})`);
  if (rc.unit !== 'fixed' && rc.maxUnitsPerPeriod && line.quantity && /^\d+(\.\d+)?$/.test(line.quantity)) {
    const total = new Decimal(line.quantity).plus(
      line.otQuantity && /^\d+(\.\d+)?$/.test(line.otQuantity) ? line.otQuantity : 0,
    );
    if (total.gt(rc.maxUnitsPerPeriod))
      hints.push(`Above the cap of ${Number(rc.maxUnitsPerPeriod)} ${rc.unit}s per period`);
  }
  return hints;
}
