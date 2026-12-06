# Billing Software — Build Specification

Dec 5, 2026 · @Ziensys

## Overview

This is a single-user web app for an Indian software consultancy to create, issue, email and track GST invoices for domestic (INR) and foreign (USD/EUR) clients. Bills are made on a screen that looks exactly like the printed invoice, and the downloaded PDF matches that screen exactly.

**Who uses it:** one person (the founder). There is one company, one GSTIN and one branch.

**What the company sells:** services only. That means custom software development, IT consulting, hosting/DevOps, maintenance (AMC), and staff augmentation, for example providing a Technical Lead billed by the hour. There is no inventory and there are no physical goods.

### How to use this document with Claude Code

1. Create an empty folder for the project and open it in VS Code.
2. Export this doc as Markdown and save it in that folder as `docs/SPEC.md`. That is the only file you add.
3. Start Claude Code and paste the single prompt from *Build phases for Claude Code* → *The only prompt you need*. Claude Code then builds all 10 phases in order on its own.
4. If the session stops partway, paste the same prompt again. It resumes from `docs/PROGRESS.md`.
5. When something in this spec changes, edit `docs/SPEC.md` first, then ask Claude Code to update the code to match.

## Scope

Version 1 is a locally run web app covering billing end to end: making bills, getting paid, emailing and reporting. Deployment to the company server comes later.

**In scope (v1)**

- Company settings: profile, logo, signature, bank accounts, invoice number formats, email (SMTP) settings
- Client master for Indian and foreign clients
- Services master, preloaded with the consultancy's services and SAC codes
- Projects per client, with optional PO numbers
- Rate cards per client for staff augmentation roles
- Documents: Tax Invoice, Quotation, Proforma Invoice, Credit Note, Payment Receipt
- Paper-style invoice editor with an identical PDF
- Billing types: fixed/milestone, time & material, monthly retainer, staff augmentation, reimbursement
- Multi-currency: INR, USD, EUR, with more added in settings
- Payment tracking, including partial payments, TDS, foreign receipts, bank charges and exchange gain/loss
- Bill history with search and filters
- Email sending through GoDaddy SMTP, with templates and reminders
- Recurring drafts for retainers and staff augmentation
- Reports and GSTR-1 data export (CSV/Excel)
- Single-user login with optional authenticator-app 2FA
- Activity log
- Automatic backup command (database + files)

**Out of scope (v1)**

- Inventory, HSN codes, e-way bills, POS
- Multiple users or roles (the schema keeps a `users` table so this can be added later)
- Multiple branches or GSTINs
- GST e-invoicing (IRN/QR). Turnover is below ₹5 crore. Leave a nullable `irn` field so it can be added later.
- LUT management
- Importing old bills
- Purchase bills, expenses, full accounting
- Payment gateway links
- Installers, Windows services and server setup (see *Later*)
- Mobile app (the web app must still be usable on a phone browser)

## Tech stack and project structure

The app is a TypeScript monorepo: a React frontend, a Fastify API and PostgreSQL. Business logic lives in a shared package so the editor and the server always calculate identically.

| Layer | Choice | Notes |
| --- | --- | --- |
| Runtime | Node.js 24 LTS, pnpm workspaces | One repo, three packages |
| Frontend | React 19, Vite, TypeScript, Tailwind CSS, shadcn/ui | shadcn/ui for normal screens only; the invoice editor is custom |
| Routing / data | React Router, TanStack Query |  |
| Forms (non-editor screens) | React Hook Form + Zod |  |
| Backend | Fastify + TypeScript | Serves the API; serves the built frontend in production |
| Database | PostgreSQL 16+ | Local install or `docker-compose.dev.yml` (dev only) |
| ORM / migrations | Drizzle ORM + drizzle-kit | All schema changes via migrations |
| Validation | Zod, shared between web and api |  |
| Money maths | Integers in minor units (paise/cents) + `decimal.js` for rate × quantity | Never JavaScript floats for money |
| PDF | Playwright (Chromium) prints the app's own print route to A4 PDF | Same React component as the editor, so the PDF matches the screen |
| Email | Nodemailer over SMTP | GoDaddy Workspace settings |
| Background jobs | pg-boss (job queue inside Postgres) | Recurring drafts, reminders, backups |
| Auth | Session cookie + argon2id (`@node-rs/argon2`) + TOTP (`otplib`) | Single user |
| Tests | Vitest (unit), Playwright Test (end to end) |  |
| Quality | ESLint, Prettier, `tsc --noEmit` in CI script |  |

### Folder structure

```
billing/
  CLAUDE.md
  docs/SPEC.md                 ← this document
  docker-compose.dev.yml       ← Postgres for local dev (optional)
  .env.example
  packages/
    shared/                    ← pure TypeScript, no I/O
      src/money.ts             ← minor units, rounding, formatting
      src/tax.ts               ← CGST/SGST/IGST/none decision + amounts
      src/totals.ts            ← line → invoice totals
      src/words.ts             ← amount in words (Indian + international)
      src/numbering.ts         ← format tokens for invoice numbers
      src/schemas/             ← Zod schemas shared by api + web
  apps/
    api/
      src/db/schema.ts         ← Drizzle tables
      src/db/migrations/
      src/routes/              ← one file per resource
      src/services/            ← invoices, payments, email, pdf, backup
      src/jobs/                ← pg-boss workers
      src/auth/
      storage/                 ← logo, signature, issued PDFs (git-ignored)
    web/
      src/components/paper/    ← InvoicePaper (edit + print modes)
      src/pages/
      src/print/               ← print-only route used by the PDF engine
```

### Environment variables (`.env`)

- `DATABASE_URL`
- `SESSION_SECRET` (random, at least 32 bytes)
- `ENCRYPTION_KEY` (used to encrypt the SMTP password at rest)
- `APP_BASE_URL` (default `http://localhost:5173` in dev)
- `STORAGE_DIR` (default `apps/api/storage`)
- `BACKUP_DIR`
- `BACKUP_PASSPHRASE` (encrypts backup files)
- `EMAIL_MODE` (`file` in development, `smtp` to send for real)
- `HOST` (default `127.0.0.1`)

## Data model

