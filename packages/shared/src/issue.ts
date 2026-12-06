/** Validation before Issue (docs/SPEC.md → Business rules → Validation before Issue). */
import { isFixedStaffLine } from './period';

export type IssueCheckInput = {
  clientId?: string | null;
  clientKind?: 'domestic' | 'foreign' | null;
  clientGstin?: string | null;
  currency: string;
  exchangeRate?: string | null;
  bankAccountId?: string | null;
  issueDate?: string | null;
  total: number;
  lines: Array<{
    title?: string | null;
    sacCode?: string | null;
    isTaxable?: boolean;
    lineKind?: string;
    quantity?: string | null;
    unit?: string | null;
    periodStart?: string | null;
    periodEnd?: string | null;
    timesheetHours?: string[];
  }>;
};

export type IssueProblem = { field: string; message: string };

/** Lines that are blank everywhere are ignored (the editor always keeps one empty "next line"). */
export function isBlankLine(l: {
  title?: string | null;
  quantity?: string | null;
  rateMinor?: number | null;
}): boolean {
  return !l.title?.trim() && (!l.quantity || Number(l.quantity) === 0) && !l.rateMinor;
}

export function issueProblems(doc: IssueCheckInput): { problems: IssueProblem[]; warnings: IssueProblem[] } {
  const problems: IssueProblem[] = [];
  const warnings: IssueProblem[] = [];
  if (!doc.clientId) problems.push({ field: 'client', message: 'Select a client' });
  if (doc.lines.length === 0) problems.push({ field: 'lines', message: 'Add at least one line' });
  doc.lines.forEach((l, i) => {
    if (!l.title?.trim())
      problems.push({ field: `lines.${i}.title`, message: `Line ${i + 1} needs a description` });
    // Reimbursements outside GST (not taxable) are not a supply, so they carry no SAC code.
    const needsSac = !(l.lineKind === 'reimbursement' && l.isTaxable === false);
    if (needsSac && !l.sacCode?.trim())
      problems.push({ field: `lines.${i}.sacCode`, message: `Line ${i + 1} needs a SAC code` });
    if (isFixedStaffLine(l) && (!l.periodStart || !l.periodEnd))
      problems.push({
        field: `lines.${i}.period`,
        message: `Line ${i + 1}: a fixed-fee staff line needs its timeline (start and end dates)`,
      });
    if (l.periodStart && l.periodEnd && l.periodEnd < l.periodStart)
      problems.push({
        field: `lines.${i}.period`,
        message: `Line ${i + 1}: the end date is before the start date`,
      });
    if (l.timesheetHours && l.timesheetHours.length > 0) {
      const total = timesheetTotal(l.timesheetHours);
      const qty = hundredths(l.quantity ?? '0');
      if (total !== qty)
        problems.push({
          field: `lines.${i}.timesheet`,
          message: `Line ${i + 1}: timesheet total (${total / 100} h) must equal the quantity (${qty / 100})`,
        });
    }
  });
  if (!(doc.total > 0)) problems.push({ field: 'total', message: 'The total must be above zero' });
  if (doc.currency !== 'INR' && !(doc.exchangeRate && Number(doc.exchangeRate) > 0))
    problems.push({
      field: 'exchangeRate',
      message: 'Enter the exchange rate (INR per 1 ' + doc.currency + ')',
    });
  if (!doc.issueDate) problems.push({ field: 'issueDate', message: 'Enter the date' });
  if (doc.clientId && doc.clientKind === 'domestic' && !doc.clientGstin)
    warnings.push({ field: 'client', message: 'Client has no GSTIN — this will be a B2C invoice' });
  return { problems, warnings };
}

/** "42.5" → 4250 (exact, two decimals). */
export function hundredths(q: string | number): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(q).trim());
  if (!m) return NaN;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Sum of timesheet hours in hundredths of an hour (no floats). */
export function timesheetTotal(hours: string[]): number {
  return hours.reduce((s, h) => s + (hundredths(h) || 0), 0);
}

/** Parses pasted Excel/CSV rows: "date, hours, note" (comma, semicolon or tab). Dates: YYYY-MM-DD or DD/MM/YYYY or DD-MM-YYYY. */
export function parseTimesheet(text: string): {
  rows: Array<{ workDate: string; hours: string; note: string | null }>;
  errors: string[];
} {
  const rows: Array<{ workDate: string; hours: string; note: string | null }> = [];
  const errors: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
      const cells = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
      const [d = '', h = '', ...rest] = cells;
      let iso: string | null = null;
      let m: RegExpExecArray | null;
      if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(d)))
        iso = `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
      else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(d)))
        iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
      if (!iso) {
        if (i === 0 && /date/i.test(d)) return; // header row
        errors.push(`Row ${i + 1}: "${d}" is not a date`);
        return;
      }
      const hours = h.replace(',', '.');
      if (!/^\d{1,2}(\.\d{1,2})?$/.test(hours) || Number(hours) > 24) {
        errors.push(`Row ${i + 1}: "${h}" is not a number of hours`);
        return;
      }
      rows.push({ workDate: iso, hours, note: rest.join(', ') || null });
    });
  return { rows, errors };
}
