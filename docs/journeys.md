# QualiFlow — User Journeys

Status: proposal for board review (Phase 0, QUA-3)
Diagrams are Mermaid; they render on GitHub and in most Markdown viewers.

## J1. Company signs up and invites its team (AC 1, 2)

```mermaid
flowchart TD
  A[Visitor opens qualiflow.com] --> B[Start free trial]
  B --> C[Enter name, work email, password,<br/>company name, country]
  C --> D[Choose data region<br/>EU or US, defaulted from country]
  D --> E[Verification email sent]
  E --> F{Email link clicked?}
  F -- no, 24h --> E2[Reminder email] --> F
  F -- yes --> G[Organization created<br/>user becomes Org Admin<br/>trial subscription starts]
  G --> H[Setup checklist:<br/>1 add facility<br/>2 invite team<br/>3 add first supplier]
  H --> I[Invite employees:<br/>email + role per person]
  I --> J[Invitee receives email] --> K{Has QualiFlow account?}
  K -- no --> L[Set name + password] --> M[Joined org with role]
  K -- yes --> M
  M --> N[Lands on dashboard scoped to their role]
```

## J2. Quality Officer registers a supplier incident (AC 3, 4)

```mermaid
flowchart TD
  A[Defect found at goods receipt<br/>or production] --> B[Quality Officer: New incident]
  B --> C[Pick supplier<br/>search by name/number]
  C --> D[Product, batch/lot, PO,<br/>quantity affected]
  D --> E[Defect category + severity<br/>Critical / Major / Minor]
  E --> F[Description, impact,<br/>photos and documents]
  F --> G[Save → INC-2026-0042 created<br/>audit entry written]
  G --> H{Severity Critical?}
  H -- yes --> I[Quality Managers notified now]
  H -- no --> J[Appears in Open incidents]
  I --> K[Quality Manager reviews incident]
  J --> K
  K --> L{Supplier action needed?}
  L -- yes --> M[Create SCAR from incident → J3]
  L -- internal only --> N[Create CAPA → J6]
  L -- no --> O[Close incident with reason]
```

## J3. Quality Manager issues a SCAR (AC 5)

```mermaid
flowchart TD
  A[Create SCAR<br/>from incident or blank] --> B[Supplier + linked incident<br/>prefilled]
  B --> C[Problem description,<br/>required sections A–E]
  C --> D[Severity, deadlines:<br/>containment, RCA + plan,<br/>verification]
  D --> E[Attach evidence<br/>choose which files supplier sees]
  E --> F[Choose recipient contacts]
  F --> G[Save as Draft<br/>SCAR-2026-0007]
  G --> H{Supplier on plan<br/>with portal?}
  H -- no, Starter --> I[Issue by email with PDF;<br/>QM records responses manually]
  H -- yes --> J[Issue]
  J --> K[Status: Issued → Awaiting Supplier Response]
  K --> L[Email with secure link to each contact]
  K --> M[Reminder schedule created<br/>from org notification rules]
```

## J4. Supplier responds through the portal (AC 6, 7)

```mermaid
sequenceDiagram
  actor S as Supplier contact
  participant E as Email
  participant P as Supplier portal
  participant Q as QualiFlow

  Q->>E: "SCAR-2026-0007 from Acme Cosmetics – response due 20 Dec"
  E->>S: Email with secure link
  S->>P: Open link
  P->>Q: Validate single-use token (hashed, 7-day expiry)
  alt First visit
    P->>S: Set password (account tied to this email)
  else Returning
    P->>S: Sign in
  end
  P->>S: My requests: only this supplier's SCARs for this customer
  S->>P: A. Immediate correction (containment, quantities)
  S->>P: B. Root cause (statement, 5 Whys / Fishbone optional, evidence)
  S->>P: C. Corrective action plan (actions, owners, dates, evidence)
  S->>P: D. Preventive measures (recurrence, similar products)
  S->>P: E. Implementation evidence (files, photos, records)
  Note over S,P: Draft autosaves; can submit A first if org allows staged response
  S->>P: Submit
  P->>Q: Freeze response round 1, status → Supplier Response Submitted
  Q->>E: Notify SCAR owner (Quality Manager)
  S->>P: Track status, message the customer
```

