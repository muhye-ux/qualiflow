# Developer guide

## Prerequisites

- Node.js 22 or newer and pnpm 10 (`corepack enable`)
- Docker (for PostgreSQL, MinIO and Mailpit), or a local PostgreSQL 16

## First run

```bash
pnpm install
docker compose up -d          # Postgres :5432, MinIO :9000 (console :9001), Mailpit :8025
cp .env.example .env          # then set AUTH_SECRET: openssl rand -base64 32
set -a; . ./.env; set +a
pnpm db:migrate               # creates the app_user role and applies migrations
pnpm dev                      # http://localhost:3000, health check at /api/health
```

## Tests

```bash
pnpm test        # unit and database tests (needs Postgres; creates and drops a temporary database)
pnpm typecheck
pnpm --filter @qualiflow/web build && pnpm e2e   # browser tests on desktop and phone sizes
```

Database tests connect with `TEST_DATABASE_ADMIN_URL`
(default `postgres://qualiflow_admin:admin_dev_password@localhost:5432/postgres`, matching docker-compose).

## Layout

| Path | What |
|---|---|
| `apps/web` | Next.js app: internal app, supplier portal, platform admin, REST API |
| `apps/worker` | Background jobs (reminders, escalation, email, exports) — from milestone M7 |
| `packages/config` | Environment validation and the demo-data guard |
| `packages/db` | SQL migrations, Row Level Security, migration runner, `withTenant`, `writeAudit` |
| `packages/domain` | Business rules: organizations, team, permissions (and the modules to come) |
| `packages/email` | Email sending (Resend in production; SMTP, file or console in development) and templates |
| `tests/e2e` | Playwright end-to-end tests |
| `packages/ui` | Design system components and tokens |
| `docs/` | Specification, design documents and prototype |

## Rules that keep tenants isolated

1. Every table with customer data has an `organization_id` and Row Level Security (CI fails otherwise).
2. The app connects as `app_user`, which cannot bypass RLS. Migrations use the admin connection.
3. Every query runs inside `withTenant(pool, ctx, fn)`, which sets the tenant for that transaction only.
4. Every change to an important record calls `writeAudit(client, ctx, …)` in the same transaction.
5. Applied migrations are never edited; add a new numbered file instead (the runner refuses edited files).
6. No sample data in migrations or production. Demo data only via `pnpm db:seed:demo`, which refuses to run in production or staging.
