# QualiFlow

Supplier Quality Management SaaS: "Simplify Quality. Strengthen Suppliers."

Phase 0 (design before code) documents, for review:

| Document | Purpose |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Product specification |
| [docs/architecture.md](docs/architecture.md) | System architecture proposal |
| [docs/schema.md](docs/schema.md) | Database schema, multi-tenancy and Row Level Security |
| [docs/journeys.md](docs/journeys.md) | User journey diagrams |
| [docs/milestones.md](docs/milestones.md) | Development milestone plan |
| [docs/risks.md](docs/risks.md) | Security and scalability risk register |
| [docs/prototype/index.html](docs/prototype/index.html) | Clickable UI/UX prototype (open in a browser) |


## Build progress

- [x] Phase 0: design (approved)
- [x] M1 Foundations: monorepo, database with tenant isolation and audit log, design system, CI
- [x] M2 Identity and organizations: sign-up, email verification, password reset, company setup, team invitations and roles
- [x] M3 Suppliers: supplier database, contacts, status changes with reasons, CSV import and export, plan limits
- [ ] M4 Incidents and attachments
- [ ] M5 SCAR workflow
- [ ] M6 Supplier portal
- [ ] M7 Notifications and reminders
- [ ] M8 Dashboard and exports
- [ ] M9 Hardening

Developers: see [docs/development.md](docs/development.md).
