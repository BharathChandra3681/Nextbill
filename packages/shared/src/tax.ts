/** Tax decision and per-line GST (docs/SPEC.md → Business rules → Tax decision). */
import { Decimal, roundMinor } from './money';
import { OUTSIDE_INDIA_CODE, type TaxMode } from './constants';

export type TaxContext = {
  clientKind: 'domestic' | 'foreign';
  clientStateCode?: string | null;
  companyStateCode: string;
  foreignTaxMode: 'none' | 'igst';
};

export function decideTaxMode(ctx: TaxContext): TaxMode {
  if (ctx.clientKind === 'foreign') return ctx.foreignTaxMode === 'igst' ? 'export_igst' : 'export_none';
  return ctx.clientStateCode && ctx.clientStateCode === ctx.companyStateCode ? 'intra' : 'inter';
}

/** Place of supply: the client's state code, or 96 (outside India) for foreign clients. */
export function placeOfSupplyFor(
  clientKind: 'domestic' | 'foreign',
  clientStateCode?: string | null,
): string | null {
  if (clientKind === 'foreign') return OUTSIDE_INDIA_CODE;
  return clientStateCode ?? null;
}

export type LineTax = { cgst: number; sgst: number; igst: number };

/** GST on one line's taxable value, rounded half-up to the minor unit. */
export function lineTax(
  taxableMinor: number,
  gstRate: string | number,
  mode: TaxMode,
  isTaxable = true,
): LineTax {
  if (!isTaxable || mode === 'export_none' || taxableMinor === 0) return { cgst: 0, sgst: 0, igst: 0 };
  const rate = new Decimal(gstRate || 0);
  if (mode === 'intra') {
    const half = roundMinor(new Decimal(taxableMinor).mul(rate.div(2)).div(100));
    return { cgst: half, sgst: half, igst: 0 };
  }
  return { cgst: 0, sgst: 0, igst: roundMinor(new Decimal(taxableMinor).mul(rate).div(100)) };
}

export const TAX_MODE_LABELS: Record<TaxMode, string> = {
  intra: 'CGST + SGST (same state)',
  inter: 'IGST (other state)',
  export_igst: 'Export — IGST charged',
  export_none: 'Export of services — no GST',
};

export function isExport(mode: TaxMode): boolean {
  return mode === 'export_igst' || mode === 'export_none';
}