All invoices, quotations, proformas and credit notes share one `documents` table, distinguished by `doc_type`. Money is stored as `bigint` in minor units (suffix `_minor`) in the document's own currency. Every table has `id` (uuid), `created_at` and `updated_at` unless noted.

### Company and setup

| Table | Key fields | Rules |
| --- | --- | --- |
| `company_settings` (one row) | legal\_name, trade\_name, cin, gstin, pan, address\_line1/2, city, state\_code (2-digit GST code), state\_name, pincode, email, phone, website, logo\_path, signature\_path, default\_terms, default\_notes, default\_payment\_terms\_days, fy\_start\_month (=4), foreign\_tax\_mode (`none` \| `igst`), default\_gst\_rate (=18.00) | Only one row ever exists |
| `bank_accounts` | label, account\_name, bank\_name, branch, account\_number, ifsc, swift, iban, currency (`INR`/`USD`/`EUR`/`ANY`), upi\_id, is\_default\_for\_currency, is\_active | One default per currency |
| `currencies` | code (PK), symbol, name, minor\_digits (=2), words\_major ("US Dollars"), words\_minor ("Cents"), is\_active | Seed INR, USD, EUR, GBP, CHF, SEK, NOK, DKK, PLN, CZK |
| `users` | email, password\_hash, totp\_secret\_enc, totp\_enabled, last\_login\_at | One row in v1 |
| `sessions` | user\_id, expires\_at, ip, user\_agent |  |

### Clients, projects, services

| Table | Key fields | Rules |
| --- | --- | --- |
| `clients` | display\_name, legal\_name, kind (`domestic` \| `foreign`), gstin, pan, tax\_id (VAT/EIN), address\_line1/2, city, state\_code, state\_name, postal\_code, country\_code (ISO-2), default\_currency, contact\_name, email\_to (text\[\]), email\_cc (text\[\]), phone, payment\_terms\_days, notes, is\_active | Domestic: state\_code required; GSTIN validated (15 chars, checksum) when present. Foreign: any country except IN (pickers list Europe first, then every other country), no GSTIN; VAT number in tax\_id; default currency follows the country (EUR in the euro area, GBP, CHF, SEK, NOK, DKK, PLN, CZK, else USD) |
| `projects` | client\_id, name, code, po\_number, start\_date, end\_date, status (`active` \| `closed`), currency, notes |  |
| `milestones` | project\_id, name, amount\_minor OR percent, currency, status (`pending` \| `invoiced`), invoiced\_document\_id | For fixed-price projects |
| `services` | name, description, sac\_code, gst\_rate, default\_unit (`hour` \| `day` \| `month` \| `fixed` \| `item`), default\_rate\_minor, default\_currency, category, is\_active, sort\_order | Seeded (see Business rules) |
| `rate_cards` | client\_id, project\_id (nullable), role\_name, service\_id, unit, rate\_minor, currency, overtime\_rate\_minor, max\_units\_per\_period, valid\_from, valid\_to | Used by staff augmentation lines |

### Documents

| Table | Key fields | Rules |
| --- | --- | --- |
| `documents` | doc\_type (`invoice` \| `quotation` \| `proforma` \| `credit_note`), number, fy (e.g. `2026-27`), status (`draft` \| `issued` \| `cancelled`), payment\_status (`unpaid` \| `partial` \| `paid` \| `na`), client\_id, project\_id, billing\_type, issue\_date, due\_date, period\_start, period\_end, currency, exchange\_rate (numeric(14,6), INR per 1 unit), exchange\_rate\_note, place\_of\_supply (state code or `96` = outside India), tax\_mode (`intra` \| `inter` \| `export_igst` \| `export_none`), po\_number, reference, notes, terms, bank\_account\_id, client\_snapshot (jsonb), company\_snapshot (jsonb), bank\_snapshot (jsonb), subtotal\_minor, discount\_minor, taxable\_minor, cgst\_minor, sgst\_minor, igst\_minor, round\_off\_minor, total\_minor, total\_inr\_minor, amount\_in\_words, advance\_applied\_minor, related\_document\_id, pdf\_path, pdf\_sha256, issued\_at, cancelled\_at, cancel\_reason, irn (nullable, unused in v1) | `number` is null while draft; unique on (doc\_type, number). Snapshots are frozen at issue so later edits to clients or settings never change old bills |
| `document_lines` | document\_id, position, line\_kind (`service` \| `staff_aug` \| `milestone` \| `reimbursement`), service\_id, title, details, sac\_code, resource\_name, role\_name, period\_start, period\_end, quantity numeric(12,2), unit, rate\_minor, ot\_quantity, ot\_rate\_minor, deduction\_quantity, deduction\_note, discount\_minor, is\_taxable, gst\_rate, amount\_minor, cgst\_minor, sgst\_minor, igst\_minor, timesheet\_ref |  |
| `timesheet_entries` | document\_line\_id, work\_date, hours numeric(5,2), note | Printed as an annexure page when present |
| `number_sequences` | doc\_type, fy, format, next\_value (PK = doc\_type + fy) | Row-locked when issuing |

### Money in

| Table | Key fields | Rules |
| --- | --- | --- |
| `payments` | client\_id, receipt\_number, received\_date, currency, amount\_minor, inr\_credited\_minor, bank\_charges\_minor, mode (`bank_transfer` \| `wire` \| `upi` \| `cash` \| `cheque` \| `other`), reference, firc\_ref, bank\_account\_id, is\_advance, notes |  |
| `payment_allocations` | payment\_id, document\_id, amount\_minor, tds\_minor, fx\_gain\_loss\_inr\_minor | Sum of allocations ≤ payment amount; one payment can settle several invoices |

### Automation and audit

