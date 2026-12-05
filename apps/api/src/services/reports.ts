/**
 * Reports (docs/SPEC.md → Reports and exports).
 * Every INR figure comes from the stored total_inr_minor of each document (scaled proportionally for
 * parts of a document) — never from today's exchange rate.
 */
import { sql } from 'drizzle-orm';
import {
  Decimal,
  DOC_LABELS,
  OUTSIDE_INDIA_CODE,
  PAYMENT_MODE_LABELS,
  roundMinor,
  stateName,
  type PaymentMode,
} from '@billing/shared';
import { db } from '../db/client';

export type ColType = 'text' | 'date' | 'money' | 'inr' | 'number';
export type Column = { key: string; label: string; type?: ColType };
export type Row = Record<string, string | number | null | boolean>;
export type Report = {
  key: string;
  title: string;
  columns: Column[];
  rows: Row[];
  totals?: Row | null;
  note?: string;
  chart?: { label: string; valueKey: string; data: Array<{ label: string; value: number }> } | null;
};
export type Range = { from: string; to: string };

/** Part of a document converted with the document's own stored INR total. */
export function inrShare(minor: number, totalMinor: number, totalInrMinor: number, currency: string): number {
  if (currency === 'INR') return minor;
  if (!totalMinor) return 0;
  return roundMinor(new Decimal(minor).mul(totalInrMinor).div(totalMinor));
}

export function fyQuarter(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const q = m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 ? 3 : 4;
  const fyStart = m >= 4 ? y : y - 1;
  return `Q${q} FY${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`;
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const sumRows = (rows: Row[], keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + n(r[k]), 0)]));

type DocRow = {
  id: string;
  doc_type: 'invoice' | 'credit_note';
  number: string;
  issue_date: string;
  status: string;
  currency: string;
  exchange_rate: string | null;
  tax_mode: string;
  place_of_supply: string | null;
  taxable_minor: number;
  cgst_minor: number;
  sgst_minor: number;
  igst_minor: number;
  non_taxable_minor: number;
  total_minor: number;
  total_inr_minor: number;
  client_id: string;
  client_snapshot: {
    displayName?: string;
    legalName?: string | null;
    gstin?: string | null;
    kind?: string;
  } | null;
  related_document_id: string | null;
  project_id: string | null;
};

async function issuedDocs(
  r: Range,
  types: Array<'invoice' | 'credit_note'> = ['invoice', 'credit_note'],
  includeCancelled = false,
): Promise<DocRow[]> {
  const res = await db.execute<DocRow>(sql`
    select id, doc_type, number, issue_date, status, currency, exchange_rate, tax_mode, place_of_supply,
      taxable_minor, cgst_minor, sgst_minor, igst_minor, non_taxable_minor, total_minor, total_inr_minor,
      client_id, client_snapshot, related_document_id, project_id
    from documents
    where doc_type in (${sql.join(
      types.map((t) => sql`${t}`),
      sql`, `,
    )})
      and status ${includeCancelled ? sql`in ('issued','cancelled')` : sql`= 'issued'`}
      and issue_date between ${r.from} and ${r.to}
    order by issue_date, number`);
  return res.rows;
}

const posLabel = (code: string | null) =>
  code === OUTSIDE_INDIA_CODE ? 'Outside India (96)' : code ? `${stateName(code)} (${code})` : '';

// ───────────────────────────── 1. Sales register ─────────────────────────────
export async function salesRegister(r: Range): Promise<Report> {
  const docs = await issuedDocs(r, ['invoice', 'credit_note'], true);
  const rows: Row[] = docs.map((d) => {
    const sign = d.doc_type === 'credit_note' ? -1 : 1;
    const live = d.status === 'issued';
    const k = (v: number) => (live ? sign * v : 0);
    return {
      type: DOC_LABELS[d.doc_type],
      number: d.number,
      date: d.issue_date,
      client: d.client_snapshot?.legalName || d.client_snapshot?.displayName || '',
      gstin: d.client_snapshot?.gstin ?? '',
      placeOfSupply: posLabel(d.place_of_supply),
      currency: d.currency,
      taxable: k(d.taxable_minor),
      cgst: k(d.cgst_minor),
      sgst: k(d.sgst_minor),
      igst: k(d.igst_minor),
      total: k(d.total_minor),
      totalInr: k(d.total_inr_minor),
      taxableInr: k(inrShare(d.taxable_minor, d.total_minor, d.total_inr_minor, d.currency)),
      status: d.status,
    };
  });
  return {
    key: 'sales-register',
    title: 'Sales register',
    columns: [
      { key: 'type', label: 'Type' },
      { key: 'number', label: 'Number' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'client', label: 'Client' },
      { key: 'gstin', label: 'GSTIN' },
      { key: 'placeOfSupply', label: 'Place of supply' },
      { key: 'currency', label: 'Currency' },
      { key: 'taxable', label: 'Taxable', type: 'money' },
      { key: 'cgst', label: 'CGST', type: 'money' },
      { key: 'sgst', label: 'SGST', type: 'money' },
      { key: 'igst', label: 'IGST', type: 'money' },
      { key: 'total', label: 'Total', type: 'money' },
      { key: 'taxableInr', label: 'Taxable (INR)', type: 'inr' },
      { key: 'totalInr', label: 'Total (INR)', type: 'inr' },
      { key: 'status', label: 'Status' },
    ],
    rows,
    totals: { number: 'Total (INR)', ...sumRows(rows, ['taxableInr', 'totalInr']) },
    note: 'Credit notes are negative; cancelled documents are listed with zero values. INR figures use each document’s own exchange rate.',
  };
}

