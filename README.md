# Billing

Single-user GST billing for an Indian software consultancy: paper-style invoice editor, identical PDFs,
payments (TDS, foreign receipts, advances), email, recurring drafts, reports and encrypted backups.
The full specification is in [docs/SPEC.md](docs/SPEC.md); build notes are in [docs/PROGRESS.md](docs/PROGRESS.md).

## Requirements

- Node.js 24 (`nvm use`), pnpm via `corepack enable`
- PostgreSQL 16+ (Homebrew `postgresql@16`, or `docker compose -f docker-compose.dev.yml up -d`)
- `pg_dump` / `pg_restore` 16+ on PATH, or set `PG_BIN_DIR`
- Playwright Chromium for PDFs: `pnpm --filter @billing/api exec playwright install chromium`

## First run

```bash
cp .env.example .env        # fill SESSION_SECRET, ENCRYPTION_KEY, BACKUP_PASSPHRASE (openssl rand -base64 48)
pnpm install
pnpm db:migrate             # creates tables + triggers and loads currencies, services, templates
pnpm dev                    # API on 127.0.0.1:3000, app on http://localhost:5173 → setup wizard
```

## Everyday commands

| Command                        | What it does                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `pnpm dev`                     | API + web with hot reload (emails go to `apps/api/storage/outbox` while `EMAIL_MODE=file`)   |
| `pnpm build && pnpm start`     | Production: Fastify serves the built app on `HOST:PORT` (set `APP_BASE_URL` to that address) |
| `pnpm test` / `pnpm test:e2e`  | Unit + API tests (uses `billing_test`) / browser tests (uses `billing_e2e`)                  |
| `pnpm typecheck` / `pnpm lint` | Static checks                                                                                |
| `pnpm backup`                  | Encrypted backup of database + storage into `BACKUP_DIR` (also runs nightly at 02:00)        |
| `pnpm restore <file>`          | Restore a backup into an **empty** database and storage folder                               |
| `pnpm reset-password`          | Set a new login password on this machine (also clears a lockout)                             |

Test databases: `createdb billing_test` and `createdb billing_e2e` (owned by the app's database user).
