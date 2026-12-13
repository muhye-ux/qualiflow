# QualiFlow — Development Milestone Plan

Status: proposal for board review (Phase 0, QUA-4)

Durations assume a small team (2–3 engineers plus design and QA support). Each milestone ends with a demo on the staging environment and its acceptance tests passing in CI. AC numbers refer to SPEC.md section 12.

## Phase 0 — Design before code (this stage)

| # | Deliverable | Doc | Paperclip |
|---|---|---|---|
| 0.1 | Architecture | [architecture.md](architecture.md) | QUA-1 |
| 0.2 | Schema + RLS | [schema.md](schema.md) | QUA-2 |
| 0.3 | User journeys | [journeys.md](journeys.md) | QUA-3 |
| 0.4 | Milestone plan | this file | QUA-4 |
| 0.5 | Risk register | [risks.md](risks.md) | QUA-5 |
| 0.6 | UI/UX prototype | [prototype/index.html](prototype/index.html) | QUA-6 |

**Exit:** board approves the six documents and the open decisions listed in architecture.md s.13.

## Phase 1 — MVP (about 10 weeks)

| Milestone | Weeks | Scope | Acceptance criteria | Paperclip |
|---|---|---|---|---|
| M1 Foundations | 1 | Monorepo, CI, Docker Compose (Postgres, MinIO, Mailpit), env template, migrations, RLS scaffolding + CI check that every tenant table has RLS, design-system tokens and base components | — | QUA-7 |
| M2 Identity and organizations | 2 | Sign-up, email verification, password reset, sessions, org creation with region/time zone/currency, invitations, system roles and permission guard, audit log with hash chain | AC 1, 2, 15 (partial) | QUA-8, QUA-9 |
| M3 Suppliers | 1 | Supplier CRUD, statuses with history, contacts, search/filter/sort, CSV import/export, Starter plan supplier limit enforced | AC 3, 14 (supplier limit) | QUA-10 |
| M4 Incidents and attachments | 1 | Incident form, defect categories, severity, secure uploads (type check, size limit, malware scan, presigned URLs) | AC 4 | QUA-11 |
| M5 SCAR workflow (internal) | 2 | SCAR numbering, drafts, issue, state machine, review actions, messages, immutable response rounds, audit on every transition | AC 5, 8, 15 | QUA-12 |
| M6 Supplier portal | 1.5 | Magic-link access, supplier accounts, sections A–E with 5 Whys and Fishbone, corrective action plan rows, uploads, status tracking, messaging; isolation tests across suppliers | AC 6, 7, 13 | QUA-13 |
| M7 Notifications and reminders | 1 | Email templates (EN, DE), notification rules with default offsets, deadline scan, overdue flag, escalation to owner, in-app inbox | AC 9 (SCAR actions), 10 | QUA-14 |
| M8 Dashboard and exports | 1 | KPI cards and 4 MVP charts (open vs closed SCARs, defects by category, defects by supplier, monthly defect trend), filters, XLSX/PDF export | AC 12 | QUA-15 |
| M9 Hardening | 0.5 | Full acceptance suite AC 1–10, 12, 13, 15, 16 green; mobile pass; security review; pen-test of portal; backup restore drill; demo environment with demo data | AC 13, 16 | QUA-16 |

**MVP release gate:** all MVP-applicable acceptance criteria automated and passing; no open critical/high security findings; restore from backup tested.

## Pilot — validate with real manufacturers (6–8 weeks, overlaps Phase 2 planning)

- Recruit 5–8 design partners across at least three target industries (e.g. cosmetics, food, automotive) and at least two regions (EU + US or GCC).
- Free pilot on Growth plan in exchange for a weekly 30-minute feedback call and permission to observe one real SCAR end to end.
- Success measures (taken from the pilot's own records, not estimated):
  - Time from incident to SCAR issued.
  - Supplier on-time response rate vs their previous process.
  - Share of SCARs where suppliers used the portal instead of emailing documents.
  - Weekly active internal users per pilot company.
- Output: prioritised Phase 2 backlog; go/no-go on pricing.

## Phase 2 — Commercial release (about 10–12 weeks, scope refined after pilot)

| Milestone | Scope | AC |
|---|---|---|
| C1 Organization settings and multi-facility | Facilities, departments, per-facility filters, notification rule editor, score thresholds | — |
| C2 CAPA | All CAPA sources, escalation levels, effectiveness verification, closure approval | AC 9, 10 |
| C3 Document management | Versioning, approval, expiry reminders, supplier renewal requests | — |
| C4 Supplier evaluation engine | Configurable criteria/weights, delivery data entry/import, "never score from missing data", history and trends | AC 11 |
| C5 Reporting | The 9 reports in SPEC s.6, scheduled monthly report email, printable views | AC 12 |
| C6 Billing | Stripe Checkout, Customer Portal, monthly/annual, trial, upgrades/downgrades, invoices, server-side plan limits for all limit types | AC 14 |
| C7 Platform admin | Org list, suspend/activate, plans and pricing admin, usage metrics, support requests | — |
| C8 GDPR tooling | Org data export, user deletion, org deletion with retention rules | — |

**Commercial release gate:** all 16 acceptance criteria automated and passing.

## Phase 3 — Growth (ongoing)

AI-assisted RCA and SCAR drafting (human approval always required), defect auto-classification, recurring-defect detection, public REST API with API keys (Enterprise), ERP connectors (start with CSV/SFTP, then SAP Business One, Microsoft Dynamics, Odoo), custom workflows, SSO, Arabic (RTL) and Dutch locales, GCC data region.

## Team allocation in Paperclip

| Agent | Main milestones |
|---|---|
| CTO | Reviews every milestone; owns M1 architecture decisions, RLS design, C6 billing design |
| Backend Engineer | M1, M2, M5, M7, C2, C4, C6 |
| Frontend Engineer | M3, M4, M6, M8, C3, C5 |
| UX Designer | Prototype, design system, portal usability tests during pilot |
| QA & Security Engineer | Isolation tests from M2 onward, M9, acceptance suite, security reviews |
| CEO | Pilot recruitment plan, pricing validation, Phase 2 prioritisation |
