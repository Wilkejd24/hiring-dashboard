---
title: "Candidate messages: epic technical design"
template: arch-epic
version: 1.0.0
status: final
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../prd-epic-candidate-messages/prd-epic-candidate-messages.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md
---

# Candidate messages: epic technical design

Lean design (Winston, headless). Governing spine decisions: AD-4, AD-7, AD-10, AD-11. New decisions here: AD-24 to AD-29.

## Codebase grounding

- Permission `message.send` already exists (hiring manager, admin). Viewing uses `candidate.view`.
- Email adapter `src/platform/email.ts`: Resend or capture transport (`EMAIL_TRANSPORT=capture` in tests; tests never reach Resend).
- History writer `appendHistoryTx` (AD-15); access helpers `withAccess`, `assertAccess`, `permissionFirst`, `hiringResult`.
- `hiring_app` gets `SELECT, INSERT, UPDATE, DELETE` on new tables by default privileges; `audit-permanent.test.ts` checks every table's grants.
- Lint layers: add `src/comms/**` to the "never import access" rule.

## Module layout

```text
src/comms/schema.ts        message, message_template, logged_contact (S3) tables
src/comms/fill-ins.ts      pure: allowed fill-ins, fill(), unfilled(), unknown() — client-safe
src/comms/messages.ts      Tx operations: create, mark sent/failed, list, needs-decision (S4)
src/comms/templates.ts     Tx operations: list, create, update, retire (S2)
src/comms/contacts.ts      Tx operations: log contact, last contact (S3)
src/comms/email-body.ts    plain text -> branded HTML (escaped)
src/access/messages.ts     the gate: send, retry, list, templates, contacts
src/platform/email.ts      + replyTo, idempotencyKey, returns provider id
```

Comms depends on Hiring (application, person, role, history writer) and Core; never on Access.

## Data schema

**`message`** (S1) — applicant data, purged by E06 with its application.

| Column | Type | Note |
|---|---|---|
| id | uuid v7 | also the Resend idempotency key |
| application_id | uuid → application | indexed with `created_at` |
| kind | enum `message_kind`: update, decision, acknowledgment | acknowledgment reserved for E04 |
| template_id | uuid → message_template, null | |
| to_email | text | address at send time |
| reply_to | text, null | sender's email; null for system sends (E04) |
| subject | text | 1–200 |
| body | text | 1–10,000 |
| status | enum `message_status`: sending, sent, failed | |
| provider_id | text, null | Resend id |
| failure | text, null | enum-like code: `refused`, `unreachable` |
| attempts | integer ≥ 1 | |
| sent_by | uuid → user, null | null for system sends |
| created_at, updated_at, sent_at | timestamptz | `sent_at` set only when status = sent |

Checks: `(status = 'sent') = (sent_at is not null)`; `attempts >= 1`.

**`message_template`** (S1 table + seed; S2 editing) — church content, not applicant data.

| Column | Type |
|---|---|
| id | uuid |
| name | text, unique (case-insensitive index on `lower(name)`) |
| kind | `message_kind` (update or decision; check excludes acknowledgment) |
| subject, body | text |
| retired_at | timestamptz, null |
| created_by, updated_by | uuid → user, null (null for seeds) |
| created_at, updated_at | timestamptz |

Seeded in the S1 migration with fixed ids: Application update, Next step (update); Not moving forward, Position filled, Welcome aboard (decision).

**`logged_contact`** (S3) — applicant data: id, application_id, contacted_on (date), way (enum `contact_way`: phone, outside_email, in_person, other), note (≤1,000), is_decision (bool), logged_by → user, created_at.

**History kinds:** the S1 migration adds `message_sent`, `message_failed` and `contact_logged` to `application_history_kind` at once (AD-15 precedent). History rows carry the message or contact id in `subject_id`, the kind in `to_value`, never text.

## Decisions

### AD-24 — Comms is its own module

- **Rule:** messages, templates and logged contacts live in `src/comms/`; pages reach them through `src/access/messages.ts`.
- **Why:** spine module table; E04 reuses it for the acknowledgment.

### AD-25 — Record first, send outside the transaction, then settle

- **Rule:** `sendMessage` runs three steps:
  1. `withAccess(message.send, action message.created)`: re-reads the application and person, checks the email address and fill-ins, inserts the row as `sending`. Commit.
  2. Calls `sendEmail` with `idempotencyKey = message.id`, `replyTo = sender email`. No transaction is open while the network call runs.
  3. One transaction sets `sent` (+ `provider_id`, `sent_at`) or `failed` (+ `failure`), appends history (`message_sent` / `message_failed`), and records `message.delivered` or `message.failed` with the sender as actor. This step is not permission-gated: it settles a send the actor was already allowed to start.
