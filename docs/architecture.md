# QualiFlow — System Architecture

Status: proposal for board review (Phase 0, QUA-1)
Source of truth for requirements: [SPEC.md](SPEC.md)

## 1. Goals that drive the design

| Driver | What it means for the architecture |
|---|---|
| Tenant isolation is critical (SPEC s.8) | Isolation is enforced in PostgreSQL with Row Level Security, not only in application code. Every tenant table carries `organization_id`. |
| Small team, MVP first (SPEC s.11, s.13) | One deployable web application (modular monolith), one database, one worker. No microservices. |
| Suppliers are external, untrusted users (SPEC s.4F) | A separate portal surface with its own session type, scoped to one supplier of one organization. |
| International customers (SPEC s.2) | UTC storage, per-user time zone and locale, per-organization currency, EU data-residency option. |
| Audit and traceability (AC 15) | Append-only audit log written in the same transaction as the change. |
| Future AI without MVP dependency (SPEC s.10) | Domain events and a suggestions table that AI features can plug into later. Nothing in the MVP calls a model. |

## 2. High-level view

```mermaid
flowchart LR
  subgraph Clients
    U[Internal users<br/>browser / mobile]
    S[Supplier users<br/>portal link]
    A[Platform admin]
  end

  subgraph App["Next.js application (Node.js, TypeScript)"]
    W[Internal app<br/>/app/*]
    P[Supplier portal<br/>/portal/*]
    AD[Platform admin<br/>/admin/*]
    API[REST API /api/v1<br/>+ server actions]
    D[Domain modules<br/>suppliers, incidents, scar,<br/>capa, docs, scoring, billing]
  end

  subgraph Data
    PG[(PostgreSQL 16<br/>RLS on every tenant table)]
    OBJ[(S3-compatible storage<br/>private bucket)]
  end

  WK[Worker<br/>pg-boss jobs:<br/>reminders, escalation,<br/>emails, exports, scoring]
  EM[Email provider<br/>Resend or AWS SES]
  ST[Stripe Billing]

  U --> W --> D
  S --> P --> D
  A --> AD --> D
  API --> D
  D --> PG
  D -->|presigned URLs| OBJ
  D -->|enqueue| PG
  WK --> PG
  WK --> EM
  ST -->|webhooks| API
  D --> ST
```

## 3. Technology choices

| Concern | Choice | Why |
|---|---|---|
| Web framework | **Next.js (App Router), React, TypeScript** | Required by spec. One codebase for internal app, supplier portal and admin. |
| Styling and components | **Tailwind CSS + shadcn/ui-style components (Radix primitives)** in `packages/ui` | Accessible primitives, owned source, easy to match the navy/blue design system. |
| API | **REST `/api/v1`** (route handlers) for external and portal use; **server actions** for internal forms | Spec allows either. REST gives a documented surface for Enterprise API access later (OpenAPI generated from Zod schemas). |
| Validation | **Zod** shared between client and server | One schema per input; server always re-validates. |
| Database | **PostgreSQL 16** (AWS RDS) | Required. RLS, JSONB for flexible RCA data, strong constraints. |
| ORM / queries | **Drizzle ORM** + plain SQL migrations | SQL-first migrations that can declare RLS policies directly; typed queries. |
| Auth | **Better Auth (self-hosted, in our Postgres)** with email/password, email verification, password reset, sessions; SSO (SAML/OIDC) later for Enterprise | "Supabase Auth or equivalent". Keeping auth in our own database lets RLS policies join directly against membership tables, avoids a second vendor for EU residency, and keeps the supplier portal session model under our control. Supabase remains a valid alternative if the team prefers managed auth. |
| Background jobs | **pg-boss** (jobs stored in PostgreSQL) in a separate worker process | Reminders, escalation, email, exports, scoring. No extra infrastructure (no Redis) for MVP. |
| File storage | **AWS S3** (private bucket, SSE-KMS); MinIO locally | Presigned, short-lived URLs only; no public objects. |
| Email | **Resend** (or AWS SES) behind an `EmailSender` interface | React Email templates, per-locale. |
| Payments | **Stripe Billing** (Checkout + Customer Portal + webhooks) | Phase 2. Plan limits are stored in our DB and enforced server-side. |
| Charts | **Recharts** | Custom dashboards per spec. |
| Exports | **ExcelJS** for XLSX, **Playwright/Chromium HTML-to-PDF** in the worker | Exports run as jobs and land in storage. |
| Rate limiting | Postgres-backed token bucket (MVP); Redis/ElastiCache when traffic needs it | Login, portal links, API keys. |
| Observability | Structured logs (pino), OpenTelemetry traces, Sentry for errors | |
| Hosting | **AWS**: ECS Fargate (web + worker), RDS PostgreSQL Multi-AZ, S3, CloudFront, SES, Secrets Manager | Regions: `eu-central-1` (Frankfurt) for EU/UK customers, `us-east-1` for US; Middle East via `me-central-1` (UAE) when needed. Region is chosen per organization at sign-up (see s.9). |
| IaC | Terraform | Reproducible environments. |
| CI/CD | GitHub Actions: lint, typecheck, unit, integration (real Postgres), e2e (Playwright) on every PR | |

