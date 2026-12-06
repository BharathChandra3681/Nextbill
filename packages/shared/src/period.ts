/** Service periods / timelines (docs/SPEC.md → Staff augmentation details). Dates are ISO strings (YYYY-MM-DD). */

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function utc(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
}

/** Same day-of-month `n` months later, clamped to the month's last day (31 Jan + 1 month → 28/29 Feb). */
function addMonths(iso: string, n: number): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7)) - 1 + n;
  const d = Number(iso.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d, last));
}

/** A staff-augmentation line billed as one fixed amount for its timeline (not per hour/day/month). */
export function isFixedStaffLine(l: { lineKind?: string | null; unit?: string | null }): boolean {
  return l.lineKind === 'staff_aug' && l.unit === 'fixed';
}

/**
 * Length of an inclusive period, for printing next to a timeline:
 * whole months when it runs from a day to the day before the same date N months later
 * ("1 Nov – 31 Jan" → "3 months", "15 Nov – 14 Dec" → "1 month"), otherwise days ("10 days").
 * Returns null when a date is missing or the end is before the start.
 */
export function periodLength(
  start: string | null | undefined,
  end: string | null | undefined,
): string | null {
  if (!start || !end || !ISO.test(start) || !ISO.test(end)) return null;
  const a = utc(start);
  const b = utc(end);
  if (b < a) return null;
  const DAY = 86400000;
  for (let n = 1; n <= 120; n++) {
    const lastDay = addMonths(start, n) - DAY;
    if (lastDay === b) return n === 1 ? '1 month' : `${n} months`;
    if (lastDay > b) break;
  }
  const days = Math.round((b - a) / DAY) + 1;
  return days === 1 ? '1 day' : `${days} days`;
}