| Table | Key fields | Rules |
| --- | --- | --- |
| `recurring_schedules` | client\_id, project\_id, template\_document\_id, frequency (`monthly`), day\_of\_month, next\_run\_date, period\_rule (`previous_month`), is\_active | Creates drafts only, never issues |
| `email_settings` (one row) | smtp\_host, smtp\_port, smtp\_secure, smtp\_user, smtp\_password\_enc, from\_name, from\_email, reply\_to, bcc\_self | Password encrypted with `ENCRYPTION_KEY` |
| `email_templates` | key (`invoice` \| `quotation` \| `proforma` \| `credit_note` \| `receipt` \| `reminder_before` \| `reminder_after`), subject, body | `{{placeholders}}` (see Email) |
| `reminder_settings` (one row) | enabled, days\_before\_due (int\[\]), days\_after\_due (int\[\]) | Default: \[3\] and \[1, 7, 15\] |
| `email_log` | document\_id, to, cc, subject, status (`sent` \| `failed`), error, message\_id, sent\_at |  |
| `activity_log` | at, entity\_type, entity\_id, action, summary, diff (jsonb) | Append-only; never updated or deleted |

## Business rules

These rules are the core of the app. Put all calculations in `packages/shared` with unit tests, and enforce the locking rules in the database as well as in the UI.

### Document lifecycle

1. **Draft:** freely editable, no number, "DRAFT" watermark on screen and PDF. A draft can be deleted.
2. **Issued:** gets its number, client/company/bank snapshots are frozen, the PDF is generated and stored with its SHA-256 hash. Financial fields can never change again. A Postgres trigger rejects updates to locked columns when `status = 'issued'`. Only `payment_status`, `pdf_path`, `pdf_sha256` and the cancel fields may change.
3. **Cancelled:** allowed only if no payment is allocated to the invoice. A reason is required. The number is kept and never reused, and the PDF is re-rendered with a "CANCELLED" stamp.
4. **Corrections after issue:** issue a credit note linked to the original invoice. Never edit the original.
5. **Conversions:** a quotation or proforma can be converted to an invoice in one click. This copies the lines into a new draft and sets `related_document_id`.

### Numbering

- The format is configurable per doc type using tokens `{FY}` and `{SEQ:n}`. Defaults:
  - `INV/{FY}/{SEQ:4}`, giving `INV/2026-27/0001`
  - `QT/{FY}/{SEQ:4}`
  - `PF/{FY}/{SEQ:4}`
  - `CN/{FY}/{SEQ:4}`
  - `RC/{FY}/{SEQ:4}` (receipts)
- The financial year runs April to March and is decided by the issue date. The sequence restarts at 1 each financial year.
- Numbers are assigned only at issue, inside a transaction that locks the `number_sequences` row (`SELECT … FOR UPDATE`). There are no gaps and no duplicates.
- GST limits invoice numbers to 16 characters, using letters, digits, `/` and `-`. Validate the format against this.

### Tax decision

| Client | Condition | tax\_mode | Tax shown |
| --- | --- | --- | --- |
| Domestic | Client state = company state | `intra` | CGST + SGST, each half the GST rate |
| Domestic | Client state ≠ company state | `inter` | IGST at the full rate |
| Foreign | Setting `foreign_tax_mode = none` | `export_none` | No tax; line "Export of services" |
| Foreign | Setting `foreign_tax_mode = igst` | `export_igst` | IGST at the full rate, also shown in INR |

- The client's state comes from its address. When a GSTIN is entered, its first two digits fill the state automatically.
- Tax is calculated per line and rounded half-up to the minor unit, then summed.
- Reimbursement lines have `is_taxable`. When false, they are added after tax with no GST. The CA should confirm which reimbursements qualify.
- The default GST rate is 18%. Each service carries its own rate, and the rate can be overridden per line.

### Amounts and rounding

- line amount = quantity × rate + overtime quantity × overtime rate − deduction quantity × rate − line discount. Use `decimal.js`, then round half-up to the minor unit.
- A document-level discount is spread across lines in proportion to their amounts **before** tax.
- **INR documents:** the grand total is rounded to the nearest rupee, with a visible "Round off" row. This can be turned off in settings.
- **Foreign documents:** no round-off; cents are kept.
- **Amount in words:**
  - INR uses the Indian system: "Rupees One Lakh Twenty Thousand Five Hundred and Fifty Paise Only".
  - Other currencies use the international system with the currency words: "US Dollars Seven Thousand Five Hundred Sixty and Twenty Cents Only".

### Foreign currency

- Non-INR documents require `exchange_rate` (INR per 1 unit). It is prefilled with the last rate used for that currency and can be edited. `exchange_rate_note` records the source, for example "RBI reference rate 05-Dec-2026".
- `total_inr_minor = round(total_minor × exchange_rate)` is stored for GST reports.
- For `export_igst`, the printed invoice also shows the taxable value and IGST in INR.
- Bank details are **not** printed by default. They appear on a document only when a bank account is chosen for it in the editor (the owner shares payment details separately).

### Payments and status

- outstanding = total − allocations − TDS − issued credit notes.
- `payment_status`:
  - `paid` when outstanding ≤ 0
  - `partial` when some is paid
  - otherwise `unpaid`
- **Overdue** is not stored. It is computed as issued + unpaid/partial + due date before today.
- **TDS (domestic):** the client pays less than the total. The TDS deducted is recorded on the allocation and counts towards settling the invoice.
- **Foreign receipts:**
  - Record the amount in the invoice currency, the bank charges in that currency, and the INR actually credited.
  - realised rate = INR credited ÷ (amount − bank charges).
  - FX gain/loss (INR) = amount × (realised rate − invoice rate).
  - Store the FIRC/e-BRC reference.
- **Small differences:** a "Write off difference" action settles a small remainder (default limit: 1% or ₹500/$10/€10) and logs it.
- **Advances:** a payment marked `is_advance` with no allocation produces a numbered receipt. It is applied later to an invoice, which fills `advance_applied_minor` and creates an allocation. The CA should confirm GST treatment of advances from domestic clients.

### Validation before Issue

Issue is blocked until all of these hold:

- a client is selected
- there is at least one line, and every line has a SAC code
- the total is above 0
- non-INR documents have an exchange rate

A domestic client with no GSTIN only shows a warning (treated as B2C).

### Seed services

| Service | SAC | GST | Unit |
| --- | --- | --- | --- |
| Custom software / web / mobile development | 998314 | 18% | fixed |
| IT consulting & technical advisory | 998313 | 18% | hour |
| Hosting, cloud & server setup | 998315 | 18% | month |
| IT infrastructure / DevOps management | 998316 | 18% | month |
| Annual maintenance & support (AMC) | 998313 | 18% | month |
| Staff augmentation — dedicated resource | 998313 | 18% | hour |
| Software licence resale | 997331 | 18% | item |
| Reimbursement of expenses | — | 0% | item |