## 4. Repository layout (modular monolith)

```
qualiflow/
  apps/
    web/                 Next.js app: /app (internal), /portal (supplier), /admin (platform), /api/v1
    worker/              pg-boss job processors
  packages/
    db/                  Drizzle schema, SQL migrations, RLS policies, seed (demo only)
    domain/              Business logic per module, no framework imports
      suppliers/ incidents/ scar/ capa/ documents/ scoring/ notifications/ billing/ audit/
    auth/                Session, roles, permission checks, portal tokens
    ui/                  Design system components and tokens
    email/               Templates and sender interface
    config/              Env parsing (Zod), feature flags, plan limits
  tests/
    e2e/                 Playwright: acceptance criteria AC1–AC16
    isolation/           Cross-tenant and cross-supplier attack tests
  infra/                 Terraform
  docs/
```

Rule: `apps/*` may import `packages/*`; `packages/domain` never imports Next.js. This keeps logic testable and reusable from the worker and the API.

## 5. Request flow and tenant enforcement

Every request passes through three layers. Any one of them failing closed blocks access.

```mermaid
sequenceDiagram
  participant B as Browser
  participant M as Middleware
  participant H as Handler / server action
  participant G as Guard (domain)
  participant DB as PostgreSQL (RLS)

  B->>M: request + session cookie
  M->>M: authenticate, rate-limit, resolve org from session
  M->>H: ctx {userId, orgId, roles, kind: internal|supplier|platform}
  H->>G: can(ctx, "scar.issue", resource)?
  G-->>H: allow / deny (role + plan limits)
  H->>DB: BEGIN; SET LOCAL app.org_id, app.user_id, app.supplier_id, app.actor_kind
  H->>DB: query (no org filter needed for safety, but always added)
  DB-->>H: only rows passing RLS policies
  H->>DB: INSERT audit_log (same transaction); COMMIT
```

- The application connects as role `app_user`, which **does not own the tables and does not have `BYPASSRLS`**. Policies read `current_setting('app.org_id')`, set with `SET LOCAL` inside each transaction so a pooled connection never leaks context.
- A separate `app_admin` role (BYPASSRLS) is used only by migrations, the platform-admin module and specific worker jobs, through a distinct code path that is audited.
- Queries still include `organization_id` explicitly (defence in depth, and better plans).

## 6. Supplier portal