// ───────────────────────────── 2. GST summary ─────────────────────────────
type TaxLine = {
  doc_type: string;
  tax_mode: string;
  gstin: string | null;
  kind: string | null;
  gst_rate: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total_minor: number;
  total_inr_minor: number;
  currency: string;
};

async function taxLines(r: Range): Promise<TaxLine[]> {
  const res = await db.execute<TaxLine>(sql`
    select d.doc_type, d.tax_mode, d.client_snapshot->>'gstin' as gstin, d.client_snapshot->>'kind' as kind,
      l.gst_rate, l.taxable_minor as taxable, l.cgst_minor as cgst, l.sgst_minor as sgst, l.igst_minor as igst,
      d.total_minor, d.total_inr_minor, d.currency
    from document_lines l join documents d on d.id = l.document_id
    where d.status = 'issued' and d.doc_type in ('invoice','credit_note') and l.is_taxable
      and d.issue_date between ${r.from} and ${r.to}`);
  return res.rows;
}

export function supplyCategory(kind: string | null, gstin: string | null): 'B2B' | 'B2C' | 'Export' {
  if (kind === 'foreign') return 'Export';
  return gstin ? 'B2B' : 'B2C';
}

export async function gstSummary(r: Range): Promise<Report> {
  const lines = await taxLines(r);
  const groups = new Map<string, Row>();
  for (const l of lines) {
    const sign = l.doc_type === 'credit_note' ? -1 : 1;
    const cat = supplyCategory(l.kind, l.gstin);
    const rate = Number(l.gst_rate).toFixed(2);
    const key = `${cat}|${l.tax_mode}|${rate}`;
    const g = groups.get(key) ?? {
      category: cat,
      taxMode: l.tax_mode,
      rate: `${Number(rate)}%`,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
    };
    const inr = (v: number) => inrShare(v, n(l.total_minor), n(l.total_inr_minor), l.currency);
    g.taxable = n(g.taxable) + sign * inr(n(l.taxable));
    g.cgst = n(g.cgst) + sign * inr(n(l.cgst));
    g.sgst = n(g.sgst) + sign * inr(n(l.sgst));
    g.igst = n(g.igst) + sign * inr(n(l.igst));
    groups.set(key, g);
  }
  const rows = [...groups.values()].sort(
    (a, b) =>
      String(a.category).localeCompare(String(b.category)) ||
      String(a.taxMode).localeCompare(String(b.taxMode)),
  );
  for (const row of rows) row.totalTax = n(row.cgst) + n(row.sgst) + n(row.igst);
  return {
    key: 'gst-summary',
    title: 'GST summary',
    columns: [
      { key: 'category', label: 'Supply' },
      { key: 'taxMode', label: 'Tax mode' },
      { key: 'rate', label: 'Rate' },
      { key: 'taxable', label: 'Taxable value', type: 'inr' },
      { key: 'cgst', label: 'CGST', type: 'inr' },
      { key: 'sgst', label: 'SGST', type: 'inr' },
      { key: 'igst', label: 'IGST', type: 'inr' },
      { key: 'totalTax', label: 'Total tax', type: 'inr' },
    ],
    rows,
    totals: { category: 'Total', ...sumRows(rows, ['taxable', 'cgst', 'sgst', 'igst', 'totalTax']) },
    note: 'In INR. Credit notes are netted off. B2B = registered (GSTIN), B2C = unregistered, Export = foreign clients.',
  };
}

// ───────────────────────────── 3. GSTR-1 data ─────────────────────────────
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const gstDate = (iso: string) =>
  `${iso.slice(8, 10)}-${MON[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}`;