- **Retry:** allowed for `failed`, and for `sending` older than 10 minutes (the Worker was cut off). Same row, `attempts + 1`, same idempotency key, event `message.retried`, then step 2–3.
- **Why:** AD-7 (record before the service sees it); a Postgres transaction never waits on Resend; the idempotency key makes a retry after a lost answer safe for 24 hours.

### AD-26 — Fill-ins are filled on the server's data, shown, then sent as edited

- **Rule:** the dialog asks the server for a draft (`draftMessage`: template filled with first name, full name, role title, sender name). The person edits; the server sends exactly the submitted text after checking it has no `{…}` left (E05-REQ-04). No fill-in is resolved after the person sees the text.
- **Why:** D1 — what is previewed is what is sent.

### AD-27 — HTML is escaped text in the brand frame

- **Rule:** `email-body.ts` escapes the body, turns blank lines into paragraphs and single line breaks into `<br>`, and wraps it in the same inline-styled frame as the sign-in email (DESIGN.md colours). No markup, links or images from the body are interpreted.
- **Why:** template text is typed by staff; escaping removes injection risk in candidates' inboxes.

### AD-28 — Last contact is computed on read

- **Rule:** last contact = `greatest(application.created_at, max(message.sent_at where status = 'sent'), max(logged_contact.contacted_on))`, one grouped query per list (S3). Flag when `now - last_contact >= 14 days` in the church's time zone, for applications with no outcome in Open or On Hold roles. No stored flag, no cron.
- **Why:** 2–3 hires a year; a stored flag would need a job and could drift.

### AD-29 — Decision readout counts business days in the church's time zone

- **Rule:** "told within 5 business days" counts Monday–Friday in America/Chicago from `decided_at` to the first Sent decision message or logged decision. No holiday calendar. Withdrew is excluded (D9).
- **Why:** OKR-2's wording; holidays are noise at this volume.

## Audit events

`message.created`, `message.delivered`, `message.failed`, `message.retried`, `message.drafted` (S1); `message_template.created`, `message_template.updated`, `message_template.retired`, `message_template.restored` (S2); `contact.logged` (S3); `message.batch_sent` (S4, counts only). Details: ids, kind, status, failure code, counts. Never addresses, subjects or bodies. Listing messages on the profile records nothing extra (`application.viewed` covers it, like documents).

## Logs

Send failures log `message.send_failed` with `errorFields(error)` and the message id only (`src/core/log.ts`). Resend's error text can include the address, so it is reduced to `refused` / `unreachable` before storing.

## Contract offered to E04 (agreed with the Epic 4 builder, 2026-12-15)

```ts
// src/comms/messages.ts, re-exported by src/access/messages.ts
queueSystemMessageTx(tx, actor: SystemActor, {
  applicationId, kind: "acknowledgment" | "applicant_link" | "step_sent",
  subject, body, redact?: string[],
}): Promise<{ messageId: string; send(): Promise<"sent" | "failed"> } | null>
```

- Runs in the caller's transaction; null (nothing stored) when the person has no email. The caller calls `send()` after commit; it settles in its own transaction (AD-25 steps 2–3).
- `message_kind` holds all five values from the first migration: update, decision, acknowledgment, applicant_link, step_sent.
- Reply-To for system sends: optional setting `EMAIL_REPLY_TO`; unset means none.

### AD-30 — Personal links are never stored in a message

- **Rule:** every `redact` string is replaced by "[personal link]" in the stored subject and body; the sent copy keeps it. The row is marked `redacted`, and a redacted message cannot be retried from its stored copy (the caller issues a new one).
- **Why:** a stored token would let anyone who reads the message table open an applicant's pages (INV-8, AD-10).

## Test approach

- Integration (as `hiring_app`): send, refuse interviewer (recorded), no email, unfilled fill-in, failed then retry, stale `sending` retry, history entries, audit details hold no text. Email via capture transport; failure via `vi.mock` of `sendEmail`.
- e2e: send from the profile with the capture transport; the message shows as Sent.
- Never real email: tests force `EMAIL_TRANSPORT=capture`.

## Migrations and order

- S1: `0012_messages` (enums, `message_template` + seed, `message`, history kinds). Expand only.
- S3: `0012_logged_contact`.
- Renumber to the next free number after merging `origin/main` before each PR (Epics 3 and 4 run in parallel).

## Person steps

- P1 (D10): check or set the `EMAIL_FROM` Worker secret to `<name>@mail.ccconbell.com` (Resend domain verified 2026-12-08). While it is Resend's test sender, sends to anyone but the account owner fail and are recorded as Failed.
