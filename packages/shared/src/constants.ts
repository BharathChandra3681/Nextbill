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

export const COUNTRIES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'IN', name: 'India' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'BE', name: 'Belgium' },
  { code: 'IE', name: 'Ireland' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'PT', name: 'Portugal' },
  { code: 'LU', name: 'Luxembourg' },
  { code: 'AT', name: 'Austria' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'SE', name: 'Sweden' },
  { code: 'NO', name: 'Norway' },
  { code: 'DK', name: 'Denmark' },
  { code: 'FI', name: 'Finland' },
  { code: 'PL', name: 'Poland' },
  { code: 'CZ', name: 'Czechia' },
  { code: 'CA', name: 'Canada' },
  { code: 'MX', name: 'Mexico' },
  { code: 'BR', name: 'Brazil' },
  { code: 'AU', name: 'Australia' },
  { code: 'NZ', name: 'New Zealand' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'CN', name: 'China' },
  { code: 'HK', name: 'Hong Kong' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'QA', name: 'Qatar' },
  { code: 'KW', name: 'Kuwait' },
  { code: 'OM', name: 'Oman' },
  { code: 'BH', name: 'Bahrain' },
  { code: 'IL', name: 'Israel' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'KE', name: 'Kenya' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'LK', name: 'Sri Lanka' },
  { code: 'NP', name: 'Nepal' },
  { code: 'BD', name: 'Bangladesh' },
];

export function countryName(code: string | null | undefined): string {
  if (!code) return '';
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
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
  'total',
  'outstanding',
  'currency',
  'project_name',
  'period',
  'company_name',
  'bank_details',
] as const;