const posGst = (code: string | null) =>
  code ? `${code}-${code === OUTSIDE_INDIA_CODE ? 'Other Countries' : stateName(code)}` : '';
const rupees = (minor: number) => Number(new Decimal(minor).div(100).toFixed(2));
export const B2CL_LIMIT_MINOR = 100_000_00; // inter-state B2C invoices above ₹1,00,000 are reported invoice-wise

export type Gstr1 = {
  sheets: Array<{ name: string; columns: string[]; rows: Array<Array<string | number>> }>;
};

export async function gstr1(r: Range): Promise<Gstr1> {
  const docs = await issuedDocs(r, ['invoice', 'credit_note'], true);
  const company = (
    await db.execute<{ state_code: string }>(sql`select state_code from company_settings limit 1`)
  ).rows[0];
  const lineRes = await db.execute<{
    document_id: string;
    gst_rate: string;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    sac_code: string | null;
    quantity: string;
    unit: string;
    is_taxable: boolean;
  }>(sql`
    select l.document_id, l.gst_rate, l.taxable_minor as taxable, l.cgst_minor as cgst, l.sgst_minor as sgst, l.igst_minor as igst,
      l.sac_code, l.quantity, l.unit, l.is_taxable
    from document_lines l join documents d on d.id = l.document_id
    where d.status = 'issued' and d.doc_type in ('invoice','credit_note') and d.issue_date between ${r.from} and ${r.to}`);
  const linesOf = (id: string) => lineRes.rows.filter((l) => l.document_id === id && l.is_taxable);
  const byRate = (d: DocRow) => {
    const m = new Map<string, { taxable: number; tax: number }>();
    for (const l of linesOf(d.id)) {
      const rate = String(Number(l.gst_rate));
      const g = m.get(rate) ?? { taxable: 0, tax: 0 };
      g.taxable += inrShare(n(l.taxable), d.total_minor, d.total_inr_minor, d.currency);
      g.tax += inrShare(n(l.cgst) + n(l.sgst) + n(l.igst), d.total_minor, d.total_inr_minor, d.currency);
      m.set(rate, g);
    }
    return m;
  };
  const live = docs.filter((d) => d.status === 'issued');
  const invoices = live.filter((d) => d.doc_type === 'invoice');
  const notes = live.filter((d) => d.doc_type === 'credit_note');
  const name = (d: DocRow) => d.client_snapshot?.legalName || d.client_snapshot?.displayName || '';

  const b2b: Array<Array<string | number>> = [];
  const b2cl: Array<Array<string | number>> = [];
  const b2csMap = new Map<string, { type: string; pos: string; rate: string; taxable: number }>();
  const exp: Array<Array<string | number>> = [];
  for (const d of invoices) {
    const kind = supplyCategory(d.client_snapshot?.kind ?? null, d.client_snapshot?.gstin ?? null);
    for (const [rate, v] of byRate(d)) {
      if (kind === 'B2B')
        b2b.push([
          d.client_snapshot!.gstin!,
          name(d),
          d.number,
          gstDate(d.issue_date),
          rupees(d.total_inr_minor),
          posGst(d.place_of_supply),
          'N',
          '',
          'Regular B2B',
          '',
          Number(rate),
          rupees(v.taxable),
          0,
        ]);
      else if (kind === 'Export')
        exp.push([
          d.tax_mode === 'export_igst' ? 'WPAY' : 'WOPAY',
          d.number,
          gstDate(d.issue_date),
          rupees(d.total_inr_minor),
          '',
          '',
          '',
          Number(rate),
          rupees(v.taxable),
          0,
        ]);
      else if (d.place_of_supply !== company?.state_code && d.total_inr_minor > B2CL_LIMIT_MINOR)
        b2cl.push([
          d.number,
          gstDate(d.issue_date),
          rupees(d.total_inr_minor),
          posGst(d.place_of_supply),
          '',
          Number(rate),
          rupees(v.taxable),
          0,
          '',
        ]);
      else {
        const key = `${d.place_of_supply}|${rate}`;
        const g = b2csMap.get(key) ?? { type: 'OE', pos: posGst(d.place_of_supply), rate, taxable: 0 };
        g.taxable += v.taxable;
        b2csMap.set(key, g);
      }
    }
  }
  const cdnr: Array<Array<string | number>> = [];
  const cdnur: Array<Array<string | number>> = [];
  for (const d of notes) {
    const kind = supplyCategory(d.client_snapshot?.kind ?? null, d.client_snapshot?.gstin ?? null);
    for (const [rate, v] of byRate(d)) {
      if (kind === 'B2B')
        cdnr.push([
          d.client_snapshot!.gstin!,
          name(d),
          d.number,
          gstDate(d.issue_date),
          'C',
          posGst(d.place_of_supply),
          'N',
          'Regular B2B',
          rupees(d.total_inr_minor),
          '',
          Number(rate),
          rupees(v.taxable),
          0,
        ]);
      else
        cdnur.push([
          kind === 'Export' ? (d.tax_mode === 'export_igst' ? 'EXPWP' : 'EXPWOP') : 'B2CL',
          d.number,
          gstDate(d.issue_date),
          'C',
          posGst(d.place_of_supply),
          rupees(d.total_inr_minor),
          '',
          Number(rate),
          rupees(v.taxable),
          0,
        ]);
    }
  }
  // SAC (HSN) summary, credit notes netted
  const sac = new Map<
    string,
    { qty: number; value: number; taxable: number; igst: number; cgst: number; sgst: number; rate: string }
  >();
  for (const d of live) {
    const sign = d.doc_type === 'credit_note' ? -1 : 1;
    for (const l of linesOf(d.id)) {
      const rate = String(Number(l.gst_rate));
      const key = `${l.sac_code ?? ''}|${rate}`;
      const g = sac.get(key) ?? { qty: 0, value: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0, rate };
      const inr = (v: number) => sign * inrShare(v, d.total_minor, d.total_inr_minor, d.currency);
      g.qty += sign * Number(l.quantity);
      g.taxable += inr(n(l.taxable));
      g.igst += inr(n(l.igst));
      g.cgst += inr(n(l.cgst));
      g.sgst += inr(n(l.sgst));
      g.value += inr(n(l.taxable) + n(l.igst) + n(l.cgst) + n(l.sgst));
      sac.set(key, g);
    }
  }
  // Documents issued: number ranges per series
  const docsSheet: Array<Array<string | number>> = [];
  for (const [type, label] of [
    ['invoice', 'Invoices for outward supply'],
    ['credit_note', 'Credit Note'],
  ] as const) {
    const all = docs
      .filter((d) => d.doc_type === type)
      .map((d) => d.number)
      .sort();
    if (!all.length) continue;
    const cancelled = docs.filter((d) => d.doc_type === type && d.status === 'cancelled').length;
    docsSheet.push([label, all[0]!, all[all.length - 1]!, all.length, cancelled]);
  }

  return {
    sheets: [
      {
        name: 'b2b',
        columns: [
          'GSTIN/UIN of Recipient',
          'Receiver Name',
          'Invoice Number',
          'Invoice date',
          'Invoice Value',
          'Place Of Supply',
          'Reverse Charge',
          'Applicable % of Tax Rate',
          'Invoice Type',
          'E-Commerce GSTIN',
          'Rate',
          'Taxable Value',
          'Cess Amount',
        ],
        rows: b2b,
      },
      {
        name: 'b2cl',
        columns: [
          'Invoice Number',
          'Invoice date',
          'Invoice Value',
          'Place Of Supply',
          'Applicable % of Tax Rate',
          'Rate',
          'Taxable Value',
          'Cess Amount',
          'E-Commerce GSTIN',
        ],
        rows: b2cl,
      },
      {
        name: 'b2cs',
        columns: [
          'Type',
          'Place Of Supply',
          'Applicable % of Tax Rate',
          'Rate',
          'Taxable Value',
          'Cess Amount',
          'E-Commerce GSTIN',
        ],
        rows: [...b2csMap.values()].map((g) => [g.type, g.pos, '', Number(g.rate), rupees(g.taxable), 0, '']),
      },
      {
        name: 'cdnr',
        columns: [
          'GSTIN/UIN of Recipient',
          'Receiver Name',
          'Note Number',
          'Note Date',
          'Note Type',
          'Place Of Supply',
          'Reverse Charge',
          'Note Supply Type',
          'Note Value',
          'Applicable % of Tax Rate',
          'Rate',
          'Taxable Value',
          'Cess Amount',
        ],
        rows: cdnr,
      },
      {
        name: 'cdnur',
        columns: [
          'UR Type',
          'Note Number',
          'Note Date',
          'Note Type',
          'Place Of Supply',
          'Note Value',
          'Applicable % of Tax Rate',
          'Rate',
          'Taxable Value',
          'Cess Amount',
        ],
        rows: cdnur,
      },
      {
        name: 'exp',
        columns: [
          'Export Type',
          'Invoice Number',
          'Invoice date',
          'Invoice Value',
          'Port Code',
          'Shipping Bill Number',
          'Shipping Bill Date',
          'Rate',
          'Taxable Value',
          'Cess Amount',
        ],
        rows: exp,
      },
      {
        name: 'hsn',
        columns: [
          'HSN',
          'Description',
          'UQC',
          'Total Quantity',
          'Total Value',
          'Taxable Value',
          'Integrated Tax Amount',
          'Central Tax Amount',
          'State/UT Tax Amount',
          'Cess Amount',
          'Rate',
        ],
        rows: [...sac.entries()].map(([k, g]) => [
          k.split('|')[0]!,
          '',
          'OTH-OTHERS',
          Number(g.qty.toFixed(2)),
          rupees(g.value),
          rupees(g.taxable),
          rupees(g.igst),
          rupees(g.cgst),
          rupees(g.sgst),
          0,
          Number(g.rate),
        ]),
      },
      {
        name: 'docs',
        columns: ['Nature of Document', 'Sr. No. From', 'Sr. No. To', 'Total Number', 'Cancelled'],
        rows: docsSheet,
      },
    ],
  };
}

