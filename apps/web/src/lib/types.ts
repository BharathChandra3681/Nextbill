/** API response shapes used by the web app. */
export type Company = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cin: string | null;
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
  logoPath: string | null;
  signaturePath: string | null;
  hasLogo: boolean;
  hasSignature: boolean;
  defaultTerms: string | null;
  defaultNotes: string | null;
  defaultPaymentTermsDays: number;
  fyStartMonth: number;
  foreignTaxMode: 'none' | 'igst';
  defaultGstRate: string;
  roundOffEnabled: boolean;
  numberFormats: Record<string, string>;
  accentColor: string;
  showSacColumn: boolean;
  logoSize: 'small' | 'medium' | 'large';
  sessionIdleHours: number;
  setupCompletedAt: string | null;
  lastBackupAt: string | null;
  lastBackupFile: string | null;
};

export type BankAccount = {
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
  isDefaultForCurrency: boolean;
  isActive: boolean;
};

export type Currency = {
  code: string;
  symbol: string;
  name: string;
  minorDigits: number;
  wordsMajor: string;
  wordsMinor: string;
  isActive: boolean;
  lastExchangeRate: string | null;
};

export type EmailSettings = {
  id: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string | null;
  hasPassword: boolean;
  fromName: string | null;
  fromEmail: string | null;
  replyTo: string | null;
  bccSelf: boolean;
};

export type Client = {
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
  defaultCurrency: string;
  contactName: string | null;
  emailTo: string[];
  emailCc: string[];
  phone: string | null;
  paymentTermsDays: number | null;
  notes: string | null;
  remindersEnabled: boolean;
  isActive: boolean;
};

export type Project = {
  id: string;
  clientId: string;
  clientName?: string;
  name: string;
  code: string | null;
  poNumber: string | null;
  startDate: string | null;
  endDate: string | null;
  status: 'active' | 'closed';
  currency: string;
  contractValueMinor: number | null;
  notes: string | null;
};

export type Milestone = {
  id: string;
  projectId: string;
  name: string;
  amountMinor: number | null;
  percent: string | null;
  currency: string;
  status: 'pending' | 'invoiced';
  invoicedDocumentId: string | null;
  sortOrder: number;
};

export type Service = {
  id: string;
  name: string;
  description: string | null;
  sacCode: string | null;
  gstRate: string;
  defaultUnit: 'hour' | 'day' | 'month' | 'fixed' | 'item';
  defaultRateMinor: number | null;
  defaultCurrency: string;
  category: string | null;
  lineKind: 'service' | 'staff_aug' | 'milestone' | 'reimbursement';
  isActive: boolean;
  sortOrder: number;
};

export type RateCard = {
  id: string;
  clientId: string;
  projectId: string | null;
  projectName?: string | null;
  roleName: string;
  serviceId: string | null;
  serviceName?: string | null;
  sacCode?: string | null;
  gstRate?: string | null;
  unit: 'hour' | 'day' | 'month' | 'fixed';
  rateMinor: number;
  currency: string;
  overtimeRateMinor: number | null;
  maxUnitsPerPeriod: string | null;
  validFrom: string | null;
  validTo: string | null;
};

export type PaymentRecord = {
  id: string;
  clientId: string;
  clientName?: string;
  receiptNumber: string | null;
  receivedDate: string;
  currency: string;
  amountMinor: number;
  inrCreditedMinor: number | null;
  bankChargesMinor: number;
  mode: 'bank_transfer' | 'wire' | 'upi' | 'cash' | 'cheque' | 'other';
  reference: string | null;
  fircRef: string | null;
  bankAccountId: string | null;
  isAdvance: boolean;
  notes: string | null;
  pdfPath: string | null;
};

export type PaymentDetail = {
  payment: PaymentRecord;
  clientName: string;
  realisedRate: string | null;
  unappliedMinor: number;
  allocations: Array<{
    id: string;
    documentId: string;
    amountMinor: number;
    tdsMinor: number;
    fxGainLossInrMinor: number;
    isAdvanceApplication: boolean;
    number: string | null;
    issueDate: string | null;
    totalMinor: number;
    exchangeRate: string | null;
  }>;
};
