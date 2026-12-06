# Build progress

Tracks the build phases from docs/SPEC.md → "Build phases for Claude Code".

- [x] Phase 1 — Foundation
  - Built: pnpm monorepo (packages/shared, apps/api, apps/web), TS strict, ESLint, Prettier, Vitest, Playwright.
    Complete Drizzle schema for every table + first migration, immutability triggers (documents, lines,
    timesheets; append-only activity_log; singleton settings rows; one default bank per currency).
    Idempotent seed (INR/USD/EUR, 8 services, 7 email templates, reminder defaults; numbering defaults
    are applied when the company row is created). Fastify API with /api/health, session-cookie auth
    (argon2id, TOTP + 10 recovery codes, 5-failure 15-min lockout), CSRF header check, helmet CSP,
    first-run setup routes, company/bank/email settings, logo/signature upload (PNG/JPEG ≤1 MB, re-encoded).
    React shell with sidebar, login (password → TOTP), 4-step setup wizard.
  - Test by hand: `pnpm db:migrate`, `pnpm dev`, open http://localhost:5173 → wizard → dashboard → log out/in.
  - Notes: Node 24 via nvm (`nvm use`), PostgreSQL 16 from Homebrew. Money is stored as Postgres bigint
    and handled in TS as safe-integer minor units (never fractional floats); multiplication goes through
    decimal.js. TypeScript pinned to 6.0 because typescript-eslint does not support TS 7 yet.
- [x] Phase 2 — Billing maths
  - Built: packages/shared money.ts (minor units, half-up rounding, Indian/international grouping, INR
    conversion), tax.ts (intra/inter/export_igst/export_none, per-line GST), totals.ts (line amounts with
    overtime/deductions/discounts, document discount spread before tax by largest remainder, round-off,
    INR equivalent, tax summary by SAC+rate), words.ts (lakh/crore and international), numbering.ts
    (FY detection, {FY}/{SEQ:n} formats, 16-char GST limit), issue.ts (Issue checklist), and Zod schemas
    for clients, projects, milestones, services, rate cards, documents/lines/timesheets and payments.
  - Test by hand: `pnpm test --project shared` (43 tests incl. every acceptance maths case).
  - Decision: non-taxable reimbursement lines are exempt from the "every line has a SAC code" Issue rule,
    because the seeded reimbursement service has no SAC (spec shows "—").
- [x] Phase 3 — Masters and settings
  - Built: API + screens for Clients (domestic/foreign, GSTIN checksum + state/PAN auto-fill, archive),
    client page (overview, projects, rate card tabs), Projects with Milestones (amount or % of contract),
    Services (seeded, SAC validation), Rate cards (role, unit, rate, overtime, cap, validity), Currencies.
    Settings: Company (profile, logo, signature, invoice defaults), Bank accounts, Numbering (live preview,
    16-char check), Currencies, Tax (foreign tax mode, default GST, round-off), Invoice look, Security
    (password, TOTP setup with QR + recovery codes, idle timeout). Lists have URL-kept search, filters,
    sorting, pagination (50/page) and CSV export (formula-injection safe). Every change is activity-logged.
  - Test by hand: Clients → New client → type GSTIN 27AAPFU0939F1ZV (state fills in) → add a project and
    a rate card; Settings → Numbering shows a live preview; CSV buttons download the filtered list.
  - Open: documents, payments and statement tabs on the client page arrive in Phases 5, 6 and 9.