// ───────────────────────────── 4. Outstanding & ageing ─────────────────────────────
export async function ageing(r: Range): Promise<Report> {
  const asOf = r.to;
  const res = await db.execute<{
    id: string;
    client: string;
    currency: string;
    due_date: string | null;
    issue_date: string;
    total_minor: number;
    total_inr_minor: number;
    outstanding: number;
  }>(sql`
    select d.id, coalesce(d.client_snapshot->>'displayName','') as client, d.currency, d.due_date, d.issue_date, d.total_minor, d.total_inr_minor,
      (d.total_minor
        - coalesce((select sum(a.amount_minor + a.tds_minor) from payment_allocations a join payments p on p.id = a.payment_id where a.document_id = d.id and p.received_date <= ${asOf}), 0)
        - coalesce((select sum(cn.total_minor) from documents cn where cn.related_document_id = d.id and cn.doc_type = 'credit_note' and cn.status = 'issued' and cn.issue_date <= ${asOf}), 0)
        - d.written_off_minor)::bigint as outstanding
    from documents d
    where d.doc_type = 'invoice' and d.status = 'issued' and d.issue_date <= ${asOf}`);
  const groups = new Map<string, Row>();
  for (const d of res.rows) {
    const out = n(d.outstanding);
    if (out <= 0) continue;
    const key = `${d.client}|${d.currency}`;
    const g = groups.get(key) ?? {
      client: d.client,
      currency: d.currency,
      notDue: 0,
      d0_30: 0,
      d31_60: 0,
      d61_90: 0,
      d90: 0,
      total: 0,
      totalInr: 0,
    };
    const late = d.due_date ? daysBetween(d.due_date, asOf) : 0;
    const bucket =
      late <= 0 ? 'notDue' : late <= 30 ? 'd0_30' : late <= 60 ? 'd31_60' : late <= 90 ? 'd61_90' : 'd90';
    g[bucket] = n(g[bucket]) + out;
    g.total = n(g.total) + out;
    g.totalInr = n(g.totalInr) + inrShare(out, n(d.total_minor), n(d.total_inr_minor), d.currency);
    groups.set(key, g);
  }
  const rows = [...groups.values()].sort((a, b) => n(b.totalInr) - n(a.totalInr));
  return {
    key: 'ageing',
    title: 'Outstanding & ageing',
    columns: [
      { key: 'client', label: 'Client' },
      { key: 'currency', label: 'Currency' },
      { key: 'notDue', label: 'Not yet due', type: 'money' },
      { key: 'd0_30', label: '0–30 days', type: 'money' },
      { key: 'd31_60', label: '31–60 days', type: 'money' },
      { key: 'd61_90', label: '61–90 days', type: 'money' },
      { key: 'd90', label: '90+ days', type: 'money' },
      { key: 'total', label: 'Outstanding', type: 'money' },
      { key: 'totalInr', label: 'Outstanding (INR)', type: 'inr' },
    ],
    rows,
    totals: { client: 'Total (INR)', ...sumRows(rows, ['totalInr']) },
    note: `As of ${asOf}, by days past the due date.`,
  };
}

