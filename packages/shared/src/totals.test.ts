import { describe, expect, it } from 'vitest';
import { allocateProportionally, computeLineAmount, computeTotals, type LineInput } from './totals';

const line = (quantity: string, rateMinor: number, extra: Partial<LineInput> = {}): LineInput => ({
  quantity,
  rateMinor,
  isTaxable: true,
  gstRate: '18',
  sacCode: '998313',
  ...extra,
});

describe('line amounts', () => {
  it('multiplies hours by rate exactly', () => {
    expect(computeLineAmount(line('42.5', 250000))).toBe(10625000); // 42.5 hrs × ₹2,500 = ₹1,06,250.00
    expect(computeLineAmount(line('168', 4500))).toBe(756000); // 168 × $45 = $7,560.00
    expect(computeLineAmount(line('0.33', 333))).toBe(110); // 109.89 → 110
  });

  it('adds overtime and subtracts deductions and the line discount', () => {
    // 160 h × $45 + 6 h OT × $60 − 8 h leave × $45 − $10 discount
    const amount = computeLineAmount(
      line('160', 4500, { otQuantity: '6', otRateMinor: 6000, deductionQuantity: '8', discountMinor: 1000 }),
    );
    expect(amount).toBe(720000 + 36000 - 36000 - 1000);
  });
});

