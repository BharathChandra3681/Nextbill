import type { CurrencyInfo, DocType, DocumentTotals, LineKind, TaxMode } from '@billing/shared';

export type TimesheetRow = { workDate: string; hours: string; note: string | null };

export type PaperLine = {
  key: string;
  lineKind: LineKind;
  serviceId: string | null;
  rateCardId: string | null;
  milestoneId: string | null;
  title: string;
  details: string;
  sacCode: string;
  resourceName: string;
  roleName: string;
  periodStart: string | null;
  periodEnd: string | null;
  quantity: string;
  unit: string;
  rateMinor: number;
  otQuantity: string;
  otRateMinor: number | null;
  deductionQuantity: string;
  deductionNote: string;
  discountMinor: number;
  isTaxable: boolean;
  gstRate: string;
  timesheetRef: string;
  timesheet: TimesheetRow[];
};

export type PaperDoc = {
  id: string | null;
  docType: DocType;
  status: 'draft' | 'issued' | 'cancelled';
  number: string | null;
  paymentStatus: 'unpaid' | 'partial' | 'paid' | 'na';
  clientId: string | null;
  projectId: string | null;
  issueDate: string | null;
  dueDate: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  currency: string;
  exchangeRate: string;
  exchangeRateNote: string;
  poNumber: string;
  reference: string;
  notes: string;
  terms: string;
  bankAccountId: string | null;
  discountMinor: number;
  relatedDocumentId: string | null;
  cancelReason: string | null;
  lines: PaperLine[];
};

export type ClientSnap = {
  id: string;
  displayName: string;
  legalName: string | null;
  kind: 'domestic' | 'foreign';
  gstin: string | null;
  pan: string | null;
  taxId: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  stateCode: string | null;
  stateName: string | null;
  postalCode: string | null;
  countryCode: string;
  contactName: string | null;
  emailTo: string[];
  emailCc: string[];
  phone: string | null;
  paymentTermsDays: number | null;
  defaultCurrency: string;
};

export type CompanySnap = {
  legalName: string;
  tradeName: string | null;
  /** Older snapshots (issued before CIN existed) may not have it. */
  cin?: string | null;
  gstin: string | null;
  pan: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  stateCode: string | null;
  stateName: string | null;
  pincode: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  accentColor: string;
  showSacColumn: boolean;
  logoSize: 'small' | 'medium' | 'large';
  roundOffEnabled: boolean;
  foreignTaxMode: 'none' | 'igst';
  logoPath: string | null;
  signaturePath: string | null;
};

export type BankSnap = {
  id: string;
  label: string;
  accountName: string;
  bankName: string;
  branch: string | null;
  accountNumber: string;
  ifsc: string | null;
  swift: string | null;
  iban: string | null;
  currency: string;
  upiId: string | null;
};

/** Read-only context printed around the editable data. */
export type PaperContext = {
  company: CompanySnap;
  client: ClientSnap | null;
  bank: BankSnap | null;
  project: { id: string; name: string; poNumber: string | null } | null;
  related: { id: string; number: string | null; docType: string; issueDate: string | null } | null;
  currency: CurrencyInfo;
  logoUrl: string | null;
  signatureUrl: string | null;
  totals: DocumentTotals;
  taxMode: TaxMode;
  placeOfSupply: string | null;
  words: string;
  /** Screen-only corner ribbon for issued documents. */
  ribbon?: 'paid' | 'partial' | 'overdue' | 'unpaid' | 'cancelled' | null;
};

/** Server response of GET /api/documents/:id */
export type DocumentViewResponse = {
  document: {
    id: string;
    docType: DocType;
    number: string | null;
    fy: string | null;
    status: 'draft' | 'issued' | 'cancelled';
    paymentStatus: 'unpaid' | 'partial' | 'paid' | 'na';
    clientId: string | null;
    projectId: string | null;
    billingType: string;
    issueDate: string | null;
    dueDate: string | null;
    periodStart: string | null;
    periodEnd: string | null;
    currency: string;
    exchangeRate: string | null;
    exchangeRateNote: string | null;
    placeOfSupply: string | null;
    taxMode: TaxMode;
    poNumber: string | null;
    reference: string | null;
    notes: string | null;
    terms: string | null;
    bankAccountId: string | null;
    subtotalMinor: number;
    discountMinor: number;
    taxableMinor: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
    nonTaxableMinor: number;
    roundOffMinor: number;
    totalMinor: number;
    totalInrMinor: number;
    amountInWords: string | null;
    advanceAppliedMinor: number;
    writtenOffMinor: number;
    relatedDocumentId: string | null;
    pdfPath: string | null;
    pdfSha256: string | null;
    issuedAt: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    createdAt: string;
    updatedAt: string;
  };
  lines: Array<{
    id: string;
    position: number;
    lineKind: LineKind;
    serviceId: string | null;
    rateCardId: string | null;
    milestoneId: string | null;
    title: string;
    details: string | null;
    sacCode: string | null;
    resourceName: string | null;
    roleName: string | null;
    periodStart: string | null;
    periodEnd: string | null;
    quantity: string;
    unit: string;
    rateMinor: number;
    otQuantity: string | null;
    otRateMinor: number | null;
    deductionQuantity: string | null;
    deductionNote: string | null;
    discountMinor: number;
    isTaxable: boolean;
    gstRate: string;
    amountMinor: number;
    docDiscountShareMinor: number;
    taxableMinor: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
    timesheetRef: string | null;
    timesheet: Array<{ workDate: string; hours: string; note: string | null }>;
  }>;
  client: ClientSnap | null;
  company: CompanySnap | null;
  bank: BankSnap | null;
  project: { id: string; name: string; poNumber: string | null } | null;
  related: { id: string; number: string | null; docType: string; issueDate: string | null } | null;
  currency: {
    code: string;
    symbol: string;
    minorDigits: number;
    wordsMajor: string;
    wordsMinor: string;
    name: string;
    lastExchangeRate: string | null;
  };
  /** Filled in for issued documents by later phases. */
  outstandingMinor?: number;
};