// ───────────────────────────── 5. Client statement ─────────────────────────────
export type StatementEntry = {
  date: string;
  kind: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number;
};
export type Statement = {
  client: { id: string; displayName: string };
  currencies: Array<{
    currency: string;
    opening: number;
    billed: number;
    received: number;
    closing: number;
    entries: StatementEntry[];
  }>;
  from: string;
  to: string;
};

export async function clientStatement(clientId: string, r: Range): Promise<Statement> {
  const [client] = (
    await db.execute<{ id: string; display_name: string }>(
      sql`select id, display_name from clients where id = ${clientId}`,
    )
  ).rows;
  const ev = await db.execute<{
    date: string;
    kind: string;
    reference: string;
    currency: string;
    debit: number;
    credit: number;
    ord: number;
  }>(sql`
    select issue_date as date, 'Invoice' as kind, number as reference, currency, total_minor::bigint as debit, 0::bigint as credit, 1 as ord
      from documents where client_id = ${clientId} and doc_type = 'invoice' and status = 'issued'
    union all
    select issue_date, 'Credit note', number, currency, 0, total_minor, 2
      from documents where client_id = ${clientId} and doc_type = 'credit_note' and status = 'issued'
    union all
    select received_date, 'Payment', coalesce(receipt_number, ''), currency, 0, amount_minor, 3
      from payments where client_id = ${clientId}
    union all
    select p.received_date, 'TDS', coalesce(d.number, ''), d.currency, 0, a.tds_minor, 4
      from payment_allocations a join payments p on p.id = a.payment_id join documents d on d.id = a.document_id
      where p.client_id = ${clientId} and a.tds_minor > 0
    union all
    select (al.at at time zone 'Asia/Kolkata')::date, 'Write-off', coalesce(d.number, ''), d.currency, 0, (al.diff->>'amountMinor')::bigint, 5
      from activity_log al join documents d on d.id::text = al.entity_id
      where al.action = 'write_off' and d.client_id = ${clientId}
    order by 1, 7, 3`);
  const byCur = new Map<string, Statement['currencies'][number]>();
  for (const e of ev.rows) {
    const c = byCur.get(e.currency) ?? {
      currency: e.currency,
      opening: 0,
      billed: 0,
      received: 0,
      closing: 0,
      entries: [],
    };
    const debit = n(e.debit);
    const credit = n(e.credit);
    if (e.date < r.from) c.opening += debit - credit;
    else if (e.date <= r.to) {
      c.billed += debit;
      c.received += credit;
      c.entries.push({ date: e.date, kind: e.kind, reference: e.reference, debit, credit, balance: 0 });
    }
    byCur.set(e.currency, c);
  }
  for (const c of byCur.values()) {
    let bal = c.opening;
    for (const e of c.entries) {
      bal += e.debit - e.credit;
      e.balance = bal;
    }
    c.closing = bal;
  }
  return {
    client: { id: client?.id ?? clientId, displayName: client?.display_name ?? '' },
    currencies: [...byCur.values()],
    from: r.from,
    to: r.to,
  };
}

