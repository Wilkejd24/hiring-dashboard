---
title: "Hiring dashboard: architecture spine"
template: arch-spine
status: final
created: "2026-12-13"
updated: "2026-12-15"
sources:
  - ../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../docs/brand/DESIGN.md
  - ../../research-applicant-tracking-system-features/research-applicant-tracking-system-features.md
---

# Hiring dashboard: architecture spine

## Table of Contents

- [Context and inherited invariants](#context-and-inherited-invariants)
- [Coupling radar](#coupling-radar)
- [Design paradigm and boundaries](#design-paradigm-and-boundaries)
- [Invariants and decisions](#invariants-and-decisions)
- [Consistency conventions](#consistency-conventions)
- [Stack](#stack)
- [Structural seed and operations](#structural-seed-and-operations)
- [Contract index](#contract-index)
- [Capability map](#capability-map)
- [Explicitly deferred decisions](#explicitly-deferred-decisions)
- [Open questions](#open-questions)

## Context and inherited invariants

This spine builds on the [hiring dashboard PRD](../prd-hiring-dashboard/prd-hiring-dashboard.md). It has no parent enterprise architecture yet. The church plans an HR program later (PRD **HR program, OQ-8**), so this spine keeps a shared core that later initiatives reuse.

**Targets every decision must clear**

| OKR | Passable | Good |
|---|---|---|
| **Acknowledged (OKR-1)** | 90% acknowledged within 1 business day | 100% |
| **Closed loop (OKR-2)** | 90% get a decision message within 5 business days | 100% |
| **No attachments (OKR-3)** | 3 or fewer documents emailed per hire | 0 |

**Rules inherited from the PRD:** shared by choice (INV-1), dead links stay dead (INV-2), hidden from outsiders (INV-3), process is clear (INV-4), nobody left hanging (INV-5), kept one year (INV-6), church owns the data (INV-7), applicant sees own only (INV-8), every access recorded (INV-9), data protected (INV-10), recoverable (INV-11).

**Shared nouns from the PRD:** Role, Applicant, Application, Document, Note, Candidate writeup, Committee feedback, Vote, Share link, Candidate step, Message.

## Coupling radar

Patterns that cross epics, taken from the PRD's `Saved for this epic` notes and rules:

| Signal | Epics | Handled by |
|---|---|---|
| Two kinds of access: staff sign-in and share links | E01, E03 | AD-2, AD-3 |
| Every read or change of applicant data is recorded | all | AD-4 |
| Per-position stages, steps and forms that change over time | E02, E04 | AD-5 |
| Resumes, assessment reports and other files | E02, E03, E04 | AD-6 |
| Messages to applicants and reviewers | E03, E04, E05 | AD-7 |
| Retention, purge and legal hold | E06, touching every record | AD-8 |
| Applicants reach their own application without an account | E04, E05 | AD-10 |

## Design paradigm and boundaries

**One web application with one database, split into modules** (a modular monolith). One person maintains it, and the load is a few hires a year. Separate services would add cost and failure points with no benefit.

| Module | Owns | Used by |
|---|---|---|
| **Core** (shared with future HR initiatives) | Person, User, Permission, Document, Audit event | All modules |
| **Identity** | Email sign-in links, user roles, share links | All modules |
| **Hiring** | Role, Application, Stage, Candidate step, Note, Candidate writeup, Committee feedback, Vote | Comms, Records |
| **Comms** | Message, Message template | Hiring |
| **Records** | Retention, purge, legal hold, export | All records |

**The applicant is a Person in Core.** A future onboarding initiative turns the same Person into an employee without copying data.

```mermaid
flowchart TD
  UI[Staff pages · Review pages · Applicant pages] --> Access[Data access layer: permission check + audit]
  Access --> Hiring
  Access --> Comms
  Access --> Records
  Hiring --> Core
  Comms --> Core
  Records --> Core
  Identity --> Core
  Access --> Identity
  Core --> DB[(Postgres)]
  Core --> Files[(Private file storage)]
  Comms --> Email[Email service]
```

Dependencies point down only. Pages never call the database directly. Every call goes through the data access layer (AD-4).

## Invariants and decisions

### AD-1 — One app, one database, modules

- **Binds:** all
- **Prevents:** a second service or a second database for one epic.
- **Rule:** Every epic adds code inside the modules above. A new module needs a spine update.
- **Why:** one maintainer, low load, and a future HR program that shares Core.

### AD-2 — Staff sign in by emailed link, Google later [ADOPTED]

- **Binds:** E01, all staff pages
- **Prevents:** passwords stored by the app, a Google Workspace registration before the church wants one, and accounts tied to one sign-in method.
- **Rule:** A staff member enters their church email address and gets a one-time sign-in link valid for 15 minutes. The app sends links only to users an admin has added. The app grants permissions by app role: admin, hiring manager, interviewer.
- **Rule:** A user account is keyed to the person's email address, so Google sign-in can be added later without new accounts.
- **Why:** the user does not want to register the app with Google for now. Google sign-in stays the long-term plan.

### AD-3 — Share links open hand-picked candidates [ADOPTED in part]

- **Binds:** E03
- **Prevents:** a link that opens more than intended, or that cannot be turned off.
- **Rule:** A share link opens only the candidates the hiring manager picked for that link, read-only. The hiring manager can add or remove candidates on a live link. The app stores only a hash of the link's random token, which travels in the URL fragment and is exchanged for a per-link signed cookie (E03 AD-26). A link stops when revoked or when its role is Filled or Closed. A viewer gives their name on first open, so the audit log can name them.
- **Why:** the user wants the link always available for the committee and consistory, and wants to pick which candidates each link shares (both adopted). Viewer name on first open, no time-based expiry, staff-recorded committee feedback: hiring manager, 2026-12-15.

### AD-4 — One gate for applicant data

- **Binds:** all
- **Prevents:** a page that reads applicant data without a permission check or an audit record (INV-1, INV-9).
- **Rule:** All reads and writes of applicant data go through the data access layer. The layer checks permission, then writes an audit event naming the actor (user, share link plus viewer name, or applicant).
- **Rule:** Audit event details hold only ids, enum values and counts, never names, reasons, note text or file names. The audit log is permanent, so applicant content in it could never be purged (INV-6, AD-8). Added 2026-12-14 from the [Epic 2 design](../tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md), AD-15.

### AD-5 — Position setup is versioned

- **Binds:** E02, E04
- **Prevents:** editing a position's form or steps and changing what past applicants answered.
- **Rule:** Each position's stages, candidate steps and form questions are saved as a versioned definition. Each application keeps the version it used for its candidate steps, form questions and answers, so nobody's past answers change.
- **Stages (amended 2026-12-22, at the hiring manager's request):** stages belong to the role. An open application can be in, and move to, the stages of the role's newest version, whichever version it used. Stage ids are stable; removing a stage that holds people moves them in the same transaction and records it in their history.

### AD-6 — Files are private

- **Binds:** E02, E03, E04
- **Prevents:** a public URL to a resume or assessment report (INV-1, INV-3).
- **Rule:** Files live in a private storage bucket. The app hands out a download link that lasts 5 minutes, and only after the permission check in AD-4.

### AD-7 — Every message is a record

- **Binds:** E03, E04, E05
- **Prevents:** messages sent outside the app that the closed-loop target cannot count (OKR-1, OKR-2).
- **Rule:** The app sends every applicant and reviewer email through the email service and records it as a Message with its status. Replies go to the hiring manager's real address.

### AD-8 — Retention runs on a schedule

- **Binds:** E06; every module that stores applicant data
- **Prevents:** records kept forever, or deleted during a dispute (INV-6).
- **Rule:** A daily job purges applicant data past its retention date unless a legal hold is set. The audit log records each purge without the purged personal data.

### AD-9 — Cloudflare now, Google Cloud later

- **Binds:** all
- **Prevents:** paying for hosting before the app works, and a rewrite when the church moves to Google Cloud.
- **Rule:** The app runs on Cloudflare Workers, with files in Cloudflare R2 and the database in Postgres on Neon's free plan (through Cloudflare Hyperdrive). The user confirmed Neon over Cloudflare D1. The planned move is to Google Cloud (Cloud Run, Cloud SQL, Cloud Storage) under the church's nonprofit account.
- **Why:** the user prefers not to pay much until the app is built and working. Postgres from the start makes the later move a database copy, not a rewrite.

### AD-11 — Portable by design

- **Binds:** all
- **Prevents:** code that works only on Cloudflare.
- **Rule:** Code reaches the database, file storage, email, OCR, the AI draft service and scheduled jobs only through the adapters in `src/platform/`. Swapping hosts changes only those adapters and their config.
- **Rule:** The OCR adapter (`src/platform/ocr.ts`) calls Google Cloud Vision for scanned PDF pages only. Added 2026-12-14 from the [Epic 2 design](../tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md), AD-19.

### AD-12 — No real applicants before the launch check

- **Binds:** all
- **Prevents:** real applicant data on free-plan services without verified backups and encryption (INV-10, INV-11).
- **Rule:** The app holds only test data until a launch check confirms encryption, daily backups and a tested restore on the hosting in use.

### AD-10 — Applicants use emailed links, not accounts

- **Binds:** E04, E05
- **Prevents:** applicants creating passwords, or seeing other applicants (INV-8).
- **Rule:** After applying, an applicant opens their own application and steps through a personal link sent by email. The link works only for that application.

## Consistency conventions

| Concern | Convention |
|---|---|
| IDs | UUID v7 for every record |
| Dates | Stored in UTC; shown in the church's time zone [ASSUMPTION: America/Chicago until confirmed] |
| Names | Code uses the PRD's shared nouns verbatim (`Role` is a job position; app permissions are "app roles") |
| Validation | One schema per input, shared by form and server (Zod) |
| Errors | Server actions return `{ ok, data }` or `{ ok: false, error: { code, message } }` |
| Audit | Event names use `noun.verb`, for example `application.viewed` and `share_link.revoked` |
| Config | Secrets only in environment variables; never in code or the repository |
| Styling | Colors, type and spacing come from [DESIGN.md](../../../docs/brand/DESIGN.md) tokens |
| Accessibility | WCAG 2.1 AA for staff, review and applicant pages |

## Stack

Versions checked on npm on 2026-12-13.

| Name | Version | Note |
|---|---|---|
| Node.js | 22 LTS | Runtime |
| Next.js | 16.5.1 | Web app, server actions, all three page groups |
| React | 19.3.1 | UI |
| TypeScript | 5.x or 7.0.2 | [ASSUMPTION: use 7.0.2 if Next.js tooling supports it at setup; otherwise the latest 5.x] |
| Tailwind CSS | 4.3.5 | Styling with DESIGN.md tokens |
| Drizzle ORM / Drizzle Kit | 0.45.4 / 0.31.11 | Database access and migrations |
| Cloudflare Workers (OpenNext adapter) | managed | Runs the Next.js app; free plan, then $5 a month |
| Neon Postgres via Cloudflare Hyperdrive | managed | Database; free plan with 1 GB per project |
| Cloudflare R2 | managed | Private file bucket |
| Auth library (Auth.js or Better Auth) | chosen at E01 | Emailed sign-in links now, Google later; must run on Cloudflare Workers |
| Resend | 6.44.0 | Sends sign-in links and applicant email |
| Zod | 4.6.7 | Input validation |
| unpdf | 3.1.0 | PDF text for search (E02); checked on npm 2026-12-14 |
| mammoth | 1.13.1 | Word `.docx` text for search (E02); checked on npm 2026-12-14 |
| Google Cloud Vision API | v1 | OCR for scanned PDF pages (E02); $0 under 1,000 pages a month; keeps no synchronous input |
| @anthropic-ai/sdk | latest at E03 S2 | Claude API for writeup drafts (E03 AD-32) |
| Vitest / Playwright | 5.1.2 / 1.66.0 | Unit tests / end-to-end tests |

## Structural seed and operations

**Environments:** production, plus a preview for every change. Preview uses separate test data, never real applicants.

**Operations envelope**

| Concern | Bound |
|---|---|
| Backups | Daily backups verified at the launch check (AD-12), plus a weekly full export the church keeps (INV-7, INV-11) |
| Availability | Business-hours use; a few hours of outage is tolerable [ASSUMPTION] |
| Cost | $0 while building (free plans) until E02's text search (story 2.5), which needs Workers Paid ($5 a month) for CPU time. About $5 a month on Cloudflare Workers Paid from then on, Google Cloud Vision $0 at this volume, plus Neon's usage-based plan if the free plan's 1 GB is outgrown. Later, Google Cloud under the nonprofit account. |
| Before release | Tests pass for permission checks, share-link expiry and audit records on every applicant read |

**Scaffold**

```text
app/
  (staff)/      signed-in staff pages
  (review)/     share-link pages for committee and consistory
  (apply)/      public application and applicant pages
src/
  core/         person, user, permission, document, audit
  identity/     sign-in, app roles, share links
  hiring/       role, application, stage, step, note, writeup, feedback, vote
  comms/        message, template, email sending
  records/      retention, purge, legal hold, export
  access/       data access layer (permission + audit)
  platform/     adapters for database, files, email and jobs (AD-11)
db/migrations/
```

**Core entities** (names and relationships only)

```mermaid
erDiagram
  PERSON ||--o{ APPLICATION : submits
  ROLE ||--o{ APPLICATION : receives
  ROLE ||--o{ ROLE_SETUP_VERSION : "versioned setup"
  APPLICATION }o--|| ROLE_SETUP_VERSION : "uses version"
  APPLICATION ||--o{ CANDIDATE_STEP : has
  APPLICATION ||--o{ NOTE : has
  APPLICATION ||--o| CANDIDATE_WRITEUP : has
  APPLICATION ||--o{ COMMITTEE_FEEDBACK : has
  APPLICATION ||--o{ VOTE : has
  PERSON ||--o{ DOCUMENT : owns
  APPLICATION ||--o{ APPLICATION_DOCUMENT : links
  APPLICATION_DOCUMENT ||--|| DOCUMENT : is
  APPLICATION ||--o{ MESSAGE : has
  SHARE_LINK }o--o{ APPLICATION : "shares picked"
  USER ||--o{ AUDIT_EVENT : acts
  SHARE_LINK ||--o{ AUDIT_EVENT : acts
```

## Contract index

| Contract | Status | Owning epic | Canonical path |
|---|---|---|---|
| Data access layer (permission and audit) | Planned | E01 | `src/access/` |
| App roles and permissions | Planned | E01 | `src/identity/` |
| Role definition format (stages, steps, form questions) | Designed ([E02 design](../tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md#story-seam-contracts), AD-13) | E02 | `src/hiring/setup-definition.ts` |
| File storage adapter and 5-minute file link | Designed (E02 design, AD-16) | E02 | `src/platform/files.ts`, `app/files/[token]/` |
| OCR adapter | Designed (E02 design, AD-19) | E02 | `src/platform/ocr.ts` |
| Share link | Designed ([E03 design](../tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md), AD-24..AD-28) | E03 | `src/access/review.ts`, `app/r/`, `app/(review)/` |
| AI writeup draft adapter | Designed (E03 design, AD-32) | E03 | `src/platform/ai.ts` |
| Message send and record | Planned | E05 | `src/comms/` |

## Capability map

| Epic | Module | Governing decisions |
|---|---|---|
| **E01 — Accounts and permissions** | Identity, Core, Access, Platform | AD-1, AD-2, AD-4, AD-9, AD-11, AD-12 |
| **E02 — Candidate profiles and notes** | Hiring, Core, Platform (files, OCR) | AD-4, AD-5, AD-6, AD-11 |
| **E03 — Committee review and decisions** | Hiring, Identity | AD-3, AD-4, AD-6, AD-7 |
| **E04 — Application and candidate steps** | Hiring, Comms | AD-5, AD-6, AD-10 |
| **E05 — Candidate messages** | Comms | AD-7, AD-10 |
| **E06 — Records and safeguards** | Records | AD-8 |

## Explicitly deferred decisions

| Deferred | Owner | Revisit when |
|---|---|---|
| Table columns and screens for each epic | Each epic's design | The epic starts |
| Assessment result fields (PRD OQ-2) | E04, with the hiring manager and Sally | Before E04 |
| Retention period and state rules (PRD OQ-4) | E06, with the church's lawyer | Before E06 |
| Auth library (Auth.js or Better Auth) | E01 | At E01 setup |
| Program-level architecture for the HR program | Winston, with John | The second initiative starts |

## Open questions

- **Move to Google Cloud:** when, and what nonprofit credits apply. The hiring manager and Winston; revisit after launch.
- **Google sign-in:** when to register the app with Google Workspace. The hiring manager decides; revisit with the move to Google Cloud.
- **Email domain:** resolved 2026-12-15. Resend has the verified sending domain `mail.ccconbell.com` (verified 2026-12-08); `EMAIL_FROM` uses an address at that domain (person step in the [Epic 5 design](../tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md)).
