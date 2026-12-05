/**
 * Document numbering (docs/SPEC.md → Business rules → Numbering).
 * Tokens: {FY} → "2026-27", {SEQ:n} → sequence zero-padded to n digits.
 */

export const GST_NUMBER_MAX = 16;
const GST_NUMBER_RE = /^[A-Za-z0-9/-]+$/;
const SEQ_RE = /\{SEQ:(\d)\}/g;

/** Financial year label for an ISO date (YYYY-MM-DD). FY runs from `startMonth` (April) to the month before. */
export function fyForDate(isoDate: string, startMonth = 4): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`Invalid date: ${isoDate}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const startYear = month >= startMonth ? year : year - 1;
  const end = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${end}`;
}

/** First and last ISO dates of a financial year label like "2026-27". */
export function fyRange(fy: string, startMonth = 4): { from: string; to: string } {
  const startYear = Number(fy.slice(0, 4));
  const from = `${startYear}-${String(startMonth).padStart(2, '0')}-01`;
  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  const endYear = startMonth === 1 ? startYear : startYear + 1;
  const lastDay = new Date(Date.UTC(endYear, endMonth, 0)).getUTCDate();
  const to = `${endYear}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { from, to };
}

export function formatDocNumber(format: string, fy: string, seq: number): string {
  if (!Number.isInteger(seq) || seq < 1) throw new Error('Sequence must be a positive integer');
  return format
    .replace(/\{FY\}/g, fy)
    .replace(SEQ_RE, (_, n: string) => String(seq).padStart(Number(n), '0'));
}

/** GST rule: at most 16 characters, letters, digits, "/" and "-" only. */
export function isValidGstDocNumber(n: string): boolean {
  return n.length > 0 && n.length <= GST_NUMBER_MAX && GST_NUMBER_RE.test(n);
}

/** Returns an error message, or null when the format is usable. */
export function validateNumberFormat(format: string): string | null {
  const seqTokens = format.match(SEQ_RE) ?? [];
  if (seqTokens.length !== 1) return 'The format must contain exactly one {SEQ:n} token, e.g. {SEQ:4}';
  const digits = Number(/\{SEQ:(\d)\}/.exec(format)?.[1] ?? '0');
  if (digits < 1) return 'SEQ needs at least 1 digit';
  const leftover = format.replace(/\{FY\}/g, '').replace(SEQ_RE, '');
  if (/[{}]/.test(leftover)) return 'Only {FY} and {SEQ:n} tokens are supported';
  if (leftover && !GST_NUMBER_RE.test(leftover)) return 'Use only letters, digits, "/" and "-"';
  const sample = formatDocNumber(format, '2026-27', Number('9'.repeat(digits)));
  if (sample.length > GST_NUMBER_MAX)
    return `Numbers would be ${sample.length} characters (e.g. ${sample}); GST allows at most ${GST_NUMBER_MAX}`;
  return null;
}

/** File-name friendly version of a document number: "/" → "-". */
export function numberToFileName(n: string): string {
  return n.replace(/\//g, '-');
}