The CA should confirm SAC codes, especially for staff augmentation, before real invoices are issued.

## Billing types

Every billing type uses the same editor and the same `document_lines` table. The type only changes how lines are pre-filled and what extra columns show on the paper. One invoice can mix line kinds; `billing_type` is then `mixed`.

| Type | Typical use | How a line is built | Printed example |
| --- | --- | --- | --- |
| Fixed price / milestone | App build for a fixed fee in stages | Pick a project milestone → title = milestone name, quantity 1, rate = milestone amount (or % of contract). Marks the milestone `invoiced` on issue | Milestone 2 of 3: UAT sign-off (40%) — $12,000.00 |
| Time & material | Hourly consulting or development | Service + hours × hourly rate; optional period and timesheet annexure | IT consulting, 1–30 Nov 2026 — 42.5 hrs × ₹2,500 = ₹1,06,250.00 |
| Monthly retainer / AMC | Fixed monthly support or hosting | Service + quantity 1 month × monthly rate; period = the month | AMC — December 2026 — €1,200.00 |
| Staff augmentation | Providing a Technical Lead, developer or QA to the client | Pick a role from the client's rate card → resource name, period, hours/days, rate; optional overtime and deductions; optional timesheet annexure | Technical Lead (Rahul S.), 1–30 Nov 2026 — 168 hrs × $45 = $7,560.00 |
| Reimbursement | Server, domain or licence costs paid on the client's behalf | Description + amount; `is_taxable` per line; optional receipt reference | AWS charges Nov 2026 (at actuals) — $310.40 |

### Staff augmentation details

- **Rate card:** per client, optionally per project. Holds role, unit (hour/day/month, or fixed fee), rate, currency, overtime rate, and an optional cap per period. Picking the role in the editor fills these in. Rates can be overridden per line, and the editor shows a small "differs from rate card" hint when they are.
- **Line layout on paper:**
  - Title line: role and resource name
  - Second line: period
  - Third line, only when used: overtime and deductions ("Overtime 6 hrs × $60; Leave −1 day")
- **Cap:** if hours exceed `max_units_per_period`, the editor shows a warning but does not block.
- **Fixed-fee staff lines:** a staff line's "Billing" switch chooses *By time* (hours/days/months × rate, with overtime, leave and timesheet) or *Fixed fee for a timeline*. A fixed-fee line is stored as `line_kind = staff_aug`, `unit = fixed`, quantity 1, rate = the fee; overtime, deductions and timesheet are cleared and hidden. Its period is shown as a **timeline** (start → end) and is required before Issue. On paper the second line reads "Timeline: 1 Nov 2026 – 31 Jan 2027 (3 months) · Fixed fee"; the length is whole months when the timeline runs from a date to the day before the same date N months later, otherwise days. Any line whose end date is before its start date blocks Issue. Rate-card roles can have unit "fixed fee"; picking one fills quantity 1. Recurring drafts keep a fixed-fee line's quantity and move its timeline to the previous month like other staff lines.
- **Timesheet annexure:** day-wise hours can be typed or pasted from Excel/CSV (date, hours, note). They print as page 2+, titled "Annexure A — Timesheet", with a total that must equal the line quantity.

### Recurring drafts

For retainers and staff augmentation, "Make recurring" on any issued invoice creates a `recurring_schedules` row. On `day_of_month` (default the 1st), a pg-boss job copies the template into a new **draft**:

- same client, project, lines and rates
- period set to the previous calendar month
- for time-based staff augmentation, quantities cleared so the hours must be typed in (fixed-fee staff lines keep their fee)

It never issues automatically. The dashboard shows "3 recurring drafts waiting for review".

## Paper-style invoice editor

The editor is an A4 sheet that looks exactly like the final PDF. The user clicks on blank spots and types, as on a printed bill book. There is no separate form and no separate preview, because one React component, `InvoicePaper`, renders both the editor (`mode="edit"`) and the PDF (`mode="print"`).

### Layout of the sheet (top to bottom)

1. **Letterhead** (from settings, not editable here): logo, company name, address, CIN, GSTIN, PAN, email, phone. Clicking it shows a small "Edit in Settings" link.
2. **Title:** "TAX INVOICE", "QUOTATION", "PROFORMA INVOICE" or "CREDIT NOTE". Foreign invoices add the subtitle "Export of Services".
3. **Bill To** (left) and **invoice details** (right):
   - Invoice No. shows "Assigned on issue" while draft.
   - Also: date, due date (optional, printed only when set), PO number, project.
   - Place of supply, currency and exchange rate are **not** printed in the details block. Currency and exchange rate are edited there (shown only while editing); the totals show "Equivalent in INR @ rate" for foreign documents. Place of supply is still stored on the document and used in reports.
4. **Line items table** with columns # · Description · SAC · Qty/Hrs · Unit · Rate · Amount. The description holds a title line plus optional detail lines.
5. **Tax summary by SAC and rate** (taxable value, CGST/SGST or IGST) for domestic and `export_igst` documents.
6. **Totals block** (right): Subtotal, Discount, Taxable value, CGST/SGST or IGST, Round off, **Total**. Foreign documents add "Equivalent in INR @ rate".
7. **Amount in words.**
8. **Bank details**, only when a bank account is chosen for the document (account, IFSC or SWIFT/IBAN). For INR documents, a UPI QR code for the exact amount (when a UPI ID is set). Nothing is printed otherwise.
9. **Notes** and **Terms** (pre-filled from settings, editable per document).
10. **Signature block:** "For \<Company>", signature image, "Authorised Signatory".
11. **Footer:** "This is a computer-generated document." and page X of Y.

### How typing works

- **Look of fields:** every editable spot is a borderless input on the paper. Hover shows a faint dotted underline, focus a light highlight. Empty fields show grey placeholder text ("Client name", "Describe the work…") that never prints.
- **Bill To:**
  - Typing a name shows an autocomplete of saved clients. Picking one fills the address, GSTIN, state/country, currency, the due date (only if the client has its own payment terms) and email.
  - Unknown text offers "+ Add as new client", which opens a small inline popover (name, domestic/foreign, state or country, GSTIN or tax ID, email) without leaving the page.
