import { describe, expect, it } from 'vitest';
import {
  formatDocNumber,
  fyForDate,
  fyRange,
  isValidGstDocNumber,
  numberToFileName,
  validateNumberFormat,
} from './numbering';
import { NUMBER_FORMAT_DEFAULTS } from './constants';

describe('financial year', () => {
  it('switches on 1 April', () => {
    expect(fyForDate('2027-03-31')).toBe('2026-27');
    expect(fyForDate('2027-04-01')).toBe('2027-28');
    expect(fyForDate('2026-12-05')).toBe('2026-27');
    expect(fyForDate('2026-01-15')).toBe('2025-26');
    expect(fyForDate('2099-04-01')).toBe('2099-00');
  });
  it('gives the date range of a FY', () => {
    expect(fyRange('2026-27')).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(fyRange('2027-28')).toEqual({ from: '2027-04-01', to: '2028-03-31' });
  });
});

describe('document numbers', () => {
  it('formats the defaults', () => {
    expect(formatDocNumber(NUMBER_FORMAT_DEFAULTS.invoice, '2026-27', 1)).toBe('INV/2026-27/0001');
    expect(formatDocNumber(NUMBER_FORMAT_DEFAULTS.credit_note, '2026-27', 42)).toBe('CN/2026-27/0042');
    expect(formatDocNumber('RC-{SEQ:5}', '2026-27', 7)).toBe('RC-00007');
  });

  it('enforces the 16-character GST limit and allowed characters', () => {
    expect(isValidGstDocNumber('INV/2026-27/0001')).toBe(true); // exactly 16
    expect(isValidGstDocNumber('INV/2026-27/00001')).toBe(false); // 17
    expect(isValidGstDocNumber('INV 2026')).toBe(false);
    expect(isValidGstDocNumber('INV_1')).toBe(false);
    expect(isValidGstDocNumber('')).toBe(false);
  });

  it('validates formats', () => {
    for (const f of Object.values(NUMBER_FORMAT_DEFAULTS)) expect(validateNumberFormat(f)).toBeNull();
    expect(validateNumberFormat('INVOICE/{FY}/{SEQ:4}')).toMatch(/at most 16/);
    expect(validateNumberFormat('INV/{FY}')).toMatch(/SEQ/);
    expect(validateNumberFormat('INV/{YEAR}/{SEQ:3}')).toMatch(/Only/);
    expect(validateNumberFormat('INV #{SEQ:3}')).toMatch(/letters/);
  });

  it('makes file names', () => {
    expect(numberToFileName('INV/2026-27/0001')).toBe('INV-2026-27-0001');
  });
});
