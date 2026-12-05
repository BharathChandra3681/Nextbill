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
- [ ] Phase 4 — Paper editor (drafts)
- [ ] Phase 5 — Issue, PDF, history
- [ ] Phase 6 — Payments
- [ ] Phase 7 — Email
- [ ] Phase 8 — Staff augmentation extras and recurring
- [ ] Phase 9 — Reports
- [ ] Phase 10 — Hardening