export function statementReport(s: Statement): Report {
  const rows: Row[] = [];
  for (const c of s.currencies) {
    rows.push({
      date: s.from,
      kind: 'Opening balance',
      reference: '',
      currency: c.currency,
      debit: null,
      credit: null,
      balance: c.opening,
    });
    for (const e of c.entries) rows.push({ ...e, currency: c.currency });
    rows.push({
      date: s.to,
      kind: 'Closing balance',
      reference: '',
      currency: c.currency,
      debit: c.billed,
      credit: c.received,
      balance: c.closing,
    });
  }
  return {
    key: 'statement',
    title: `Statement of account — ${s.client.displayName}`,
    columns: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'kind', label: 'Entry' },
      { key: 'reference', label: 'Reference' },
      { key: 'currency', label: 'Currency' },
      { key: 'debit', label: 'Billed', type: 'money' },
      { key: 'credit', label: 'Received', type: 'money' },
      { key: 'balance', label: 'Balance', type: 'money' },
    ],
    rows,
    note: 'Per currency. Received includes payments, TDS deducted by the client, credit notes and write-offs.',
  };
}

// ───────────────────────────── 6. Payments received ─────────────────────────────
export async function paymentsReceived(r: Range): Promise<Report> {
  const res = await db.execute<{
    received_date: string;
    receipt_number: string;
    client: string;
    mode: PaymentMode;
    currency: string;
    amount_minor: number;
    inr_credited_minor: number | null;
    bank_charges_minor: number;
    fx: number;
    tds: number;
    reference: string | null;
    firc_ref: string | null;
  }>(sql`
    select p.received_date, p.receipt_number, c.display_name as client, p.mode, p.currency, p.amount_minor, p.inr_credited_minor, p.bank_charges_minor,
      coalesce((select sum(a.fx_gain_loss_inr_minor) from payment_allocations a where a.payment_id = p.id), 0)::bigint as fx,
      coalesce((select sum(a.tds_minor) from payment_allocations a where a.payment_id = p.id), 0)::bigint as tds,
      p.reference, p.firc_ref
    from payments p join clients c on c.id = p.client_id
    where p.received_date between ${r.from} and ${r.to}
    order by p.received_date, p.receipt_number`);
  const rows: Row[] = res.rows.map((p) => ({
    date: p.received_date,
    receipt: p.receipt_number,
    client: p.client,
    mode: PAYMENT_MODE_LABELS[p.mode],
    currency: p.currency,
    amount: n(p.amount_minor),
    inrCredited: p.currency === 'INR' ? n(p.amount_minor) : n(p.inr_credited_minor),
    bankCharges: n(p.bank_charges_minor),
    fx: n(p.fx),
    tds: n(p.tds),
    reference: p.firc_ref ? `${p.reference ?? ''} FIRC ${p.firc_ref}`.trim() : (p.reference ?? ''),
  }));
  return {
    key: 'payments',
    title: 'Payments received',
    columns: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'receipt', label: 'Receipt' },
      { key: 'client', label: 'Client' },
      { key: 'mode', label: 'Mode' },
      { key: 'currency', label: 'Currency' },
      { key: 'amount', label: 'Amount', type: 'money' },
      { key: 'inrCredited', label: 'INR credited', type: 'inr' },
      { key: 'bankCharges', label: 'Bank charges', type: 'money' },
      { key: 'fx', label: 'FX gain/loss (INR)', type: 'inr' },
      { key: 'tds', label: 'TDS', type: 'money' },
      { key: 'reference', label: 'Reference' },
    ],
    rows,
    totals: { date: 'Total (INR)', ...sumRows(rows, ['inrCredited', 'fx']) },
  };
}

