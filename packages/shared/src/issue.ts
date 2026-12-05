/** Validation before Issue (docs/SPEC.md → Business rules → Validation before Issue). */
export type IssueCheckInput = {
  clientId?: string | null;
  clientKind?: 'domestic' | 'foreign' | null;
  clientGstin?: string | null;
  currency: string;
  exchangeRate?: string | null;
  bankAccountId?: string | null;
  issueDate?: string | null;
  total: number;
  lines: Array<{ title?: string | null; sacCode?: string | null; isTaxable?: boolean; lineKind?: string }>;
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
  });
  if (!(doc.total > 0)) problems.push({ field: 'total', message: 'The total must be above zero' });
  if (doc.currency !== 'INR' && !(doc.exchangeRate && Number(doc.exchangeRate) > 0))
    problems.push({
      field: 'exchangeRate',
      message: 'Enter the exchange rate (INR per 1 ' + doc.currency + ')',
    });
  if (!doc.bankAccountId) problems.push({ field: 'bankAccount', message: 'Select a bank account' });
  if (!doc.issueDate) problems.push({ field: 'issueDate', message: 'Enter the date' });
  if (doc.clientId && doc.clientKind === 'domestic' && !doc.clientGstin)
    warnings.push({ field: 'client', message: 'Client has no GSTIN — this will be a B2C invoice' });
  return { problems, warnings };
}