describe('proportional allocation', () => {
  it('always adds up exactly', () => {
    const parts = allocateProportionally(1000, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(parts.sort()).toEqual([333, 333, 334]);
    expect(allocateProportionally(500, [300, 100, 0])).toEqual([375, 125, 0]);
    expect(allocateProportionally(0, [1, 2])).toEqual([0, 0]);
  });
});

describe('document totals', () => {
  it('Karnataka → Karnataka: ₹1,00,000 at 18% = CGST 9,000 + SGST 9,000, total ₹1,18,000', () => {
    const t = computeTotals({
      lines: [line('1', 10000000)],
      taxMode: 'intra',
      currency: 'INR',
      roundOffEnabled: true,
    });
    expect(t.cgst).toBe(900000);
    expect(t.sgst).toBe(900000);
    expect(t.igst).toBe(0);
    expect(t.total).toBe(11800000);
    expect(t.totalInr).toBe(11800000);
    expect(t.roundOff).toBe(0);
  });

  it('Karnataka → Maharashtra: IGST ₹18,000', () => {
    const t = computeTotals({
      lines: [line('1', 10000000)],
      taxMode: 'inter',
      currency: 'INR',
      roundOffEnabled: true,
    });
    expect(t.igst).toBe(1800000);
    expect(t.cgst + t.sgst).toBe(0);
    expect(t.total).toBe(11800000);
  });

  it('US client, 168 h × $45, export without IGST: $7,560.00, no tax, INR equivalent', () => {
    const t = computeTotals({
      lines: [line('168', 4500)],
      taxMode: 'export_none',
      currency: 'USD',
      roundOffEnabled: true,
      exchangeRate: '84.000000',
    });
    expect(t.total).toBe(756000);
    expect(t.cgst + t.sgst + t.igst).toBe(0);
    expect(t.roundOff).toBe(0);
    expect(t.totalInr).toBe(63504000);
  });

  it('US client with export_igst: IGST in USD and INR', () => {
    const t = computeTotals({
      lines: [line('168', 4500)],
      taxMode: 'export_igst',
      currency: 'USD',
      roundOffEnabled: true,
      exchangeRate: '84',
    });
    expect(t.igst).toBe(136080); // $1,360.80
    expect(t.total).toBe(892080);
    expect(t.taxableInr).toBe(63504000);
    expect(t.igstInr).toBe(11430720); // ₹1,14,307.20
    expect(t.totalInr).toBe(74934720);
  });

  it('rounds an INR total of ₹10,001.50 to ₹10,002 with round off +0.50', () => {
    const t = computeTotals({
      lines: [line('1', 1000150, { isTaxable: false, lineKind: 'reimbursement' })],
      taxMode: 'intra',
      currency: 'INR',
      roundOffEnabled: true,
    });
    expect(t.roundOff).toBe(50);
    expect(t.total).toBe(1000200);
  });

  it('rounds down below .50 and skips round-off when it is turned off', () => {
    const on = computeTotals({
      lines: [line('1', 1000149, { isTaxable: false })],
      taxMode: 'intra',
      currency: 'INR',
      roundOffEnabled: true,
    });
    expect(on.roundOff).toBe(-49);
    expect(on.total).toBe(1000100);
    const off = computeTotals({
      lines: [line('1', 1000150, { isTaxable: false })],
      taxMode: 'intra',
      currency: 'INR',
      roundOffEnabled: false,
    });
    expect(off.roundOff).toBe(0);
    expect(off.total).toBe(1000150);
  });

  it('keeps cents on foreign totals (no round-off)', () => {
    const t = computeTotals({
      lines: [line('1', 1000150)],
      taxMode: 'export_none',
      currency: 'USD',
      roundOffEnabled: true,
      exchangeRate: '84',
    });
    expect(t.total).toBe(1000150);
    expect(t.roundOff).toBe(0);
  });

  it('applies a document-level discount before tax, spread across lines', () => {
    // ₹60,000 + ₹40,000, ₹10,000 discount → shares 6,000 / 4,000; taxable 90,000; IGST 16,200
    const t = computeTotals({
      lines: [line('1', 6000000), line('1', 4000000)],
      docDiscountMinor: 1000000,
      taxMode: 'inter',
      currency: 'INR',
      roundOffEnabled: true,
    });
    expect(t.subtotal).toBe(10000000);
    expect(t.lines.map((l) => l.discountShare)).toEqual([600000, 400000]);
    expect(t.taxable).toBe(9000000);
    expect(t.igst).toBe(1620000);
    expect(t.total).toBe(10620000);
    const noDiscount = computeTotals({
      lines: [line('1', 6000000), line('1', 4000000)],
      taxMode: 'inter',
      currency: 'INR',
      roundOffEnabled: true,
    });
    expect(noDiscount.igst - t.igst).toBe(180000); // tax falls by 18% of the discount
  });

  it('adds non-taxable reimbursements after tax and leaves them out of the tax summary', () => {
    const t = computeTotals({
      lines: [
        line('1', 10000000),
        line('1', 3104000, { isTaxable: false, gstRate: '0', sacCode: null, lineKind: 'reimbursement' }),
      ],
      taxMode: 'intra',
      currency: 'INR',
      roundOffEnabled: true,
    });
    expect(t.taxable).toBe(10000000);
    expect(t.nonTaxable).toBe(3104000);
    expect(t.total).toBe(10000000 + 1800000 + 3104000);
    expect(t.taxSummary).toEqual([
      { sacCode: '998313', gstRate: '18.00', taxable: 10000000, cgst: 900000, sgst: 900000, igst: 0 },
    ]);
  });

  it('groups the tax summary by SAC and rate', () => {
    const t = computeTotals({
      lines: [
        line('1', 100000),
        line('2', 100000),
        line('1', 50000, { sacCode: '998314' }),
        line('1', 10000, { gstRate: '12' }),
      ],
      taxMode: 'inter',
      currency: 'INR',
      roundOffEnabled: false,
    });
    expect(t.taxSummary).toHaveLength(3);
    expect(t.taxSummary.find((r) => r.sacCode === '998313' && r.gstRate === '18.00')?.taxable).toBe(300000);
    expect(t.taxSummary.reduce((a, r) => a + r.igst, 0)).toBe(t.igst);
  });

  it('sums per-line rounded tax (not tax on the sum)', () => {
    // Each line 1050 paise × 9% = 94.5 → 95; two lines → 190 per half (tax on sum would be 189)
    const t = computeTotals({
      lines: [line('1', 1050), line('1', 1050)],
      taxMode: 'intra',
      currency: 'INR',
      roundOffEnabled: false,
    });
    expect(t.cgst).toBe(190);
    expect(t.sgst).toBe(190);
  });
});
