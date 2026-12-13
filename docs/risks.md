# QualiFlow — Security and Scalability Risk Register

Status: approved (Phase 0, QUA-5)
Likelihood and impact: H/M/L. Every risk has a mitigation and a named automated check where possible.

## 1. Security and privacy risks

| # | Risk | L | I | Mitigation | Verified by |
|---|---|:-:|:-:|---|---|
| S1 | **Cross-tenant data leak** (a query or API route returns another organization's rows) | M | H | RLS on every tenant table with `FORCE ROW LEVEL SECURITY`; app DB role without BYPASSRLS; tenant context via `SET LOCAL` per transaction; composite FKs `(organization_id, id)`; explicit org filters in queries | `tests/isolation`: two orgs seeded, every API route and server action called as org B against org A ids, expecting 404; CI check that all tables with `organization_id` have RLS enabled |
| S2 | **Tenant context leaks across pooled connections** | L | H | Only `SET LOCAL` inside a transaction (never session-level `SET`); wrapper that refuses queries outside `withTenant()` | Unit test running two tenants concurrently on a pool of size 1 |
| S3 | **Supplier sees another supplier's or internal data** | M | H | Separate `supplier` actor kind; RLS supplier policies keyed on `app.supplier_id`; column-limited portal views; `internal_only` message and attachment visibility | Isolation tests: supplier A of org X vs supplier B of org X, and supplier A of org X vs org Y |
| S4 | **Portal magic link forwarded, leaked or brute-forced** | M | M | 256-bit random tokens stored hashed; single use; 7-day expiry; bound to contact email; must set password or re-verify email; rate-limited; revocable from SCAR page; links never contain record ids | Tests for reuse, expiry, wrong email, revoked contact |
| S5 | **Privilege escalation inside an org** (officer approves SCAR, procurement edits supplier) | M | M | Server-side permission guard on every mutation; RBAC matrix in one place; role changes audited and only by org admins | Table-driven test: every permission × every role |
| S6 | **Malicious file upload** (malware, HTML/SVG XSS, zip bombs, oversized files) | M | H | Allowlist PDF/DOCX/XLSX/JPEG/PNG by magic bytes; size limit; ClamAV scan before files can be downloaded; served from separate domain with `Content-Disposition: attachment`; presigned URLs that expire in 5 minutes; images re-encoded for previews | Upload tests with EICAR file, renamed HTML, oversize file |
| S7 | **Account takeover** (credential stuffing, weak passwords) | M | H | Memory-hard password hashing (scrypt); breached-password check (k-anonymity); login rate limiting per IP and per account; email verification; session rotation on login; optional TOTP 2FA (enforceable by org on Enterprise) | Rate-limit tests; auth e2e tests |
| S8 | **Web vulnerabilities** (XSS, CSRF, SQL injection, SSRF, open redirect) | M | H | React escaping, strict CSP, no `dangerouslySetInnerHTML` with user input; SameSite=Lax cookies + CSRF tokens for non-GET; parameterised queries only; Zod validation; no server-side fetch of user URLs | Semgrep and dependency scanning in CI; OWASP ZAP baseline against staging |
| S9 | **Audit log tampering or gaps** | L | H | Append-only grants, trigger blocking update/delete, hash chain per org, audit written in same transaction as the change | Test that update/delete on `audit_logs` fails; test every domain mutation writes an audit row |
| S10 | **Subscription limits bypassed** | M | M | Limits read from `subscription_plans` and enforced in domain guard within the same transaction as the insert (count + insert under lock) | Test: 11th supplier on Starter rejected via UI, API and CSV import |
| S11 | **Email spoofing / deliverability** (SCAR emails in spam, phishing look-alikes) | M | M | SPF, DKIM, DMARC on sending domain; consistent sender; links only to our domain; supplier education text in emails | Mail-tester check in release checklist |
| S12 | **Secrets exposure** | L | H | AWS Secrets Manager; no secrets in repo; `.env.example` only; secret scanning in CI | gitleaks in CI |
| S13 | **Stripe webhook forgery / billing desync** | L | M | Signature verification; idempotent handlers; nightly reconciliation job | Webhook tests with invalid signatures |
| S14 | **Platform admin abuse** | L | H | Platform admin actions use a separate audited path; read access to customer data requires a time-limited, logged "support access" grant approved by the org admin | Audit review; test that admin cannot read org data without a grant |
| S15 | **GDPR non-compliance** (no deletion, over-retention, no DPA) | M | H | Data export, user and org deletion workflows; configurable retention with anonymisation; DPA and sub-processor list; EU region for EU customers; records of processing | Deletion e2e test; legal review before launch |
| S16 | **Region-specific law** (KSA PDPL data localisation, UAE PDPL, UK GDPR) | M | M | Region-per-org architecture; legal review before selling in KSA; do not promise in-kingdom hosting until a `me-central` or in-KSA deployment exists | Sales checklist |
| S17 | **AI features making quality decisions** (Phase 3) | L | H | AI outputs stored as suggestions; acceptance by a human with the right permission is required and audited | Phase 3 tests |

## 2. Reliability and data risks

| # | Risk | L | I | Mitigation | Verified by |
|---|---|:-:|:-:|---|---|
| R1 | **Data loss** | L | H | RDS automated backups with PITR (35 days), daily snapshot copied to a second region, S3 versioning; restore drill monthly | `backup-verify` job restores to scratch DB and runs row-count checks |
| R2 | **Reminder job fails silently → missed deadlines** | M | H | Jobs in Postgres (pg-boss) with retries; dead-letter alerts; heartbeat metric per job; dedupe keys so reruns are safe | Alert if `deadline-scan` has not completed in 30 min |
| R3 | **Duplicate or missing SCAR numbers** | L | M | Number allocation in the same transaction via row lock on `number_sequences`; unique index | Concurrency test creating 100 SCARs in parallel |
| R4 | **Fabricated or misleading metrics** (spec forbids) | M | H | Metrics computed from records only; null when data missing; "insufficient data" states in UI; inputs stored with every score | Tests on scoring with missing data; dashboard on empty org shows zeros/empty states, not samples |
| R5 | **Demo data reaching production** | L | H | Seed scripts refuse to run when `APP_ENV=production`; demo is a separate deployment and DB | CI test of the guard |
| R6 | **Time-zone errors in deadlines** (international customers) | M | M | Store instants in UTC; compute due dates in org/user time zone; tests across DST transitions and UTC+3/+4 zones | Unit tests with Berlin, New York, Dubai, Riyadh |

## 3. Scalability and performance risks

| # | Risk | L | I | Mitigation | Trigger to act |
|---|---|:-:|:-:|---|---|
| P1 | **Dashboard queries slow down as data grows** | M | M | Indexes per schema.md; monthly aggregate tables refreshed by worker; read replica | p95 dashboard > 1.5 s |
| P2 | **Noisy neighbour** (one large org's imports or exports degrade others) | M | M | Imports and exports run as background jobs with per-org concurrency limits; API rate limits per org | Job queue latency > 5 min |
| P3 | **RLS overhead** | L | M | Policies use simple equality on indexed `organization_id`; helper functions marked `STABLE`; benchmark early | Query plans reviewed in M1 |
| P4 | **Audit and notification tables grow fastest** | H | L | Monthly partitioning; archival to S3 after retention | > 50 M rows |
| P5 | **PDF rendering is CPU heavy** | M | L | Render in worker, not in web tasks; separate service later | Export job p95 > 60 s |
| P6 | **Single region outage** | L | H | Multi-AZ RDS and Fargate; documented regional recovery with cross-region snapshots (RPO 24 h, RTO 8 h for MVP; improve later) | — |

## 4. Product and delivery risks

| # | Risk | Mitigation |
|---|---|---|
| D1 | Suppliers refuse to use yet another portal | Zero-friction magic link, no paid supplier seats, mobile-friendly form, allow email fallback where the customer chooses |
| D2 | Scope creep (all modules at once) | Phased plan in milestones.md; Phase 2 scope only after pilot feedback |
| D3 | Regulated customers (pharma, medical devices) expect validated systems (e.g. 21 CFR Part 11, EU GMP Annex 11) | Audit trail and e-signature-ready design now; formal validation package (IQ/OQ/PQ templates) as an Enterprise offering later; do not claim compliance before it exists |
| D4 | Pricing too low for enterprise support costs or too high for small firms | Pilot pricing validation; prices stored in DB and changeable without deploys |