- **Line description:** autocompletes from services **and** this client's rate-card roles. Picking one fills SAC, unit, rate and line kind. Free text is always allowed.
- **Line kind:** a small chip (Service / Staff / Milestone / Reimbursement) appears on hover and reveals that kind's extra fields inline: resource name, period, overtime, deductions, milestone picker, taxable toggle.
- **Paper-like rows:** there is always one empty "next line" at the bottom.
  - Tab moves description → qty → rate → next row.
  - Enter in the last field adds a row.
  - Shift+Enter adds a detail line inside the description.
  - Rows reorder with a drag handle and delete with a hover ×.
- **Calculated cells** (amount, tax, totals, words) update as you type. They are visibly not editable (muted text, no hover).
- **Currency:** changing it in the details block (an edit-only row, not printed) updates every symbol and the words. A non-INR currency reveals the exchange-rate field, also edit-only.
- **Due date:** optional. New invoices and proformas start without one; picking a client with its own payment terms fills it. Quotations default "Valid until" to 30 days. Invoices without a due date are never overdue and get no automatic reminders.
- **Warnings:** problems show as a soft red underline with a tooltip, never a blocking popup. The Issue button shows a count ("2 things to fix") and lists them on click.
- **Autosave:** drafts save automatically 1.5 s after typing stops, and on blur, with a "Saved" indicator. Ctrl+Z / Ctrl+Y undo and redo within the session.

### Action bar

A sticky bar to the right of the sheet (a bottom bar on narrow screens) holds:

- **Draft:** Save draft · Issue · Delete
- **Issued:** Download PDF · Print · Email · Record payment · Create credit note · Duplicate · Make recurring · Cancel

Issue asks for one confirmation ("Once issued, this bill can't be edited").

**Shortcuts:** Ctrl+S save · Ctrl+Enter issue · Ctrl+P download PDF · Alt+N new line · Esc close popovers.

### Issued view

Issued documents open in the same sheet, read-only, with a corner ribbon: PAID, PARTIAL, OVERDUE or UNPAID. The ribbon is screen-only. Only DRAFT and CANCELLED print on the PDF.

### PDF fidelity

- The sheet is sized in real units: `width: 210mm`, with `@page { size: A4; margin: 0 }` and internal 12 mm padding. On screen it is scaled to fit the window, with zoom at 75/100/125%.
- `/print/documents/:id?token=…` renders `InvoicePaper` in print mode, where inputs become plain text with identical CSS. The token is a signed, 60-second, single-use token so the PDF engine needs no login.
- The API opens that route in headless Chromium (Playwright) and calls `page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true })`.
- Fonts are bundled locally with `@font-face`, so no internet is needed. Use Inter for text and Noto Sans as a fallback that includes the ₹ glyph.
- Long tables flow onto the next page with the table header repeated. The editor shows page-break guides at the same places.
- An automated test compares a screenshot of the print route with a rasterised page of the PDF. They must match within a small tolerance.

### Narrow screens (phone)

Below 768 px wide, the editor switches to **Simple mode**: stacked sections (Client → Details → Lines → Notes) that edit the same data, with a "View paper" toggle. The PDF is identical either way.

## Screens and navigation

The app has a left sidebar (Dashboard, Bills, Clients, Projects, Payments, Services, Reports, Settings, Activity) and a prominent **+ New invoice** button that is always visible. Every list supports search, filters, sorting, pagination (50 per page) and CSV export.

| Screen | Route | What it shows and does |
| --- | --- | --- |
| Login | `/login` | Email + password, then a 6-digit code if 2FA is on |
| Dashboard | `/` | Cards: outstanding by currency, overdue count + amount, this month's billed (INR equivalent), received this month. Lists: overdue invoices, drafts waiting (incl. recurring), last 10 issued. Quick buttons: New invoice, New quotation, Record payment |
| Bills (history) | `/documents` | Every document ever made, newest first. Tabs: Invoices · Quotations · Proformas · Credit notes · Drafts. Filters: client, project, status, payment status, currency, date range, amount range, overdue only. Columns: number, date, client, project, currency, total, outstanding, status chips. Row actions: open, download PDF, email, duplicate |
| Editor | `/documents/new?type=invoice` and `/documents/:id` | The paper-style editor described above |
| Clients | `/clients`, `/clients/:id` | List; client page shows details, projects, rate card, all documents, payments, statement of account (opening, billed, received, closing per currency) with PDF download |
| Projects | `/projects`, `/projects/:id` | Client, PO, milestones with status, all documents, billed vs. contract value |
| Payments | `/payments`, `/payments/new` | List of receipts. Record form: client → shows open invoices → allocate amounts + TDS per invoice; foreign fields (bank charges, INR credited, FIRC) appear for non-INR; advance toggle |
| Services | `/services` | Services master (name, SAC, GST rate, unit, default rate) |
| Reports | `/reports` | See Reports section |
| Settings | `/settings/*` | Company, Bank accounts, Numbering, Currencies, Tax (foreign tax mode, round-off on/off), Email (SMTP + test button), Email templates, Reminders, Invoice look (accent colour, show SAC column, logo size), Security (password, 2FA), Backup (run now, last backup time, folder) |
| Activity | `/activity` | Read-only activity log with filters |

### First-run setup

The company profile (Ziensys IT Solution Private Limited, CIN, registered office in Telangana, logo) is built into the app and loaded on first start (`apps/api/src/company-profile.ts`). On first start with no user, the app only asks to create the login (email + password). Bank accounts and email settings are optional and set later in Settings.

It then lands on the Dashboard with the seed services loaded.

## Email

Issued documents are emailed straight from the app, as PDF attachments, from the company's GoDaddy mailbox over SMTP using Nodemailer. Sending goes through an `EmailTransport` interface so a different provider can be swapped in later without touching the rest of the app.

### SMTP settings

- **Defaults for GoDaddy Workspace Email:**
  - host `smtpout.secureserver.net`
  - port 465, SSL on; 587 with STARTTLS as the alternative
  - username = full email address
