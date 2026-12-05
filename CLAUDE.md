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

- pnpm dev (api + web together)
- pnpm test / pnpm test:e2e / pnpm typecheck / pnpm lint
- pnpm db:migrate / pnpm db:seed
- pnpm backup / pnpm restore <file> / pnpm reset-password