- [x] Phase 4 — Paper editor (drafts)
  - Built: InvoicePaper — ONE component for edit and print. A4 sheet in mm; letterhead (with "Edit in
    Settings"), title + "Export of Services", Bill To autocomplete with inline "+ Add as new client"
    popover, details (number "Assigned on issue", dates, PO, project, period, place of supply, currency,
    exchange rate + source), line grid (# · Description · SAC · Qty/Hrs · Unit · Rate · Amount) with line
    autocomplete from services + client rate-card roles + project milestones, line-kind chip with inline
    staff/milestone/reimbursement fields, tax summary by SAC+rate, totals (discount before tax, round-off,
    INR equivalent, export IGST in INR), amount in words, bank details with UPI QR, notes/terms, signature,
    footer "Page X of Y", DRAFT/CANCELLED watermark, screen-only status ribbon. Pagination measures blocks
    and repeats the table header; the editor shows the same page breaks as continuous guides.
    Editor: always-present empty next row, Tab description → qty → rate, Enter → next row, Shift+Enter →
    detail line, drag reorder, hover ×, live totals from packages/shared (server recomputes identically),
    soft red underlines + Issue checklist ("N things to fix"), autosave 1.5 s after typing / on blur /
    keepalive on tab close, Saved indicator, undo/redo, zoom Fit/75/100/125, shortcuts. All doc types as drafts.
  - Test by hand: + New invoice → type a client name, Enter → Tab → type "IT consulting", Enter → Tab qty →
    Tab rate → Enter … watch totals/words update; reload the page — the draft is still there.
  - Notes: e2e tests use their own database (billing_e2e). Vite pre-bundles all deps (no mid-session reloads).
- [x] Phase 5 — Issue, PDF, history
  - Built: Issue (server recomputes + re-validates, FY from issue date, number assigned inside the
    transaction with SELECT … FOR UPDATE on number_sequences, 16-char GST check, client/company/bank
    snapshots incl. content-addressed copies of logo/signature, milestones marked invoiced), print route
    /print/documents/:id with a signed 60-second single-use token, PDF via Playwright Chromium printing that
    route (bundled Inter + Noto Sans), stored PDF + SHA-256 (verified on download, regenerated if missing),
    Download / Print (prints the stored PDF), Cancel with reason (blocked once payments or credit notes exist;
    PDF re-rendered with CANCELLED stamp), Credit notes linked to invoices (reduce outstanding), Duplicate,
    Quotation/Proforma → Invoice, issued read-only view with PAID/PARTIAL/OVERDUE/UNPAID ribbon, Bills history
    with tabs, all filters, sorting, pagination, CSV, row actions.
  - Tests: concurrent issue → consecutive numbers; 31 Mar / 1 Apr numbering; API + SQL immutability;
    snapshot survives client edit; e2e screenshot-vs-PDF comparison (≈0.02 % pixels differ, limit 1 %),
    40-line invoice → "Page 2 of 2" with repeated header, ₹ € $ in PDFs.
  - Test by hand: open a draft → Issue → confirm → Download PDF; Bills → filters; Cancel / Credit note.
- [x] Phase 6 — Payments
  - Built: record form (client → open invoices in that currency → allocate amount + TDS per invoice,
    auto-allocate oldest first, unallocated warning), foreign fields (bank charges, INR credited, live
    realised rate and FX gain/loss per invoice, FIRC/e-BRC), advances (numbered receipt, unapplied balance,
    "Apply advance" later → allocation + advance_applied_minor), edit/delete with status recalculation,
    write-off of small differences (≤ 1 % or ₹500/$10/€10, logged), numbered receipts RC/{FY}/{SEQ} with a
    receipt PDF rendered by InvoicePaper (receipt variant), payment_status (paid/partial/unpaid) derived from
    outstanding = total − allocations − TDS − issued credit notes − write-offs; overdue computed in SQL.
    Payments shown on the invoice page and on the client page (Documents and Payments tabs).
  - Test by hand: open an issued invoice → Record payment → enter amount + TDS → Save → invoice shows PAID;
    Payments → a receipt → Receipt PDF. For USD: enter bank charges and INR credited to see the FX gain.
  - Tests cover all four payment acceptance items (TDS → paid; one payment → 3 invoices; $7,560 FX formula
    = ₹1,644.35 gain; advance then apply).
- [x] Phase 7 — Email
  - Built: EmailTransport interface with SmtpTransport (Nodemailer; GoDaddy defaults smtpout.secureserver.net:465
    SSL / 587 STARTTLS) and FileTransport (.eml to storage/outbox — the default; EMAIL_MODE shown in the header).
    SMTP password AES-256-GCM encrypted, write-only. "Send test email" shows the exact server error. Email dialog
    pre-filled from templates + client (To/Cc, optional Bcc self), editable subject/body, PDF attached as
    INV-2026-27-0001.pdf, optional timesheet CSV. email_log + document timeline ("Emailed to … on …").
    Failures retry 3 times with exponential backoff via pg-boss, then show as failed (dashboard badge in Phase 9).
    Daily reminder job at 10:00 Asia/Kolkata (days before/after due, once per invoice per day, client opt-out,
    global switch), manual "Send reminder" button, templates editor with placeholder list, reminder settings.
  - Test by hand: Settings → Email: fill From email → Send test email (file mode reports the .eml path);
    open an issued invoice → Email → Send → see the timeline entry and the .eml in apps/api/storage/outbox.
  - Open: SMTP delivery from the real GoDaddy mailbox needs the user's credentials and EMAIL_MODE=smtp.
- [x] Phase 8 — Staff augmentation extras and recurring
  - Built: timesheet editor on staff-augmentation lines (type day by day, or paste rows from Excel/CSV —
    tab/semicolon/comma, YYYY-MM-DD or DD/MM/YYYY — with "Save and set quantity to total"); total must equal
    the line quantity (Issue blocker, in the editor checklist and on the server); prints as "Annexure A —
    Timesheet" pages after the invoice with continued "Page X of Y". Rate-card cap warning and "differs from
    rate card" hint (non-blocking). Recurring schedules: "Make recurring" on an issued invoice (day of month),
    daily pg-boss job at 06:00 India time creates review-only drafts (same client/project/lines/rates,
    previous calendar month as the period, staff-aug quantities and timesheets cleared), pause/resume,
    dashboard card "N recurring drafts waiting for review".
  - Test by hand: draft with a Staff line → "+ Timesheet" → paste rows → Save and set quantity → Issue → PDF
    page 2 is the annexure. On an issued invoice: Make recurring. POST /api/recurring/run {"today":"2027-01-01"}
    triggers the job immediately.
- [x] Phase 9 — Reports
  - Built: all nine reports with date presets (This month / Last month / This quarter / This FY / custom),
    CSV and Excel (exceljs) export: Sales register, GST summary (B2B/B2C/Export by rate and tax mode, credit
    notes netted), GSTR-1 workbook (b2b, b2cl, b2cs, cdnr, cdnur, exp, hsn, docs — laid out like the offline
    tool; CA to verify columns), Outstanding & ageing (not due / 0–30 / 31–60 / 61–90 / 90+), Client statement
    (opening, invoices, credit notes, payments, TDS, write-offs, closing per currency; PDF/CSV/Excel), Payments
    received, TDS receivable (with FY quarter), Foreign receivables (received, pending, FIRC, days outstanding),
    Revenue analysis (by month/client/project/service, bar chart + table). Every INR figure is derived from
    the document's stored total_inr_minor. Dashboard: outstanding by currency, overdue count + INR amount,
    billed this month (INR equivalent), received this month, overdue list, drafts waiting (incl. recurring),
    last 10 issued, quick buttons, red failed-email badge, backup warning.
  - Test by hand: Reports → This FY → each tab → CSV/Excel; Clients → a client → Statement → PDF.
- [x] Phase 10 — Hardening
  - Built: login rate limit (@fastify/rate-limit) + 5-failure / 15-minute lockout, TOTP with recovery codes,
    CSRF header check on every mutation, helmet with a strict CSP (verified on the production build), session
    cookie httpOnly + SameSite=Strict (+ Secure in production), uploads PNG/JPEG ≤ 1 MB re-encoded (SVG refused),
    activity log on login/failed login, document create/issue/cancel/email, credit notes, payment
    create/edit/delete, write-off, settings changes and backups, with a read-only Activity screen (filters,
    change diffs, CSV). Encrypted backup (AES-256-GCM, scrypt key from BACKUP_PASSPHRASE; pg_dump + storage zip)
    via `pnpm backup`, Settings → "Run backup now" and the nightly 02:00 job; keeps 30; `pnpm restore <file>`
    restores into an empty database only; 48-hour backup warning on the dashboard; `pnpm reset-password` CLI.
    Simple mode under 768 px (Client → Details → Lines → Notes, "View paper" toggle) editing the same draft.
  - Test by hand: open the app at phone width; Settings → Backup → Run backup now; `pnpm restore` into a new
    empty database (see README); Activity shows every action.

## Acceptance checklist (run 05 Dec 2026)

Automated: `pnpm test` (125 unit/API tests) and `pnpm test:e2e` (14 browser tests) all pass.

| Item | Result | How verified |
| --- | --- | --- |
| KA → KA ₹1,00,000 @18 %: CGST 9,000 + SGST 9,000, ₹1,18,000, words | PASS | shared totals/words tests, API draft test |
| KA → MH: IGST ₹18,000 | PASS | shared + API tests |
| US 168 h × $45, foreign tax none: $7,560.00, no tax, "Export of Services", INR stored | PASS | shared, API, PDF text (e2e) |
| Same with foreign tax mode IGST: IGST in USD and INR | PASS | e2e acceptance test (PDF shows $1,360.80 and ₹1,14,307.20) |
| ₹10,001.50 → ₹10,002, "Round off +0.50"; USD keeps cents | PASS | shared totals tests |
| Document discount applied before tax | PASS | shared totals test |
| Concurrent issue → consecutive numbers, no duplicates | PASS | API test (4 parallel issues) |
| First invoice dated 1 April → INV/<new FY>/0001 | PASS | API test |
| Issued invoice unchangeable via UI, API and direct SQL UPDATE | PASS | e2e (read-only view), API 409, trigger tests |
| Editing a client after issue doesn't change the old invoice/PDF | PASS | API test (snapshot); PDF stored with SHA-256 |
| PDF matches the on-screen sheet; ₹ € $ render | PASS | e2e screenshot-vs-PDF (≈0.02 % pixels differ), PDF text |
| 40-line invoice → page 2, header repeated, "Page 2 of 2" | PASS | e2e PDF test |
| Quotation → invoice draft with the same lines | PASS | API test |
| Credit note reduces outstanding; cancel blocked once a payment exists | PASS | API tests |
| ₹1,18,000: ₹1,08,000 + TDS ₹10,000 → Paid | PASS | API + e2e |
| One payment settles three invoices (partial + full) | PASS | API test |
| $7,560 at 84 → $7,540 credited as ₹6,35,000 after $20 → realised rate / FX per formula | PASS | API test (₹1,644.35 gain) |
| Advance recorded first, applied to a later invoice | PASS | API test |
| Keyboard-only invoice (existing client, 3 lines) under 60 s | PASS | e2e (≈6 s) |
| New client added inside the editor | PASS | e2e |
| Autosave survives closing the tab mid-edit | PASS | e2e (page closed inside the debounce; keepalive save) |
| Simple mode on a 390 px phone | PASS | e2e (no horizontal overflow, invoice made) |
| File mode: "Email" writes .eml with PDF + placeholders filled | PASS | e2e + API tests |
| SMTP mode: test email arrives from the GoDaddy mailbox | NOT RUN | needs the real mailbox password and EMAIL_MODE=smtp |
| Reminder sent exactly once for 1 day overdue; never when client opted out | PASS | API test |
| Recurring schedule creates a draft (not issued) with last month's period | PASS | API + e2e |
| 5 wrong passwords lock for 15 minutes; TOTP required when 2FA on | PASS | API tests |
| `pnpm backup` then `pnpm restore` into an empty DB brings back every document and PDF | PASS | CLI run on e2e data: 11 docs, 1 payment, 8 PDFs byte-identical; also an API test |
| Server not reachable from another machine (127.0.0.1) | PASS | listening on 127.0.0.1:3000 only; LAN address refused |

## Changes after v1 (05 Dec 2026)

- Bank details are optional and off by default (owner's request): new documents have no bank account, nothing
  bank-related is printed unless an account is chosen on that document, Issue no longer requires one, the setup
  wizard's bank step can be skipped, and the default email templates no longer include {{bank_details}}.
- Company CIN added (migration 0002) and printed on the letterhead next to GSTIN/PAN (Companies Act s.12).
- The company profile is built in (apps/api/src/company-profile.ts + apps/api/assets/company-logo.png) and
  loaded by the seed; first run only creates the login. GSTIN is still empty and the PAN is a placeholder
  (AAACZ0000Z) — update both in Settings → Company before issuing real invoices.
- Clients can be in any country (full ISO list via Intl.DisplayNames; Europe listed first). The client's
  default currency follows its country (EUR in the euro area; GBP, CHF, SEK, NOK, DKK, PLN, CZK seeded; else USD).
  "VAT number / Tax ID" field for EU clients. Letterhead shows "Telangana, India" instead of "Telangana (36)".
- Invoice details block (06 Dec 2026): place of supply, currency and exchange rate are no longer printed
  (currency/rate stay editable as edit-only rows; totals still show "Equivalent in INR @ rate"). Due date is
  optional: invoices/proformas start without one unless the client has its own payment terms; quotations keep
  "Valid until" = 30 days; copies and recurring drafts follow the same rule. New email placeholder {{due_on}}.
  The company-wide default payment terms setting was removed from the UI (column kept, unused).
- Fixed-fee staff augmentation (06 Dec 2026): staff lines have a "Billing" switch (by time / fixed fee for a
  timeline). Fixed fee = unit `fixed`, qty 1, timeline start–end required at Issue and printed with its length
  ("3 months"). Rate-card roles can be fixed fee. Line end-before-start blocks Issue. No migration needed
  (rate_cards.unit is text). The line-description list now opens on focus.