// ───────────────────────────── 7. TDS receivable ─────────────────────────────
export async function tdsReceivable(r: Range): Promise<Report> {
  const res = await db.execute<{
    client: string;
    number: string;
    tds: number;
    date: string;
    pan: string | null;
  }>(sql`
    select c.display_name as client, d.number, a.tds_minor as tds, p.received_date as date, c.pan
    from payment_allocations a join payments p on p.id = a.payment_id join documents d on d.id = a.document_id join clients c on c.id = p.client_id
    where a.tds_minor > 0 and p.received_date between ${r.from} and ${r.to}
    order by p.received_date`);
  const rows: Row[] = res.rows.map((t) => ({
    client: t.client,
    pan: t.pan ?? '',
    invoice: t.number,
    tds: n(t.tds),
    date: t.date,
    quarter: fyQuarter(t.date),
  }));
  return {
    key: 'tds',
    title: 'TDS receivable',
    columns: [
      { key: 'client', label: 'Client' },
      { key: 'pan', label: 'Client PAN' },
      { key: 'invoice', label: 'Invoice' },
      { key: 'tds', label: 'TDS', type: 'inr' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'quarter', label: 'Quarter' },
    ],
    rows,
    totals: { client: 'Total', ...sumRows(rows, ['tds']) },
    note: 'Match against Form 26AS / AIS for each quarter.',
  };
}

// ───────────────────────────── 8. Foreign receivables ─────────────────────────────
export async function foreignReceivables(r: Range): Promise<Report> {
  const res = await db.execute<{
    id: string;
    number: string;
    issue_date: string;
    due_date: string | null;
    client: string;
    currency: string;
    total_minor: number;
    total_inr_minor: number;
    received: number;
    credited: number;
    firc: string | null;
    last_payment: string | null;
  }>(sql`
    select d.id, d.number, d.issue_date, d.due_date, coalesce(d.client_snapshot->>'displayName','') as client, d.currency, d.total_minor, d.total_inr_minor,
      coalesce((select sum(a.amount_minor) from payment_allocations a where a.document_id = d.id), 0)::bigint as received,
      coalesce((select sum(cn.total_minor) from documents cn where cn.related_document_id = d.id and cn.doc_type = 'credit_note' and cn.status = 'issued'), 0)::bigint + d.written_off_minor as credited,
      (select string_agg(distinct p.firc_ref, ', ') from payment_allocations a join payments p on p.id = a.payment_id where a.document_id = d.id and p.firc_ref is not null) as firc,
      (select max(p.received_date) from payment_allocations a join payments p on p.id = a.payment_id where a.document_id = d.id) as last_payment
    from documents d
    where d.doc_type = 'invoice' and d.status = 'issued' and d.currency <> 'INR' and d.issue_date between ${r.from} and ${r.to}
    order by d.issue_date`);
  const today = new Date().toISOString().slice(0, 10);
  const rows: Row[] = res.rows.map((d) => {
    const pending = n(d.total_minor) - n(d.received) - n(d.credited);
    return {
      number: d.number,
      date: d.issue_date,
      client: d.client,
      currency: d.currency,
      total: n(d.total_minor),
      received: n(d.received),
      pending,
      pendingInr: inrShare(pending, n(d.total_minor), n(d.total_inr_minor), d.currency),
      firc: d.firc ?? '',
      daysOutstanding:
        pending > 0
          ? daysBetween(d.issue_date, today)
          : daysBetween(d.issue_date, d.last_payment ?? d.issue_date),
    };
  });
  return {
    key: 'foreign',
    title: 'Foreign receivables',
    columns: [
      { key: 'number', label: 'Invoice' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'client', label: 'Client' },
      { key: 'currency', label: 'Currency' },
      { key: 'total', label: 'Total', type: 'money' },
      { key: 'received', label: 'Received', type: 'money' },
      { key: 'pending', label: 'Pending', type: 'money' },
      { key: 'pendingInr', label: 'Pending (INR)', type: 'inr' },
      { key: 'firc', label: 'FIRC / e-BRC' },
      { key: 'daysOutstanding', label: 'Days outstanding', type: 'number' },
    ],
    rows,
    totals: { number: 'Total (INR)', ...sumRows(rows, ['pendingInr']) },
    note: 'Days outstanding: until today for open invoices, until the last payment for settled ones.',
  };
}