- **Before it works:** SMTP Authentication must be switched on for the mailbox in the GoDaddy dashboard (Advanced Settings).
- **Send test email** sends a test message to `from_email` and shows the exact server error if it fails.
- **Password storage:** the SMTP password is stored encrypted (AES-256-GCM with `ENCRYPTION_KEY`) and is never sent back to the browser.

### Sending a document

1. Click **Email** on an issued document. Drafts can't be emailed.
2. A dialog opens pre-filled from the template and the client:
   - To = client `email_to`, Cc = client `email_cc`, optional Bcc to self
   - Subject and body, both editable before sending
3. The attachment is the stored PDF, named with `/` replaced by `-`, for example `INV-2026-27-0001.pdf`. A staff-augmentation invoice can optionally attach the timesheet as a separate CSV.
4. On send, a row is written to `email_log` and a line appears in the document's timeline: "Emailed to a@client.com on 05 Dec 2026, 14:32".
5. Failures retry 3 times with backoff, then show a red badge on the dashboard with the error.

### Template placeholders

`{{client_name}}` `{{contact_name}}` `{{doc_type}}` `{{doc_number}}` `{{issue_date}}` `{{due_date}}` `{{due_on}}` (", due on 05 Jan 2027", or empty when there is no due date) `{{total}}` `{{outstanding}}` `{{currency}}` `{{project_name}}` `{{period}}` `{{company_name}}` `{{bank_details}}`

Amounts are inserted already formatted with the currency, for example `$7,560.00` or `₹1,06,250.00`. Unknown placeholders are left visible so mistakes are obvious.

### Payment reminders

- A pg-boss job runs daily at 10:00 India time.
- It emails issued, unpaid or partly paid invoices whose due date is N days ahead (`days_before_due`) or N days past (`days_after_due`).
- It uses the `reminder_before` / `reminder_after` templates, with the PDF attached.
- **Limits:** at most one reminder per invoice per day. A client-level `reminders_enabled` flag (add it to `clients`, default true) turns reminders off for a client. The global switch is in Settings.
- **Manual reminders:** a **Send reminder** button on any unpaid invoice.

### Development safety

- `EMAIL_MODE=file` (the default in development) writes each email as an `.eml` file to `storage/outbox/` instead of sending it, so real clients are never emailed while testing.
- `EMAIL_MODE=smtp` sends for real.
- The current mode is shown in the app header.

## Reports and exports

Nine reports cover GST filing, collections and revenue. Each takes a date range (with presets for This month, Last month, This quarter and This FY) and exports to CSV and Excel (`exceljs`). The client statement also exports to PDF.

| Report | Contents | Used for |
| --- | --- | --- |
| Sales register | Issued invoices and credit notes: number, date, client, GSTIN, place of supply, currency, taxable, CGST, SGST, IGST, total, INR equivalent | Monthly review, CA |
| GST summary | Taxable value and tax by rate and tax\_mode, split B2B / B2C / Export; credit notes netted off | GSTR-1 / GSTR-3B preparation |
| GSTR-1 data export | Excel workbook with sheets for B2B, B2C, Exports, Credit notes (registered), SAC summary and Documents issued, laid out like the GST offline tool's Excel template | Handing to the CA or uploading. Check the column layout against the current template before relying on it |
| Outstanding & ageing | Per client and currency: 0–30, 31–60, 61–90, 90+ days past due | Following up payments |
| Client statement | Opening balance, invoices, credit notes, payments, closing balance, per currency | Sending to a client (PDF) |
| Payments received | Date, client, mode, currency, amount, INR credited, bank charges, FX gain/loss, TDS | Bank reconciliation |
| TDS receivable | Client, invoice, TDS amount, date, quarter | Matching with Form 26AS |
| Foreign receivables | Foreign invoices with amount received, pending, FIRC/e-BRC reference, days outstanding | Tracking export payments |
| Revenue analysis | Billed amount (INR equivalent) by month, client, project and service, as a bar chart + table | Business overview |

All report totals in INR use the `total_inr_minor` stored on each document. They never use today's exchange rate.

## Security, login and backups

There is one login, protected by a strong password and an optional authenticator-app code. The server listens only on `127.0.0.1`, so nothing on the network can reach it directly. Remote access will be added later through Tailscale.

### Login

- **Password:** hashed with argon2id, minimum 12 characters.
- **Two-factor (optional):** TOTP (Google Authenticator, Microsoft Authenticator and similar), set up by scanning a QR code in Settings → Security. Setup also gives 10 one-time recovery codes, stored hashed.
- **Session cookie:** `httpOnly`, `SameSite=Strict`, and `Secure` outside development. Idle timeout is 12 hours (configurable); the absolute limit is 7 days.
- **Lockout:** 5 failed logins lock the account for 15 minutes (`@fastify/rate-limit`).
- **Password reset:** there is no email reset. `pnpm reset-password` is run on the machine itself.

### API protection

- Every route requires a session, except:
  - `/api/auth/login`
  - `/api/setup/*`, which works only while no user exists
  - the PDF print route with its one-time token
- Mutating requests require the header `X-Requested-With: billing-app`, as CSRF protection alongside `SameSite=Strict`.
- `@fastify/helmet` adds security headers, including a strict Content Security Policy.
- All input is validated with the shared Zod schemas. Errors return a field-level message.
- **Uploads:** the logo and signature only, PNG or JPEG, at most 1 MB, re-encoded on upload (no SVG).
- Secrets live only in `.env`, which is git-ignored. `.env.example` lists every variable with no real values.

### Activity log

These actions add an entry, with a before/after diff where relevant:

- login and failed login
- document create, issue, cancel and email
- credit note
- payment create/edit/delete
- write-off
- settings change
- backup run

The log is append-only.

### Backups

- `pnpm backup` creates one encrypted file containing:
  - a `pg_dump` of the database (custom format)
  - a zip of `storage/` (logo, signature, every issued PDF)
