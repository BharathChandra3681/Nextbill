/** Line amounts → document totals (docs/SPEC.md → Business rules → Amounts and rounding). */
import { Decimal, mulQty, roundMinor, toInrMinor, assertMinor } from './money';
import { lineTax } from './tax';
import type { LineKind, TaxMode } from './constants';

export type LineInput = {
  lineKind?: LineKind;
  quantity: string | null | undefined;
  rateMinor: number | null | undefined;
  otQuantity?: string | null;
  otRateMinor?: number | null;
  deductionQuantity?: string | null;
  discountMinor?: number | null;
  isTaxable?: boolean;
  gstRate?: string | null;
  sacCode?: string | null;
};

/**
 * line amount = quantity × rate + overtime quantity × overtime rate − deduction quantity × rate − line discount,
 * computed exactly with decimal.js and rounded half-up to the minor unit.
 */
export function computeLineAmount(line: LineInput): number {
  const amount = mulQty(line.quantity, line.rateMinor)
    .plus(mulQty(line.otQuantity, line.otRateMinor))
    .minus(mulQty(line.deductionQuantity, line.rateMinor))
    .minus(line.discountMinor ?? 0);
  return roundMinor(amount);
}

/**
 * Splits `total` across `weights` in proportion, exactly (largest-remainder method),
 * so the parts always add up to `total`.
 */
export function allocateProportionally(total: number, weights: number[]): number[] {
  assertMinor(total);
  const positive = weights.map((w) => (w > 0 ? w : 0));
  const sum = positive.reduce((a, b) => a + b, 0);
  if (total === 0 || sum === 0) return weights.map(() => 0);
  const exact = positive.map((w) => new Decimal(total).mul(w).div(sum));
  const floors = exact.map((d) => d.floor().toNumber());
  let remainder = total - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((d, i) => ({ i, frac: d.minus(d.floor()).toNumber() }))
    .sort((a, b) => b.frac - a.frac || positive[b.i]! - positive[a.i]!);
  const out = [...floors];
  for (let k = 0; remainder > 0 && k < order.length; k++, remainder--) out[order[k]!.i]! += 1;
  return out;
}

export type LineResult = {
  amount: number;
  discountShare: number;
  taxable: number;
  nonTaxable: number;
  cgst: number;
  sgst: number;
  igst: number;
};

export type TaxSummaryRow = {
  sacCode: string;
  gstRate: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
};

export type DocumentTotalsInput = {
  lines: LineInput[];
  docDiscountMinor?: number | null;
  taxMode: TaxMode;
  currency: string;
  minorDigits?: number;
  /** Round the grand total to the nearest whole unit (INR documents only; foreign keep cents). */
  roundOffEnabled: boolean;
  exchangeRate?: string | null;
};

export type DocumentTotals = {
  lines: LineResult[];
  subtotal: number;
  discount: number;
  taxable: number;
  nonTaxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  totalInr: number;
  /** Taxable value and IGST converted to INR (shown for export_igst documents). */
  taxableInr: number;
  igstInr: number;
  taxSummary: TaxSummaryRow[];
};

export function computeTotals(input: DocumentTotalsInput): DocumentTotals {
  const digits = input.minorDigits ?? 2;
  const amounts = input.lines.map(computeLineAmount);
  const subtotal = amounts.reduce((a, b) => a + b, 0);
  const discount = Math.max(0, input.docDiscountMinor ?? 0);
  // The document-level discount is spread across lines in proportion to their amounts, before tax.
  const shares = allocateProportionally(Math.min(discount, Math.max(subtotal, 0)), amounts);

  const lines: LineResult[] = input.lines.map((line, i) => {
    const net = amounts[i]! - shares[i]!;
    const taxableLine = line.isTaxable !== false;
    const tax = lineTax(taxableLine ? net : 0, line.gstRate ?? '0', input.taxMode, taxableLine);
    return {
      amount: amounts[i]!,
      discountShare: shares[i]!,
      taxable: taxableLine ? net : 0,
      nonTaxable: taxableLine ? 0 : net,
      ...tax,
    };
  });

  const sum = (k: keyof LineResult) => lines.reduce((a, l) => a + l[k], 0);
  const taxable = sum('taxable');
  const nonTaxable = sum('nonTaxable');
  const cgst = sum('cgst');
  const sgst = sum('sgst');
  const igst = sum('igst');
  const preRound = taxable + nonTaxable + cgst + sgst + igst;

  let roundOff = 0;
  if (input.roundOffEnabled && input.currency === 'INR') {
    const unit = 10 ** digits;
    const rounded = new Decimal(preRound)
      .div(unit)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .mul(unit)
      .toNumber();
    roundOff = rounded - preRound;
  }
  const total = preRound + roundOff;

  const isInr = input.currency === 'INR';
  const totalInr = isInr ? total : toInrMinor(total, input.exchangeRate, digits);
  const taxableInr = isInr ? taxable : toInrMinor(taxable, input.exchangeRate, digits);
  const igstInr = isInr ? igst : toInrMinor(igst, input.exchangeRate, digits);

  const summary = new Map<string, TaxSummaryRow>();
  input.lines.forEach((line, i) => {
    const r = lines[i]!;
    if (line.isTaxable === false) return;
    const rate = new Decimal(line.gstRate || 0).toFixed(2);
    const sac = line.sacCode ?? '';
    const key = `${sac}|${rate}`;
    const row = summary.get(key) ?? { sacCode: sac, gstRate: rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    row.taxable += r.taxable;
    row.cgst += r.cgst;
    row.sgst += r.sgst;
    row.igst += r.igst;
    summary.set(key, row);
  });

  return {
    lines,
    subtotal,
    discount,
    taxable,
    nonTaxable,
    cgst,
    sgst,
    igst,
    roundOff,
    total,
    totalInr,
    taxableInr,
    igstInr,
    taxSummary: [...summary.values()],
  };
}
