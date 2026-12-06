import { describe, expect, it } from 'vitest';
import { isFixedStaffLine, periodLength } from './period';
import { issueProblems } from './issue';

describe('periodLength (timeline shown on fixed-fee staff lines)', () => {
  it('counts whole months', () => {
    expect(periodLength('2026-11-01', '2026-11-30')).toBe('1 month');
    expect(periodLength('2026-11-01', '2027-01-31')).toBe('3 months');
    expect(periodLength('2026-11-15', '2026-12-14')).toBe('1 month');
    expect(periodLength('2026-01-01', '2026-12-31')).toBe('12 months');
    expect(periodLength('2027-02-01', '2027-02-28')).toBe('1 month');
  });
  it('falls back to days (inclusive)', () => {
    expect(periodLength('2026-12-01', '2026-12-10')).toBe('10 days');
    expect(periodLength('2026-12-01', '2026-12-01')).toBe('1 day');
    expect(periodLength('2026-11-15', '2026-12-20')).toBe('36 days');
  });
  it('returns null for missing or reversed dates', () => {
    expect(periodLength(null, '2026-12-01')).toBeNull();
    expect(periodLength('2026-12-10', '2026-12-01')).toBeNull();
  });
});

describe('fixed-fee staff lines', () => {
  const base = {
    clientId: 'c1',
    clientKind: 'foreign' as const,
    currency: 'INR',
    issueDate: '2026-12-06',
    total: 600000,
  };
  const line = {
    title: 'Senior developer',
    sacCode: '998314',
    lineKind: 'staff_aug',
    unit: 'fixed',
    quantity: '1',
  };

  it('is recognised by kind + unit', () => {
    expect(isFixedStaffLine(line)).toBe(true);
    expect(isFixedStaffLine({ ...line, unit: 'hour' })).toBe(false);
    expect(isFixedStaffLine({ ...line, lineKind: 'service' })).toBe(false);
  });

  it('needs a timeline before Issue', () => {
    const { problems } = issueProblems({ ...base, lines: [line] });
    expect(problems.map((p) => p.field)).toContain('lines.0.period');
    const ok = issueProblems({
      ...base,
      lines: [{ ...line, periodStart: '2026-11-01', periodEnd: '2027-01-31' }],
    });
    expect(ok.problems).toEqual([]);
  });

  it('rejects an end date before the start date on any line', () => {
    const { problems } = issueProblems({
      ...base,
      lines: [{ ...line, unit: 'hour', periodStart: '2026-12-10', periodEnd: '2026-12-01' }],
    });
    expect(problems).toContainEqual({
      field: 'lines.0.period',
      message: 'Line 1: the end date is before the start date',
    });
  });
});