- **Encryption:** AES-256-GCM with a passphrase from `BACKUP_PASSPHRASE`. Store that passphrase somewhere safe outside the server.
- **Schedule:** a pg-boss job runs it nightly at 02:00. The 30 most recent backups are kept in `BACKUP_DIR`.
- `pnpm restore <file>` restores into an empty database. Testing a restore is part of the acceptance checklist.
- **Prerequisite:** `pg_dump` and `pg_restore` must be on PATH. They come with PostgreSQL.
- Settings → Backup shows the last successful backup time and a **Run backup now** button. The dashboard shows a warning when there has been no successful backup for 48 hours.

## Build phases for Claude Code

Claude Code builds the whole app from this one document, working through the 10 phases below in order without a new prompt for each phase. It records progress in `docs/PROGRESS.md` and commits to git after every phase, so an interrupted session picks up where it stopped.

### The only prompt you need

Paste this into Claude Code, in the project folder:

```text
Read docs/SPEC.md completely. Build the entire app it describes by working through every phase in "Build phases for Claude Code", in order, from Phase 1 to Phase 10.

Before starting: create CLAUDE.md in the project root with the contents given in the spec, run git init if needed, and create docs/PROGRESS.md listing all 10 phases as unchecked.

For each phase:
1. Plan it against the relevant spec sections.
2. Build it fully.
3. Run pnpm typecheck, pnpm lint and pnpm test, and fix everything until they pass.
4. Tick the phase in docs/PROGRESS.md with a short note of what was built and how to test it by hand.
5. Commit to git with the message "Phase N: <name>".
Then continue straight to the next phase without waiting for me.

If docs/PROGRESS.md already exists, resume from the first unticked phase.
Only stop to ask me if the spec contradicts itself or a step cannot be undone.
When all 10 phases are done, run the Acceptance checklist and report each item as pass or fail.
```

Claude Code asks before running commands. Approve them as they come, or allow them for the session so it can keep going while you're away. If the session ends partway, open a new one and paste the same prompt.

### Before Phase 1 (on your development PC)

- [ ] Node.js 24 LTS, then `corepack enable` (gives you pnpm)
- [ ] PostgreSQL 16+ running locally, or Docker Desktop for `docker-compose.dev.yml`
- [ ] Git, VS Code, and the Claude Code extension
- [ ] An empty project folder containing only `docs/SPEC.md` (this doc, exported as Markdown). Claude Code creates everything else, including `CLAUDE.md`

### CLAUDE.md (Claude Code creates this in the project root)

```markdown
# Billing app

Read docs/SPEC.md before any work. It is the source of truth; if code and spec disagree, ask me.

## Rules
- TypeScript strict everywhere. pnpm workspaces: packages/shared, apps/api, apps/web.
- Money is bigint minor units. Never use JS floats for money. Use decimal.js for rate x quantity.
- All billing maths (tax, totals, rounding, words, numbering) lives in packages/shared with Vitest tests.
- Issued documents are immutable: enforce in a Postgres trigger AND in the API.
- Schema changes only via drizzle-kit migrations. Never edit a migration that has been applied.
- Validate every request with the shared Zod schemas.
- Never send real email unless EMAIL_MODE=smtp.
- InvoicePaper is ONE component with edit and print modes. Never build a second invoice layout.
- Server binds to HOST (default 127.0.0.1).
- Before saying a task is done: pnpm typecheck && pnpm lint && pnpm test must pass.
- Work through the phases in docs/SPEC.md in order. Track progress in docs/PROGRESS.md and commit after each phase.
- Finish each phase with: what was built, how to test it by hand, anything left open.

## Commands
- pnpm dev            (api + web together)
- pnpm test / pnpm test:e2e / pnpm typecheck / pnpm lint
- pnpm db:migrate / pnpm db:seed
- pnpm backup / pnpm restore <file> / pnpm reset-password
```

### The 10 phases

**Phase 1 — Foundation**

```text
Read docs/SPEC.md fully. Phase 1: scaffold the pnpm monorepo exactly as in "Tech stack and project structure". Set up TypeScript strict, ESLint, Prettier, Vitest, Playwright Test, and the dev scripts in CLAUDE.md. Create the complete Drizzle schema for every table in "Data model", the first migration, the immutability trigger on documents, and a seed (currencies INR/USD/EUR, the services in "Seed services", default email templates, default numbering formats). Build the Fastify API skeleton with /api/health, the React app shell with the sidebar from "Screens and navigation", the login (password + optional TOTP) and the first-run setup wizard. Add .env.example and docker-compose.dev.yml for Postgres.
```

**Phase 2 — Billing maths**

```text
Phase 2: implement packages/shared per "Business rules": money.ts, tax.ts, totals.ts, words.ts (Indian lakh/crore for INR; international with currency words for others), numbering.ts, and the Zod schemas. Write thorough Vitest tests: intra vs inter vs both export modes, document-level discount spread before tax, overtime and deductions, round-off on/off, foreign totals with no round-off, INR equivalent, words for 0, 1, 99.99, 1,00,000, 1,23,45,678.90 and USD 7,560.20, the 16-character invoice number limit, and FY detection around 31 March / 1 April.
```

**Phase 3 — Masters and settings**

```text
Phase 3: build CRUD screens and API for Clients (domestic/foreign, GSTIN validation with checksum and state auto-fill), Projects with Milestones, Services, Rate cards, and all Settings pages except Email and Backup. Include list search/filters/CSV export and the client page layout from "Screens and navigation".
```

**Phase 4 — Paper editor (drafts)**

```text
Phase 4: build the InvoicePaper component and editor exactly as in "Paper-style invoice editor": A4 sheet in mm units, letterhead, Bill To autocomplete with inline new-client popover, line autocomplete from services + client rate cards, line kinds with their inline fields, always-present empty next row, keyboard flow, live totals from packages/shared, soft validation with the Issue checklist, autosave with Saved indicator, undo/redo, zoom, page-break guides. Support all doc types as drafts. No issuing yet.
```

**Phase 5 — Issue, PDF, history**

```text
Phase 5: implement Issue (transactional numbering with row lock, snapshots, lock), the print route with one-time token, PDF generation with Playwright Chromium and bundled fonts, stored PDF + SHA-256, Download/Print, Cancel with reason, Credit notes linked to invoices, Duplicate, Quotation/Proforma to Invoice conversion, and the Bills history screen with all filters. Add the screenshot-vs-PDF comparison test.
```

**Phase 6 — Payments**

