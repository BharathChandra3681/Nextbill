import { describe, expect, it } from 'vitest';
import { decideTaxMode, lineTax, placeOfSupplyFor } from './tax';

describe('tax decision', () => {
  const company = { companyStateCode: '29', foreignTaxMode: 'none' as const };

  it('same state → intra (CGST + SGST)', () => {
    expect(decideTaxMode({ ...company, clientKind: 'domestic', clientStateCode: '29' })).toBe('intra');
  });
  it('other state → inter (IGST)', () => {
    expect(decideTaxMode({ ...company, clientKind: 'domestic', clientStateCode: '27' })).toBe('inter');
  });
  it('foreign client follows the foreign tax mode setting', () => {
    expect(decideTaxMode({ ...company, clientKind: 'foreign' })).toBe('export_none');
    expect(decideTaxMode({ ...company, foreignTaxMode: 'igst', clientKind: 'foreign' })).toBe('export_igst');
  });
  it('place of supply is the client state, or 96 for exports', () => {
    expect(placeOfSupplyFor('domestic', '27')).toBe('27');
    expect(placeOfSupplyFor('foreign', null)).toBe('96');
  });
});

describe('line tax', () => {
  it('splits intra-state GST into equal halves, each rounded half-up', () => {
    expect(lineTax(10000000, '18', 'intra')).toEqual({ cgst: 900000, sgst: 900000, igst: 0 });
    // 1001 paise × 9% = 90.09 → 90 each
    expect(lineTax(1001, '18', 'intra')).toEqual({ cgst: 90, sgst: 90, igst: 0 });
    // 1050 × 9% = 94.5 → 95 (half-up)
    expect(lineTax(1050, '18', 'intra')).toEqual({ cgst: 95, sgst: 95, igst: 0 });
  });
  it('charges full-rate IGST inter-state and for export_igst', () => {
    expect(lineTax(10000000, '18', 'inter')).toEqual({ cgst: 0, sgst: 0, igst: 1800000 });
    expect(lineTax(756000, '18', 'export_igst')).toEqual({ cgst: 0, sgst: 0, igst: 136080 });
  });
  it('charges nothing for export_none or non-taxable lines', () => {
    expect(lineTax(756000, '18', 'export_none')).toEqual({ cgst: 0, sgst: 0, igst: 0 });
    expect(lineTax(756000, '18', 'inter', false)).toEqual({ cgst: 0, sgst: 0, igst: 0 });
  });
});
