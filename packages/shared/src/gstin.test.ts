import { describe, expect, it } from 'vitest';
import { gstinCheckChar, validateGstin } from './gstin';
import { issueProblems } from './issue';

describe('GSTIN', () => {
  it('accepts a valid GSTIN and extracts state and PAN', () => {
    expect(validateGstin('27AAPFU0939F1ZV')).toEqual({ valid: true, stateCode: '27', pan: 'AAPFU0939F' });
    expect(validateGstin(' 27aapfu0939f1zv ')).toMatchObject({ valid: true });
  });
  it('rejects wrong length, structure and checksum', () => {
    expect(validateGstin('27AAPFU0939F1Z')).toMatchObject({ valid: false });
    expect(validateGstin('27AAPFU0939F1ZX')).toEqual({
      valid: false,
      reason: 'GSTIN checksum does not match',
    });
    expect(validateGstin('2AAAPFU0939F1ZV')).toMatchObject({ valid: false });
  });
  it('computes check characters', () => {
    const body = '29AAACZ1234A1Z';
    expect(validateGstin(body + gstinCheckChar(body)).valid).toBe(true);
  });
});

describe('issue checklist', () => {
  const ok = {
    clientId: 'c',
    clientKind: 'domestic' as const,
    clientGstin: '27AAPFU0939F1ZV',
    currency: 'INR',
    bankAccountId: 'b',
    issueDate: '2026-12-05',
    total: 100,
    lines: [{ title: 'Work', sacCode: '998313' }],
  };
  it('passes a complete invoice', () => {
    expect(issueProblems(ok)).toEqual({ problems: [], warnings: [] });
  });
  it('lists every blocker', () => {
    const r = issueProblems({
      ...ok,
      clientId: null,
      currency: 'USD',
      bankAccountId: null,
      total: 0,
      lines: [{ title: 'x', sacCode: '' }],
    });
    expect(r.problems.map((p) => p.field)).toEqual([
      'client',
      'lines.0.sacCode',
      'total',
      'exchangeRate',
      'bankAccount',
    ]);
  });
  it('lets non-taxable reimbursements go without a SAC code', () => {
    expect(
      issueProblems({
        ...ok,
        lines: [{ title: 'AWS', sacCode: null, lineKind: 'reimbursement', isTaxable: false }],
      }).problems,
    ).toEqual([]);
  });
  it('only warns for a domestic client without GSTIN (B2C)', () => {
    const r = issueProblems({ ...ok, clientGstin: null });
    expect(r.problems).toEqual([]);
    expect(r.warnings[0]?.message).toMatch(/B2C/);
  });
});