```text
Phase 6: implement Payments per "Payments and status": record form with allocation across open invoices, TDS per allocation, foreign fields (bank charges, INR credited, realised rate, FX gain/loss, FIRC ref), advances and applying them later, write-off of small differences, numbered receipt PDFs using InvoicePaper, payment_status updates, and the Overdue computation. Show payments on the document and client pages.
```

**Phase 7 — Email**

```text
Phase 7: implement email per the "Email" section: EmailTransport interface with SMTP (Nodemailer) and file (.eml to storage/outbox) implementations, encrypted SMTP password, Send test email, the email dialog with placeholders, email_log and document timeline, retries, the daily reminder job with pg-boss, the client reminders_enabled flag and the Send reminder button.
```

**Phase 8 — Staff augmentation extras and recurring**

```text
Phase 8: add the timesheet annexure (type or paste CSV, totals must match the line, prints as Annexure A pages), rate-card cap warnings, the 'differs from rate card' hint, and recurring schedules that create review-only drafts on the chosen day with the previous month as the period and staff-aug quantities cleared. Show waiting drafts on the dashboard.
```

**Phase 9 — Reports**

```text
Phase 9: build every report in "Reports and exports" with date presets, CSV and XLSX export (exceljs), the client statement PDF, and the Dashboard cards and lists. All INR totals must use total_inr_minor.
```

**Phase 10 — Hardening**

```text
Phase 10: complete "Security, login and backups": rate limiting and lockout, CSRF header, helmet + CSP, upload rules, activity log on every listed action with the Activity screen, encrypted backup/restore commands and the nightly job, the 48-hour backup warning, reset-password CLI, and Simple mode for screens under 768px. Then run the full acceptance checklist in the spec and report each item as pass/fail.
```

## Acceptance checklist

Version 1 is done when every item below passes on a fresh database. Unit tests cover the maths; the rest is checked end to end, with Playwright where practical and by hand otherwise.

### Billing maths

- [ ] Karnataka company → Karnataka client, ₹1,00,000 at 18%: CGST ₹9,000 + SGST ₹9,000, total ₹1,18,000, words "Rupees One Lakh Eighteen Thousand Only"
- [ ] Same company → Maharashtra client: IGST ₹18,000
- [ ] US client, 168 hrs × $45, foreign tax mode = none: total $7,560.00, no tax rows, "Export of Services" shown, INR equivalent stored
- [ ] Same with foreign tax mode = IGST: IGST shown in USD and in INR
- [ ] ₹10,001.50 total rounds to ₹10,002 with "Round off +0.50"; the USD total keeps its cents
- [ ] A document-level discount changes tax correctly (applied before tax)

### Documents

- [ ] Two invoices issued at the same moment get consecutive numbers with no duplicate
- [ ] The first invoice dated 1 April gets `INV/<new FY>/0001`
- [ ] An issued invoice can't be changed through the UI, the API **or** a direct SQL `UPDATE` (the trigger rejects it)
- [ ] Editing a client after issue doesn't change the old invoice or its PDF
- [ ] The PDF matches the on-screen sheet (automated comparison passes); ₹, € and $ render correctly
- [ ] A 40-line invoice flows to page 2 with the header repeated and "Page 2 of 2"
- [ ] A quotation converts to an invoice draft with the same lines
- [ ] A credit note reduces the invoice's outstanding amount; cancel is blocked once a payment exists

### Payments

- [ ] ₹1,18,000 invoice; client pays ₹1,08,000 + TDS ₹10,000 → status Paid
- [ ] One payment settles three invoices partially and fully
- [ ] $7,560 invoice at 84.00; $7,540 credited as ₹6,35,000 after $20 charges → realised rate and FX gain/loss match the formula
- [ ] An advance recorded first, then applied to a later invoice

### Editor usability

- [ ] An invoice for an existing client with three lines can be made with the keyboard only in under 60 seconds
- [ ] A new client can be added from inside the editor without leaving it
- [ ] Autosave survives closing the tab mid-edit
- [ ] Simple mode works on a 390 px wide phone screen

### Email, automation, safety

- [ ] In file mode, "Email" writes an `.eml` with the PDF attached and the placeholders filled
- [ ] In SMTP mode, the test email arrives from the GoDaddy mailbox
- [ ] The reminder job sends exactly once for an invoice 1 day overdue, and never for a client with reminders off
- [ ] A recurring schedule creates a draft (not an issued invoice) with last month's period
- [ ] 5 wrong passwords lock login for 15 minutes; the TOTP code is required when 2FA is on
- [ ] `pnpm backup` then `pnpm restore` into an empty database brings back every document and PDF
- [ ] The server isn't reachable from another machine on the same network (bound to 127.0.0.1)

## Later: deployment and open questions

Deployment to the company's Windows server in the Netherlands is deliberately left out of v1. The code already prepares for it by binding to `127.0.0.1`, serving the built frontend from Fastify, and keeping every file path in `.env`.

### Deployment plan (for later)

- PostgreSQL installed on the server as a Windows service. The app runs as a Windows service through NSSM, so it starts at boot with nobody logged in.
- Tailscale (Standard plan) in "Run unattended" mode. `tailscale serve` publishes `127.0.0.1:<port>` with HTTPS at `https://<server>.<tailnet>.ts.net`, reachable only from the founder's laptop and phone.
- Nightly encrypted backups copied off the machine, for example to cloud storage or a laptop in India.
- BitLocker on the server disk; Windows Update active hours set so restarts happen at night (Netherlands time).

### Open questions

- [ ] CA to confirm: SAC code for staff augmentation; which reimbursements can go without GST; GST treatment of advances from domestic clients
- [ ] CA to confirm: foreign invoices without LUT — charge IGST or not (sets `foreign_tax_mode`); which exchange-rate source to use
- [ ] Check the GoDaddy mailbox type: if webmail opens at outlook.office.com it is Microsoft 365, and a Microsoft Graph email transport must be added instead of SMTP
- [ ] Confirm the invoice number format (`INV/2026-27/0001` by default) before the first real invoice
- [ ] Provide the logo, signature image, bank details and default terms text for setup
- [ ] Check the GSTR-1 export columns against the current GST offline tool template with the CA
