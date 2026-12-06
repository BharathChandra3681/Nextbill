/**
 * Drizzle schema for every table in docs/SPEC.md → "Data model".
 *
 * Money columns are Postgres `bigint` in minor units (suffix `_minor`) in the
 * document's own currency. They are read as JS integers (`mode: 'number'`),
 * always safe integers well below 2^53, and all multiplication/division goes
 * through decimal.js in packages/shared.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const money = (name: string) => bigint(name, { mode: 'number' });
const moneyNN = (name: string) => bigint(name, { mode: 'number' }).notNull().default(0);

// ───────────────────────────── Company and setup ─────────────────────────────

export const companySettings = pgTable('company_settings', {
  id: id(),
  legalName: text('legal_name').notNull().default(''),
  tradeName: text('trade_name'),
  /** Corporate Identity Number — printed on the letterhead (Companies Act s.12). */
  cin: text('cin'),
  gstin: text('gstin'),
  pan: text('pan'),
  addressLine1: text('address_line1'),
  addressLine2: text('address_line2'),
  city: text('city'),
  stateCode: text('state_code'),
  stateName: text('state_name'),
  pincode: text('pincode'),
  email: text('email'),
  phone: text('phone'),
  website: text('website'),
  logoPath: text('logo_path'),
  signaturePath: text('signature_path'),
  defaultTerms: text('default_terms'),
  defaultNotes: text('default_notes'),
  defaultPaymentTermsDays: integer('default_payment_terms_days').notNull().default(15),
  fyStartMonth: smallint('fy_start_month').notNull().default(4),
  foreignTaxMode: text('foreign_tax_mode', { enum: ['none', 'igst'] })
    .notNull()
    .default('none'),
  defaultGstRate: numeric('default_gst_rate', { precision: 5, scale: 2 }).notNull().default('18.00'),
  roundOffEnabled: boolean('round_off_enabled').notNull().default(true),
  /** Number format per doc type, e.g. { invoice: 'INV/{FY}/{SEQ:4}' } */
  numberFormats: jsonb('number_formats').$type<Record<string, string>>().notNull().default({}),
  accentColor: text('accent_color').notNull().default('#1e3a8a'),
  showSacColumn: boolean('show_sac_column').notNull().default(true),
  logoSize: text('logo_size', { enum: ['small', 'medium', 'large'] })
    .notNull()
    .default('medium'),
  sessionIdleHours: integer('session_idle_hours').notNull().default(12),
  setupCompletedAt: timestamp('setup_completed_at', { withTimezone: true }),
  lastBackupAt: timestamp('last_backup_at', { withTimezone: true }),
  lastBackupFile: text('last_backup_file'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const currencies = pgTable('currencies', {
  code: text('code').primaryKey(),
  symbol: text('symbol').notNull(),
  name: text('name').notNull(),
  minorDigits: smallint('minor_digits').notNull().default(2),
  wordsMajor: text('words_major').notNull(),
  wordsMinor: text('words_minor').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  lastExchangeRate: numeric('last_exchange_rate', { precision: 14, scale: 6 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const bankAccounts = pgTable('bank_accounts', {
  id: id(),
  label: text('label').notNull(),
  accountName: text('account_name').notNull(),
  bankName: text('bank_name').notNull(),
  branch: text('branch'),
  accountNumber: text('account_number').notNull(),
  ifsc: text('ifsc'),
  swift: text('swift'),
  iban: text('iban'),
  currency: text('currency').notNull().default('INR'), // INR / USD / EUR / ANY
  upiId: text('upi_id'),
  isDefaultForCurrency: boolean('is_default_for_currency').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  totpSecretEnc: text('totp_secret_enc'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  /** argon2 hashes of unused one-time recovery codes */
  recoveryCodes: jsonb('recovery_codes').$type<string[]>().notNull().default([]),
  failedLoginCount: integer('failed_login_count').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  ip: text('ip'),
  userAgent: text('user_agent'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ───────────────────────── Clients, projects, services ─────────────────────────

export const clients = pgTable(
  'clients',
  {
    id: id(),
    displayName: text('display_name').notNull(),
    legalName: text('legal_name'),
    kind: text('kind', { enum: ['domestic', 'foreign'] }).notNull(),
    gstin: text('gstin'),
    pan: text('pan'),
    taxId: text('tax_id'),
    addressLine1: text('address_line1'),
    addressLine2: text('address_line2'),
    city: text('city'),
    stateCode: text('state_code'),
    stateName: text('state_name'),
    postalCode: text('postal_code'),
    countryCode: text('country_code').notNull().default('IN'),
    defaultCurrency: text('default_currency')
      .notNull()
      .default('INR')
      .references(() => currencies.code),
    contactName: text('contact_name'),
    emailTo: text('email_to')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    emailCc: text('email_cc')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    phone: text('phone'),
    paymentTermsDays: integer('payment_terms_days'),
    notes: text('notes'),
    remindersEnabled: boolean('reminders_enabled').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('clients_display_name_idx').on(t.displayName)],
);

export const projects = pgTable('projects', {
  id: id(),
  clientId: uuid('client_id')
    .notNull()
    .references(() => clients.id),
  name: text('name').notNull(),
  code: text('code'),
  poNumber: text('po_number'),
  startDate: date('start_date'),
  endDate: date('end_date'),
  status: text('status', { enum: ['active', 'closed'] })
    .notNull()
    .default('active'),
  currency: text('currency')
    .notNull()
    .default('INR')
    .references(() => currencies.code),
  contractValueMinor: money('contract_value_minor'),
  notes: text('notes'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const milestones = pgTable('milestones', {
  id: id(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  amountMinor: money('amount_minor'),
  percent: numeric('percent', { precision: 5, scale: 2 }),
  currency: text('currency')
    .notNull()
    .references(() => currencies.code),
  status: text('status', { enum: ['pending', 'invoiced'] })
    .notNull()
    .default('pending'),
  invoicedDocumentId: uuid('invoiced_document_id'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const services = pgTable('services', {
  id: id(),
  name: text('name').notNull(),
  description: text('description'),
  sacCode: text('sac_code'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('18.00'),
  defaultUnit: text('default_unit', { enum: ['hour', 'day', 'month', 'fixed', 'item'] })
    .notNull()
    .default('fixed'),
  defaultRateMinor: money('default_rate_minor'),
  defaultCurrency: text('default_currency')
    .notNull()
    .default('INR')
    .references(() => currencies.code),
  category: text('category'),
  /** reimbursement services create non-taxable reimbursement lines */
  lineKind: text('line_kind', { enum: ['service', 'staff_aug', 'milestone', 'reimbursement'] })
    .notNull()
    .default('service'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const rateCards = pgTable('rate_cards', {
  id: id(),
  clientId: uuid('client_id')
    .notNull()
    .references(() => clients.id),
  projectId: uuid('project_id').references(() => projects.id),
  roleName: text('role_name').notNull(),
  serviceId: uuid('service_id').references(() => services.id),
  unit: text('unit', { enum: ['hour', 'day', 'month', 'fixed'] })
    .notNull()
    .default('hour'),
  rateMinor: money('rate_minor').notNull(),
  currency: text('currency')
    .notNull()
    .references(() => currencies.code),
  overtimeRateMinor: money('overtime_rate_minor'),
  maxUnitsPerPeriod: numeric('max_units_per_period', { precision: 12, scale: 2 }),
  validFrom: date('valid_from'),
  validTo: date('valid_to'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ───────────────────────────────── Documents ─────────────────────────────────

export const documents = pgTable(
  'documents',
  {
    id: id(),
    docType: text('doc_type', { enum: ['invoice', 'quotation', 'proforma', 'credit_note'] }).notNull(),
    number: text('number'),
    fy: text('fy'),
    status: text('status', { enum: ['draft', 'issued', 'cancelled'] })
      .notNull()
      .default('draft'),
    paymentStatus: text('payment_status', { enum: ['unpaid', 'partial', 'paid', 'na'] })
      .notNull()
      .default('na'),
    clientId: uuid('client_id').references(() => clients.id),
    projectId: uuid('project_id').references(() => projects.id),
    billingType: text('billing_type', {
      enum: ['fixed', 'time_material', 'retainer', 'staff_aug', 'reimbursement', 'mixed'],
    })
      .notNull()
      .default('time_material'),
    issueDate: date('issue_date'),
    dueDate: date('due_date'),
    periodStart: date('period_start'),
    periodEnd: date('period_end'),
    currency: text('currency')
      .notNull()
      .default('INR')
      .references(() => currencies.code),
    exchangeRate: numeric('exchange_rate', { precision: 14, scale: 6 }),
    exchangeRateNote: text('exchange_rate_note'),
    placeOfSupply: text('place_of_supply'),
    taxMode: text('tax_mode', { enum: ['intra', 'inter', 'export_igst', 'export_none'] })
      .notNull()
      .default('intra'),
    poNumber: text('po_number'),
    reference: text('reference'),
    notes: text('notes'),
    terms: text('terms'),
    bankAccountId: uuid('bank_account_id').references(() => bankAccounts.id),
    clientSnapshot: jsonb('client_snapshot'),
    companySnapshot: jsonb('company_snapshot'),
    bankSnapshot: jsonb('bank_snapshot'),
    subtotalMinor: moneyNN('subtotal_minor'),
    discountMinor: moneyNN('discount_minor'),
    taxableMinor: moneyNN('taxable_minor'),
    cgstMinor: moneyNN('cgst_minor'),
    sgstMinor: moneyNN('sgst_minor'),
    igstMinor: moneyNN('igst_minor'),
    nonTaxableMinor: moneyNN('non_taxable_minor'),
    roundOffMinor: moneyNN('round_off_minor'),
    totalMinor: moneyNN('total_minor'),
    totalInrMinor: moneyNN('total_inr_minor'),
    amountInWords: text('amount_in_words'),
    advanceAppliedMinor: moneyNN('advance_applied_minor'),
    writtenOffMinor: moneyNN('written_off_minor'),
    relatedDocumentId: uuid('related_document_id'),
    pdfPath: text('pdf_path'),
    pdfSha256: text('pdf_sha256'),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    recurringScheduleId: uuid('recurring_schedule_id'),
    irn: text('irn'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('documents_type_number_uq').on(t.docType, t.number),
    index('documents_client_idx').on(t.clientId),
    index('documents_issue_date_idx').on(t.issueDate),
  ],
);

export const documentLines = pgTable(
  'document_lines',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    lineKind: text('line_kind', { enum: ['service', 'staff_aug', 'milestone', 'reimbursement'] })
      .notNull()
      .default('service'),
    serviceId: uuid('service_id').references(() => services.id),
    rateCardId: uuid('rate_card_id').references(() => rateCards.id),
    milestoneId: uuid('milestone_id').references(() => milestones.id),
    title: text('title').notNull().default(''),
    details: text('details'),
    sacCode: text('sac_code'),
    resourceName: text('resource_name'),
    roleName: text('role_name'),
    periodStart: date('period_start'),
    periodEnd: date('period_end'),
    quantity: numeric('quantity', { precision: 12, scale: 2 }).notNull().default('0'),
    unit: text('unit').notNull().default('fixed'),
    rateMinor: moneyNN('rate_minor'),
    otQuantity: numeric('ot_quantity', { precision: 12, scale: 2 }),
    otRateMinor: money('ot_rate_minor'),
    deductionQuantity: numeric('deduction_quantity', { precision: 12, scale: 2 }),
    deductionNote: text('deduction_note'),
    discountMinor: moneyNN('discount_minor'),
    isTaxable: boolean('is_taxable').notNull().default(true),
    gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('18.00'),
    amountMinor: moneyNN('amount_minor'),
    docDiscountShareMinor: moneyNN('doc_discount_share_minor'),
    taxableMinor: moneyNN('taxable_minor'),
    cgstMinor: moneyNN('cgst_minor'),
    sgstMinor: moneyNN('sgst_minor'),
    igstMinor: moneyNN('igst_minor'),
    timesheetRef: text('timesheet_ref'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('document_lines_doc_idx').on(t.documentId, t.position)],
);

export const timesheetEntries = pgTable(
  'timesheet_entries',
  {
    id: id(),
    documentLineId: uuid('document_line_id')
      .notNull()
      .references(() => documentLines.id, { onDelete: 'cascade' }),
    workDate: date('work_date').notNull(),
    hours: numeric('hours', { precision: 5, scale: 2 }).notNull(),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('timesheet_line_idx').on(t.documentLineId, t.workDate)],
);

export const numberSequences = pgTable(
  'number_sequences',
  {
    docType: text('doc_type').notNull(), // invoice | quotation | proforma | credit_note | receipt
    fy: text('fy').notNull(),
    format: text('format').notNull(),
    nextValue: integer('next_value').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.docType, t.fy] })],
);

// ───────────────────────────────── Money in ─────────────────────────────────

export const payments = pgTable('payments', {
  id: id(),
  clientId: uuid('client_id')
    .notNull()
    .references(() => clients.id),
  receiptNumber: text('receipt_number').unique(),
  fy: text('fy'),
  receivedDate: date('received_date').notNull(),
  currency: text('currency')
    .notNull()
    .references(() => currencies.code),
  amountMinor: moneyNN('amount_minor'),
  inrCreditedMinor: money('inr_credited_minor'),
  bankChargesMinor: moneyNN('bank_charges_minor'),
  mode: text('mode', { enum: ['bank_transfer', 'wire', 'upi', 'cash', 'cheque', 'other'] })
    .notNull()
    .default('bank_transfer'),
  reference: text('reference'),
  fircRef: text('firc_ref'),
  bankAccountId: uuid('bank_account_id').references(() => bankAccounts.id),
  isAdvance: boolean('is_advance').notNull().default(false),
  notes: text('notes'),
  pdfPath: text('pdf_path'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const paymentAllocations = pgTable(
  'payment_allocations',
  {
    id: id(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id),
    amountMinor: moneyNN('amount_minor'),
    tdsMinor: moneyNN('tds_minor'),
    fxGainLossInrMinor: moneyNN('fx_gain_loss_inr_minor'),
    isAdvanceApplication: boolean('is_advance_application').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('alloc_doc_idx').on(t.documentId), index('alloc_payment_idx').on(t.paymentId)],
);

// ─────────────────────────── Automation and audit ───────────────────────────

export const recurringSchedules = pgTable('recurring_schedules', {
  id: id(),
  clientId: uuid('client_id')
    .notNull()
    .references(() => clients.id),
  projectId: uuid('project_id').references(() => projects.id),
  templateDocumentId: uuid('template_document_id')
    .notNull()
    .references(() => documents.id),
  frequency: text('frequency', { enum: ['monthly'] })
    .notNull()
    .default('monthly'),
  dayOfMonth: smallint('day_of_month').notNull().default(1),
  nextRunDate: date('next_run_date').notNull(),
  periodRule: text('period_rule', { enum: ['previous_month'] })
    .notNull()
    .default('previous_month'),
  isActive: boolean('is_active').notNull().default(true),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const emailSettings = pgTable('email_settings', {
  id: id(),
  smtpHost: text('smtp_host').notNull().default('smtpout.secureserver.net'),
  smtpPort: integer('smtp_port').notNull().default(465),
  smtpSecure: boolean('smtp_secure').notNull().default(true),
  smtpUser: text('smtp_user'),
  smtpPasswordEnc: text('smtp_password_enc'),
  fromName: text('from_name'),
  fromEmail: text('from_email'),
  replyTo: text('reply_to'),
  bccSelf: boolean('bcc_self').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const emailTemplates = pgTable('email_templates', {
  id: id(),
  key: text('key', {
    enum: ['invoice', 'quotation', 'proforma', 'credit_note', 'receipt', 'reminder_before', 'reminder_after'],
  })
    .notNull()
    .unique(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const reminderSettings = pgTable('reminder_settings', {
  id: id(),
  enabled: boolean('enabled').notNull().default(true),
  daysBeforeDue: integer('days_before_due')
    .array()
    .notNull()
    .default(sql`'{3}'::int[]`),
  daysAfterDue: integer('days_after_due')
    .array()
    .notNull()
    .default(sql`'{1,7,15}'::int[]`),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const emailLog = pgTable(
  'email_log',
  {
    id: id(),
    documentId: uuid('document_id').references(() => documents.id),
    paymentId: uuid('payment_id').references(() => payments.id),
    kind: text('kind', { enum: ['document', 'reminder', 'test', 'receipt'] })
      .notNull()
      .default('document'),
    to: text('to')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    cc: text('cc')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    bcc: text('bcc')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    subject: text('subject').notNull(),
    body: text('body'),
    status: text('status', { enum: ['queued', 'sent', 'failed'] }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    messageId: text('message_id'),
    dismissed: boolean('dismissed').notNull().default(false),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('email_log_doc_idx').on(t.documentId)],
);

export const activityLog = pgTable(
  'activity_log',
  {
    id: id(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    action: text('action').notNull(),
    summary: text('summary').notNull(),
    diff: jsonb('diff'),
  },
  (t) => [index('activity_at_idx').on(t.at), index('activity_entity_idx').on(t.entityType, t.entityId)],
);

export type DocumentRow = typeof documents.$inferSelect;
export type DocumentLineRow = typeof documentLines.$inferSelect;
export type ClientRow = typeof clients.$inferSelect;
export type CompanyRow = typeof companySettings.$inferSelect;
export type BankRow = typeof bankAccounts.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
