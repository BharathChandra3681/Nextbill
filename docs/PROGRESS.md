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
- [ ] Phase 2 — Billing maths
- [ ] Phase 3 — Masters and settings
- [ ] Phase 4 — Paper editor (drafts)
- [ ] Phase 5 — Issue, PDF, history
- [ ] Phase 6 — Payments
- [ ] Phase 7 — Email
- [ ] Phase 8 — Staff augmentation extras and recurring
- [ ] Phase 9 — Reports
- [ ] Phase 10 — Hardening
