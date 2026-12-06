/** GST state codes (first two digits of a GSTIN). 96 = outside India (place of supply for exports). */
export const GST_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
  { code: '97', name: 'Other Territory' },
];

export const OUTSIDE_INDIA_CODE = '96';

export function stateName(code: string | null | undefined): string {
  if (!code) return '';
  if (code === OUTSIDE_INDIA_CODE) return 'Outside India';
  return GST_STATES.find((s) => s.code === code)?.name ?? '';
}

/** ISO 3166-1 alpha-2 codes of every country. Names come from Intl.DisplayNames (English). */
const ALL_COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO ' +
  'JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR ' +
  'MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO ' +
  'RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV ' +
  'TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

/** European countries, listed first in client pickers (most clients are in Europe). */
export const EUROPE_CODES: ReadonlyArray<string> =
  'AD AL AT BA BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA'.split(
    ' ',
  );

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

export function countryName(code: string | null | undefined): string {
  if (!code) return '';
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export const COUNTRIES: ReadonlyArray<{ code: string; name: string }> = ALL_COUNTRY_CODES.map((code) => ({
  code,
  name: countryName(code),
})).sort((a, b) => a.name.localeCompare(b.name));

/** Country groups for pickers: Europe first, then every other country (India excluded for foreign clients). */
export function countryGroups(
  excludeIndia = true,
): Array<{ label: string; countries: Array<{ code: string; name: string }> }> {
  const europe = COUNTRIES.filter((c) => EUROPE_CODES.includes(c.code));
  const rest = COUNTRIES.filter((c) => !EUROPE_CODES.includes(c.code) && !(excludeIndia && c.code === 'IN'));
  return [
    { label: 'Europe', countries: europe },
    { label: 'Rest of the world', countries: rest },
  ];
}

const EURO_AREA = 'AD AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA'.split(' ');
const OWN_CURRENCY: Record<string, string> = {
  GB: 'GBP',
  CH: 'CHF',
  LI: 'CHF',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  PL: 'PLN',
  CZ: 'CZK',
  IN: 'INR',
};

/** Sensible billing currency for a client's country: EUR in the euro area, the local currency where seeded, else USD. */
export function currencyForCountry(code: string | null | undefined): string {
  if (!code) return 'USD';
  if (EURO_AREA.includes(code)) return 'EUR';
  return OWN_CURRENCY[code] ?? 'USD';
}

export const DOC_TYPES = ['invoice', 'quotation', 'proforma', 'credit_note'] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_TITLES: Record<DocType, string> = {
  invoice: 'TAX INVOICE',
  quotation: 'QUOTATION',
  proforma: 'PROFORMA INVOICE',
  credit_note: 'CREDIT NOTE',
};

export const DOC_LABELS: Record<DocType | 'receipt', string> = {
  invoice: 'Invoice',
  quotation: 'Quotation',
  proforma: 'Proforma invoice',
  credit_note: 'Credit note',
  receipt: 'Payment receipt',
};

export const NUMBER_FORMAT_DEFAULTS: Record<DocType | 'receipt', string> = {
  invoice: 'INV/{FY}/{SEQ:4}',
  quotation: 'QT/{FY}/{SEQ:4}',
  proforma: 'PF/{FY}/{SEQ:4}',
  credit_note: 'CN/{FY}/{SEQ:4}',
  receipt: 'RC/{FY}/{SEQ:4}',
};

export const LINE_KINDS = ['service', 'staff_aug', 'milestone', 'reimbursement'] as const;
export type LineKind = (typeof LINE_KINDS)[number];

export const UNITS = ['hour', 'day', 'month', 'fixed', 'item'] as const;
export type Unit = (typeof UNITS)[number];

export const UNIT_LABELS: Record<string, string> = {
  hour: 'hrs',
  day: 'days',
  month: 'month',
  fixed: 'fixed',
  item: 'item',
};

export const TAX_MODES = ['intra', 'inter', 'export_igst', 'export_none'] as const;
export type TaxMode = (typeof TAX_MODES)[number];

export const BILLING_TYPES = [
  'fixed',
  'time_material',
  'retainer',
  'staff_aug',
  'reimbursement',
  'mixed',
] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const BILLING_TYPE_LABELS: Record<BillingType, string> = {
  fixed: 'Fixed price / milestone',
  time_material: 'Time & material',
  retainer: 'Monthly retainer / AMC',
  staff_aug: 'Staff augmentation',
  reimbursement: 'Reimbursement',
  mixed: 'Mixed',
};

export const PAYMENT_MODES = ['bank_transfer', 'wire', 'upi', 'cash', 'cheque', 'other'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  bank_transfer: 'Bank transfer',
  wire: 'Wire (SWIFT)',
  upi: 'UPI',
  cash: 'Cash',
  cheque: 'Cheque',
  other: 'Other',
};

export const EMAIL_TEMPLATE_KEYS = [
  'invoice',
  'quotation',
  'proforma',
  'credit_note',
  'receipt',
  'reminder_before',
  'reminder_after',
] as const;
export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number];

export const EMAIL_PLACEHOLDERS = [
  'client_name',
  'contact_name',
  'doc_type',
  'doc_number',
  'issue_date',
  'due_date',
  'due_on',
  'total',
  'outstanding',
  'currency',
  'project_name',
  'period',
  'company_name',
  'bank_details',
] as const;
