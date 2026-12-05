/** API response shapes used by the web app. */
export type Company = {
  id: string;
  legalName: string;
  tradeName: string | null;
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