- A SCAR email contains a link with a **single-use, short-lived magic token** (random 256-bit, stored hashed, 7-day expiry, bound to the supplier contact's email).
- Opening it either signs the contact into an existing supplier account or invites them to set a password; the session is of kind `supplier` with `supplier_id` and `organization_id` fixed.
- RLS for supplier sessions only exposes rows where `supplier_id = app.supplier_id` **and** the record is explicitly shared (`scar_records` issued to them, their own responses, attachments they uploaded or that were shared with them). Internal notes, other suppliers, incidents' internal fields and costs are never visible.
- One person may be a contact for suppliers of several customer organizations; each is a separate scoped session, selected after login.

## 7. Background processing

| Job | Schedule | Purpose |
|---|---|---|
| `deadline-scan` | every 15 min | Find SCAR/CAPA deadlines inside reminder windows or past due; set `Overdue`; enqueue notifications (AC 10). |
| `escalation` | every 15 min | Escalate overdue CAPAs/SCARs to the next role per org rules. |
| `certificate-expiry` | daily per org time zone | Reminders for expiring documents. |
| `evaluation-due` | daily | Supplier evaluation reminders. |
| `send-email` | on demand | Render and send, with retries and idempotency key. |
| `export` | on demand | XLSX/PDF reports to storage; user gets a download link. |
| `recompute-scores` | on relevant domain events + nightly | Supplier performance scores from actual records (AC 11). |
| `backup-verify` | daily | Restore-test the latest snapshot to a scratch instance. |

Jobs are idempotent and keyed (e.g. `reminder:scar:<id>:<window>`), so a rerun never double-sends.

## 8. Audit and domain events

- Every mutating domain function writes one `audit_logs` row in the same transaction: actor, org, entity, action, before/after diff (JSONB), request id, IP, user agent.
- `audit_logs` is append-only: `app_user` has `INSERT` and `SELECT` only; a trigger rejects `UPDATE`/`DELETE`; rows carry a hash chain per organization (`prev_hash`, `hash`) so tampering is detectable.
- Domain events (`scar.issued`, `scar.response_submitted`, `incident.created`, …) are written to an outbox table and consumed by the worker for notifications and scoring. The same event stream is the hook for future AI features.

## 9. Internationalisation and data residency

- All timestamps `timestamptz` in UTC; each user has a time zone and locale; each organization has a default time zone, currency (ISO 4217) and working week.
- Deadlines are stored as instants, entered and shown in the user's time zone; "due date" fields that are calendar dates use `date` with the organization's time zone for overdue computation.
- UI strings via `next-intl`; launch locales English (US/UK) and German; Arabic (RTL) and Dutch next. Layouts use logical CSS properties so RTL works.
- Monetary impact values are stored as `numeric(14,2)` plus currency code; no FX conversion in MVP.
- **Data residency**: each organization is created in one region (EU or US at launch). The regions are separate deployments with separate databases; a small global directory maps email domain/org slug to region for login routing.

## 10. Environments

| Environment | Data | Notes |
|---|---|---|
| `local` | Docker Compose: Postgres, MinIO, Mailpit | Demo seed available via `pnpm db:seed:demo`. |
| `ci` | Ephemeral Postgres | Migrations + isolation tests on every PR. |
| `demo` | **Separate deployment and database** with realistic demo data | Spec: demo data only in a separate demo environment. Reset nightly. |
| `staging` | Empty except test orgs | Release candidate checks. |
| `production` (EU, US) | Customer data only | No seed scripts can run: the seed command refuses when `APP_ENV=production`. |

## 11. Scalability path

The MVP target is hundreds of organizations and thousands of users on one RDS instance and 2–4 Fargate tasks. The path beyond that, in order:

1. Read replica for dashboards and reports.
2. Pre-aggregated monthly metrics tables refreshed by the worker for dashboards.
3. Redis for rate limiting and caching.
4. Move heavy jobs (PDF rendering) to a dedicated worker service.
5. Partition `audit_logs` and `notifications` by month.

## 12. AI-ready extension points (Phase 3, not in MVP)

- `ai_suggestions` table (org-scoped, RLS) storing suggestion type, input reference, output, model, status `proposed|accepted|edited|dismissed`, reviewer and timestamps. Nothing becomes a quality decision without an authorized human accepting it (SPEC s.10).
- AI workers consume the same domain-event outbox.
- A provider interface in `packages/ai` so the model vendor is swappable and can be disabled per organization.

## 13. Decisions needing board confirmation

1. **Auth:** self-hosted Better Auth (recommended) vs Supabase Auth.
2. **Launch regions:** EU (Frankfurt) and US at launch; UAE/KSA region later on demand. KSA customers may require in-kingdom hosting under the PDPL; this needs legal review before selling there.
3. **Email provider:** Resend (faster to build) vs SES (cheaper at volume). Both sit behind the same interface.