// ───────────────────────────── 9. Revenue analysis ─────────────────────────────
export async function revenue(
  r: Range,
  by: 'month' | 'client' | 'project' | 'service' = 'month',
): Promise<Report> {
  const res = await db.execute<{
    doc_type: string;
    issue_date: string;
    client: string;
    project: string | null;
    service: string | null;
    net: number;
    total_minor: number;
    total_inr_minor: number;
    currency: string;
  }>(sql`
    select d.doc_type, d.issue_date, coalesce(d.client_snapshot->>'displayName','') as client, pr.name as project,
      coalesce(s.name, case l.line_kind when 'staff_aug' then 'Staff augmentation' when 'reimbursement' then 'Reimbursements' when 'milestone' then 'Milestones' else 'Other' end) as service,
      (l.amount_minor - l.doc_discount_share_minor)::bigint as net, d.total_minor, d.total_inr_minor, d.currency
    from document_lines l join documents d on d.id = l.document_id
    left join projects pr on pr.id = d.project_id
    left join services s on s.id = l.service_id
    where d.status = 'issued' and d.doc_type in ('invoice','credit_note') and d.issue_date between ${r.from} and ${r.to}`);
  const groups = new Map<string, number>();
  for (const x of res.rows) {
    const key =
      by === 'month'
        ? x.issue_date.slice(0, 7)
        : by === 'client'
          ? x.client
          : by === 'project'
            ? (x.project ?? '(no project)')
            : (x.service ?? 'Other');
    const v =
      (x.doc_type === 'credit_note' ? -1 : 1) *
      inrShare(n(x.net), n(x.total_minor), n(x.total_inr_minor), x.currency);
    groups.set(key, (groups.get(key) ?? 0) + v);
  }
  const label = (k: string) => (by === 'month' ? `${MON[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}` : k);
  const entries = [...groups.entries()].sort((a, b) =>
    by === 'month' ? a[0].localeCompare(b[0]) : b[1] - a[1],
  );
  const rows: Row[] = entries.map(([k, v]) => ({ group: label(k), billed: v }));
  return {
    key: 'revenue',
    title: 'Revenue analysis',
    columns: [
      {
        key: 'group',
        label:
          by === 'month' ? 'Month' : by === 'client' ? 'Client' : by === 'project' ? 'Project' : 'Service',
      },
      { key: 'billed', label: 'Billed before GST (INR)', type: 'inr' },
    ],
    rows,
    totals: { group: 'Total', ...sumRows(rows, ['billed']) },
    chart: {
      label: 'Billed (INR)',
      valueKey: 'billed',
      data: entries.map(([k, v]) => ({ label: label(k), value: v })),
    },
    note: 'Net of discounts and credit notes, excluding GST, converted with each document’s stored INR total.',
  };
}

export const REPORTS = {
  'sales-register': { title: 'Sales register', run: salesRegister },
  'gst-summary': { title: 'GST summary', run: gstSummary },
  ageing: { title: 'Outstanding & ageing', run: ageing },
  payments: { title: 'Payments received', run: paymentsReceived },
  tds: { title: 'TDS receivable', run: tdsReceivable },
  foreign: { title: 'Foreign receivables', run: foreignReceivables },
  revenue: { title: 'Revenue analysis', run: revenue },
} as const;