## J5. Internal review loop to closure (AC 8, 9, 15)

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Issued: Issue
  Issued --> AwaitingSupplierResponse: email sent
  AwaitingSupplierResponse --> SupplierResponseSubmitted: supplier submits
  SupplierResponseSubmitted --> UnderInternalReview: QM opens review
  UnderInternalReview --> RevisionRequested: Request info / Return for revision
  RevisionRequested --> SupplierResponseSubmitted: supplier resubmits (new round)
  UnderInternalReview --> Rejected: Reject SCAR response permanently
  UnderInternalReview --> CorrectiveActionsInProgress: Accept response
  CorrectiveActionsInProgress --> PendingEffectivenessVerification: Approve implementation + schedule verification
  PendingEffectivenessVerification --> Closed: Verified effective
  PendingEffectivenessVerification --> RevisionRequested: Not effective
  Closed --> [*]
  Rejected --> [*]

  note right of AwaitingSupplierResponse
    Overdue is a flag on any open state
    when a deadline passes; it is shown
    as the "Overdue" status badge.
  end note
```

Every transition writes an audit entry (actor, time, comment, before/after). Reviewers must enter a comment for reject, request-information and return-for-revision.

## J6. CAPA lifecycle with escalation (Phase 2, AC 9, 10)

```mermaid
flowchart TD
  A[Source: incident, internal NC,<br/>customer complaint, audit,<br/>management review] --> B[Create CAPA-2026-0003]
  B --> C[Assign responsible person,<br/>department, target date]
  C --> D[Assignee notified]
  D --> E[Assignee records root cause,<br/>correction, corrective + preventive actions,<br/>evidence]
  E --> F{Target date passed<br/>and not complete?}
  F -- yes --> G[Overdue flag + email assignee]
  G --> H{Still overdue after<br/>escalation window?}
  H -- yes --> I[Escalate to department head /<br/>Quality Manager]
  F -- no --> J[Mark complete]
  J --> K[Effectiveness verification]
  K --> L{Effective?}
  L -- yes --> M[Closure approval by Quality Manager → Closed]
  L -- no --> E
```

## J7. Reminders and overdue handling (AC 10)

```mermaid
sequenceDiagram
  participant W as Worker (every 15 min)
  participant DB as Database
  participant N as Notification service
  W->>DB: Find open SCARs/CAPAs with deadline in reminder windows<br/>(org rules, e.g. −3d, −1d, +1d, +3d, +7d)
  loop each match
    W->>DB: insert notification with dedupe key (entity, window)
    alt deadline passed
      W->>DB: set is_overdue = true, audit "became overdue"
    end
    W->>N: send email (owner, assignee, supplier contacts per rule)
  end
  Note over W,N: Dedupe key prevents a reminder being sent twice for the same window
```

## J8. Certificate expiry (Module 2, 7, 8)

```mermaid
flowchart TD
  A[Document uploaded with expiry date<br/>e.g. ISO 9001 certificate] --> B[Daily job in org time zone]
  B --> C{Days to expiry in<br/>reminder list 60/30/7?}
  C -- yes --> D[Email document owner + Quality Managers]
  D --> E[Optional: request renewed certificate from supplier<br/>via portal upload link]
  E --> F[Supplier uploads new version]
  F --> G[QM approves → becomes current version,<br/>old version kept in history]
  C -- expired --> H[Status Expired; supplier flagged<br/>on dashboard and in risk report]
```

## J9. Supplier performance evaluation (Phase 2, AC 11)

```mermaid
flowchart LR
  A[Recorded data:<br/>incidents, lots received/rejected,<br/>deliveries, SCAR response times,<br/>document validity] --> B[Scoring job]
  B --> C{Enough data for<br/>each criterion?}
  C -- yes --> D[Criterion score computed<br/>inputs stored for traceability]
  C -- no --> E[Criterion marked Unavailable]
  D --> F{Available weight ≥ org minimum?}
  E --> F
  F -- yes --> G[Overall score + class<br/>Excellent / Good / Needs Improvement / Poor]
  F -- no --> H[Overall score withheld:<br/>'Insufficient data']
  G --> I[Supplier profile, ranking, trend]
  H --> I
  I --> J[Procurement + QM can add manual<br/>criteria, clearly labelled 'Manual']
```
