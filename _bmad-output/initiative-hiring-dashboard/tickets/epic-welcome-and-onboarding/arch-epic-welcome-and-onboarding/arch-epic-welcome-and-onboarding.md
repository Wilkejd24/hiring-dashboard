---
title: "Welcome and onboarding: epic technical design"
template: arch-epic
version: 1.0.0
status: final
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md
  - ../epic-welcome-and-onboarding.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md
  - ../../epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
---

# Welcome and onboarding: epic technical design

This is a lean design by Winston, written headless. It covers all seven stories, and goes deepest on lane O (stories 4 to 7): the tables, the new hire's sensitive details, the reminder job, and reuse of the applicant link.

- **Governing spine decisions:** AD-1 (one app, modules), AD-4 (one gate), AD-6 (private files), AD-7 (every message is a record), AD-8 (retention), AD-10 (applicants use emailed links), AD-11 (portable).
- **Inherited epic decisions:** AD-E4-2 (personal link), AD-25 and AD-30 of E05 (record first, then send; personal links never stored).
- **New decisions here:** AD-E8-1 to AD-E8-8. The epic prefix avoids the number collisions between earlier epics.

## Codebase grounding

These are the facts the design relies on, read on 2026-12-15:

- **Hired is final.** Only `src/hiring/moves.ts` `setOutcome` marks an application Hired, after `assertHireSafeguardsTx` (the minors gate). Hired can't be reopened.
- **Filled close-out.** `changeRoleStatusTx` (`src/hiring/roles.ts`) needs the emailed-attachment count and one decline reason for open applications, and it revokes share links. Story 1 opens it after Hired; it does not call it with defaults.
- **Applicant link.** `applicant_link` stores only the SHA-256 of a 32-byte token. Opening it sets the path-scoped cookie `hd_applicant` (Path=/my, 30 days). `linkState` uses `applicantLinkAlive` (`src/hiring/model.ts`): a decided application's link lives 30 days after `decided_at`.
- **Retention.** One clock in `src/hiring/retention.ts`. The purge deletes the rows in `APPLICATION_ROWS` (`src/hiring/purge.ts`). A guard test fails when a table that references `application` is missing from that list.
- **Cron.** `worker.ts` maps each cron string to a job (`jobForCron`) and POSTs to `/internal/<job>` with a 60-second job token (`src/core/job-token.ts`, `jobs = ["text_sweep", "purge"]`). `wrangler.jsonc` lists the crons for production and preview separately.
- **Messages.** Send-and-record lives in `src/comms/messages.ts`. System sends go through `queueSystemMessageTx`, which redacts personal links (AD-30). Message kinds are a Postgres enum.
- **Permissions.** `src/identity/permissions.ts` is the only table. Story 3 adds `onboarding.manage` to hiring manager and admin.
- **Secrets.** `FILE_LINK_SECRET` (at least 32 characters) already derives keys by HKDF with one info label per purpose (`src/core/review-session.ts`).

## Module layout

```text
src/hiring/schema.ts               + onboarding, onboarding_task, new_hire_details (S1, S4, S6)
src/hiring/onboarding-schema.ts    (optional split if schema.ts grows) onboarding_template, onboarding_template_task, company_file (S3)
src/hiring/onboarding.ts           Tx ops: start date, start onboarding (copy), task state, Ready, cancel (S1, S4)
src/hiring/onboarding-templates.ts Tx ops: templates, tasks, starter seed (S3)
src/hiring/new-hire-details.ts     Tx ops + seal/open of the details (S6, AD-E8-4)
src/hiring/onboarding-reminders.ts pure "who is due today" + Tx run (S7, AD-E8-6)
src/access/onboarding.ts           the staff gate: onboarding.manage, candidate.view (read-only)
src/access/applicant.ts            + welcome view and new-hire submissions behind the applicant cookie
app/internal/onboarding-reminders/route.ts   job-token route (S7)
```

Onboarding belongs to the Hiring module (AD-1): it hangs off `application` (D6), so there is no new module and no new top-level noun.

## Data schema

All timestamps are `timestamptz` (UTC). Calendar dates are `date` in the church's time zone, following `contacted_on` (AD-28).

```text
onboarding                                   (S1 creates; S4, S5, S7 add columns)
  id uuid pk
  application_id uuid not null unique -> application
  start_date date not null                   -- day 0 (D9)
  status text not null default 'not_started' check in ('not_started','active','cancelled')
  template_id uuid null -> onboarding_template          (S4)
  cancelled_at timestamptz null, cancelled_by uuid null -> user, cancel_reason text null  (S4)
  arrival_time time null, place text null (<=300), contact_user_id uuid null -> user,
  bring text null (<=1000), schedule jsonb not null default '[]' (<=10 {time,title}),   (S5)
  welcome_sent_at timestamptz null                                                      (S5)
  reminder_7_sent_at timestamptz null, reminder_2_sent_at timestamptz null              (S7)
  created_at, created_by, updated_at

onboarding_template                          (S3)
  id, name (1-120), retired_at null, created_at, created_by, updated_at
onboarding_template_task                     (S3)
  id, template_id -> onboarding_template, position int,
  title (1-120), details (<=2000) null,
  assignee_kind text check in ('hiring_manager','user','new_hire'), assignee_user_id uuid null -> user,
  due_day int check between -60 and 90,
  only_if_minors bool default false, only_if_ministerial bool default false,
  hire_task_kind text null check in ('acknowledge','upload','details','tick'),   -- required iff assignee_kind = 'new_hire'
  company_file_id uuid null -> company_file                                      -- required iff hire_task_kind = 'acknowledge'
company_file                                 (S3)
  id, storage_key text unique ('company-files/<id>'), file_name, media_type (document rule list),
  byte_size, created_at, created_by, removed_at null

onboarding_task                              (S4; S6 adds acknowledged_at)
  id, onboarding_id -> onboarding, copied_from uuid null -> onboarding_template_task,
  position, title, details, assignee_kind, assignee_user_id, hire_task_kind, company_file_id,
  due_date date not null,
  state text not null default 'open' check in ('open','done','skipped'),
  done_at, done_by uuid null -> user,        -- null done_by + done_at = done by the new hire
  skip_reason text null (<=500), skipped_at, skipped_by,
  acknowledged_at timestamptz null,          (S6)
  document_id uuid null -> document          (S6, the upload)
  check ((state = 'skipped') = (skip_reason is not null))

new_hire_details                             (S6, AD-E8-4)
  onboarding_id uuid pk -> onboarding
  sealed bytea not null                      -- AES-GCM ciphertext of the JSON below
  key_version smallint not null default 1
  submitted_at timestamptz not null, updated_at timestamptz not null
```

The sealed JSON holds `{preferredName, address: {line1, line2, city, region, postalCode}, emergency: {name, relationship, phone}}`, validated by one Zod schema shared with the form (D12, E08-REQ-43).

**Enums and kinds:**

- `application_history_kind` gains `start_date_set`, `start_date_changed` (S1), and `onboarding_started`, `onboarding_task_done`, `onboarding_task_skipped`, `onboarding_cancelled` (S4).
- `message_kind` gains `welcome` (S5) and `welcome_reminder` (S7).
- History rows carry ids and enums only. Task titles live on the task.

**Purge and delete (AD-E8-5):**

- `onboarding`, `onboarding_task` and `new_hire_details` join `APPLICATION_ROWS`, children first: details, then tasks, then onboarding.
- Uploaded documents already go through `application_document`.
- `company_file` is company data. The applicant purge never touches it.
- The guard test will demand all of this. Delete permanently (story 6.11) uses the same list.

## Decisions

### AD-E8-1 — Onboarding hangs off the Hired application

- **Rule:**
  - One `onboarding` row per application, created in the same transaction that marks it Hired (S1). There is no person-level or staff-member table (D1, D6).
  - A second hire of the same person, for another role, gets its own onboarding.
- **Why:** basic staff records are out of scope. Keying by application reuses every gate, export and retention path that already exists.
- **Prevents:** a shadow employee table creeping in before the hiring manager decides on staff records.

### AD-E8-2 — Start date is a church-time calendar date; due dates are stored

- **Rule:**
  - `start_date` is a `date`.
  - Starting onboarding stores each task's `due_date = start_date + due_day`, computed once.
  - Changing the start date (E08-REQ-07) shifts `due_date` by the same number of days on Open tasks only, in one transaction, with the `start_date_changed` history row.
- **Why:** stored dates make Needs-you and reminder queries plain indexed range scans, and per-person edits stay put.
- **Index:** `onboarding_task (state, due_date)`, partial `where state = 'open'`.

### AD-E8-3 — Templates are copied, never referenced, at start

- **Rule:**
  - Start onboarding (S4) copies each matching template task into `onboarding_task`, keeping `copied_from` only for traceability.
  - Matching uses the role's `works_with_minors` and `ministerial` flags at start time.
  - A later template edit or retirement never changes a copy (D8, E08-REQ-21).
- **Files:**
  - `company_file` objects live in the private `DOCUMENTS` bucket under `company-files/` (AD-6).
  - The new hire reaches one only through a welcome-view route that checks the task belongs to the cookie's application, using the same short-lived signed file link as staff documents.

### AD-E8-4 — The new hire's details are sealed in their own table

This is the only sensitive personal data in the epic: an address, plus a third party's name and phone.

- **Rule:**
  - The details live only in `new_hire_details.sealed`, as AES-256-GCM with a random 96-bit IV per write (stored as IV, then ciphertext and tag). The additional authenticated data is `onboarding_id`, so a row can't be swapped to another hire.
  - **Key:** HKDF-SHA256 from `FILE_LINK_SECRET` with info `new-hire-details-v1`, the existing pattern, so there is no new secret to manage. `key_version` allows a later rotation to a dedicated secret.
  - **Never** in `application_history`, `audit_event` details, logs, the text sweep, search, or the Messages table. Events carry `onboardingId` only.
  - **Read:** only `src/access/onboarding.ts`, for users with `onboarding.manage`, and the new hire's own welcome view, for prefilling the form. Interviewers see "Done" only (E08-REQ-44).
  - **Export:** both exports open the seal and write the details as JSON (INV-7). The export is already admin-only or hiring-manager-only and audited.
  - **Correction window:** the new hire may resubmit until `start_date + 30` (E08-REQ-42), the same lifetime as the link.
- **Why not a plain jsonb column:** the database is already encrypted at rest (INV-10). Sealing adds protection where it is cheap: in backups shared for restore tests, in ad-hoc SQL sessions, and in any future read replica or export of raw tables.
- **Why not a separate secret:** one more Worker secret to set and rotate for one small table. `key_version` keeps the door open.

### AD-E8-5 — Hired applications leave the purge clock (story 2)

- **Rule:**
  - `effectivePurgeDateSql` returns null when `application.outcome = 'hired'` and `HIRED_EXEMPT_FROM_PURGE` is true. That is one exported constant beside `RETENTION_PERIOD`, true until OQ-4 is answered (D3, D17).
  - The TypeScript clock mirrors it.
  - The Records page shows "Kept: hired (pending the employment lawyer)".
- **Never:** a per-row flag. The exemption is a rule, so turning it off later re-applies the normal clock everywhere.
- **Tests:** the existing retention tests, plus Hired cases on Filled and on Closed roles; a purge run leaves a Hired application's rows and objects.

### AD-E8-6 — Reminders run in a daily cron job, idempotent by column

- **Cron:**
  - Add `"7 14 * * *"` (14:07 UTC; 08:07 in Chicago in winter, 09:07 in summer) as `REMINDER_CRON` in `worker.ts`.
  - Add it to both `triggers.crons` lists in `wrangler.jsonc`.
  - Add job `onboarding_reminders` to `jobs` in `src/core/job-token.ts`, and the mapping to `jobForCron`.
  - `tests/integration/worker-entry.test.ts` already checks that every listed cron maps to a job.
- **Route:** `POST /internal/onboarding-reminders` (job token), the same shape as `/internal/purge`.
- **Selection:** onboardings where all of these hold:
  - `status = 'active'` and `welcome_sent_at is not null`;
  - today (church date) is `start_date - 7` with `reminder_7_sent_at is null`, or `start_date - 2` with `reminder_2_sent_at is null`;
  - an Open `new_hire` task exists with `due_date <= start_date`;
  - the application is not archived, and the person has an email.
- **Send:** for each, in its own transaction:
  1. Claim with `update onboarding set reminder_7_sent_at = now() where id = $1 and reminder_7_sent_at is null returning id`. No row returned means another run took it.
  2. Issue a fresh applicant link (AD-E8-7), and queue the message with `queueSystemMessageTx` (kind `welcome_reminder`, link redacted in the stored copy, AD-30).
  3. Commit, then send outside the transaction (AD-25).
- **Failure:** a failed send stays Failed with Try again (E05). The column is not cleared, so it never retries automatically, which matches E05's "a person retries".
- **Missed day:** if the job misses the exact day (an outage), the next run sends the 7-day reminder only while `today < start_date - 2`. The 2-day reminder is sent on `start_date - 2` or `start_date - 1`. Never on or after the start date (E08-REQ-50).
- **Staff:** no emails. Needs you reads Open staff tasks due within 7 days or overdue (D11).

### AD-E8-7 — The welcome page reuses the applicant link, with a longer life for Hired

- **Rule:**
  - "Send welcome" and each reminder call `issueLinkTx` and email `GET /my/open/<token>`, exactly as AD-E4-2. Opening still sets `hd_applicant` and ends the application's older links.
  - Liveness: `applicantLinkAlive` gains one case. When `outcome = 'hired'` and the application has an `onboarding` with `status <> 'cancelled'`, the link lives until the end of `start_date + 30` (church time), instead of `decided_at + 30` days (D13).
  - Cancelling onboarding, or archiving the person, kills the link (`linkState` returns `expired` or `archived`).
  - `/my` renders the Welcome view (E08-REQ-36) when the cookie's application is Hired with an onboarding that is not cancelled. Otherwise it renders the applicant view as today.
  - The new hire's task actions are POST routes under `/my/welcome/*`, behind the same cookie, same-origin check and `Cache-Control: private, no-store`, plus noindex (INV-3).
- **Why:** no second token system, no second cookie, and the forwarded-link rule (opening ends older links) carries over.
- **Cookie lifetime:** `Max-Age` stays 30 days. A hire told about their job 60 days ahead gets a fresh link in each reminder, and in a re-sent welcome.

### AD-E8-8 — Close this role hands off to the existing close-out

- **Rule:** the Hired action commits first: outcome, `start_date`, history, and the `onboarding` row. When "Close this role" was ticked, the client then opens the role's Filled dialog. That dialog keeps its own server action, inputs and checks (E02-REQ-49, E03-REQ-20).
- **Never:** call `changeRoleStatusTx` from the hire action with a default reason or a default attachment count.

## Audit events

Ids, enums and counts only:

| Event | When |
| --- | --- |
| `application.hired` | Unchanged; adds `startDate` |
| `onboarding.start_date_changed` | `{applicationId, daysMoved}` |
| `onboarding.template.created`, `.updated`, `.retired`, `.restored`; `onboarding.company_file.added` | Template work |
| `onboarding.started` | `{applicationId, templateId, taskCount, leftOut}` |
| `onboarding.task.updated` | `{onboardingId, taskId, change: "done"\|"skipped"\|"edited"\|"added"\|"reassigned"}` |
| `onboarding.cancelled` | Cancellation |
| `onboarding.welcome.saved`, `onboarding.welcome.sent` | Welcome details and send |
| `new_hire.welcome_viewed` | `{applicationId}`, once per cookie session |
| `new_hire.task_submitted` | `{onboardingId, taskId, kind}`, never the details |
| `onboarding.reminders.run` | `{considered, sent, failed}` |

## Logs

The `installLogGuard` rules hold: kinds and codes only. The reminder route logs `onboarding_reminders.failed` with status, like the purge.

## Test approach

- **Integration (per story):**
  - date shifting;
  - applies-if filtering;
  - copy independence from the template;
  - Ready;
  - seal and open round-trip, with a wrong-AAD refusal;
  - details never appearing in `audit_event`, history or logs (grep the captured log);
  - link liveness on Hired plus onboarding, and after cancel;
  - reminder claim idempotency when two runs race;
  - the purge guard test with the new tables;
  - retention exemption.
- **e2e:** one `onboarding.spec.ts` grows across stories 1 and 4 to 7. It covers Hired with a start date, start onboarding, send welcome (capture transport), opening the link on an iPhone viewport, acknowledge and details, and running the reminder route with a test token.

## Migrations and order

| Story | Migration | Contents |
| --- | --- | --- |
| 1 | `<n>_onboarding.sql` | `onboarding` (core columns), history kinds `start_date_set`, `start_date_changed` |
| 3 | `<n>_onboarding_templates.sql` | `company_file`, `onboarding_template`, `onboarding_template_task`; starter template seed |
| 4 | `<n>_onboarding_tasks.sql` | `onboarding_task`; `onboarding.template_id`, cancel columns; four history kinds |
| 5 | `<n>_welcome.sql` | Welcome columns on `onboarding`; `message_kind` `welcome`; "Welcome" starter message template |
| 6 | `<n>_new_hire_details.sql` | `new_hire_details`; `onboarding_task.acknowledged_at`, `document_id` |
| 7 | `<n>_welcome_reminders.sql` | Reminder columns; `message_kind` `welcome_reminder`; "Welcome reminder" template; partial index on Open tasks |

- Each migration takes the next free number at merge, and runs in CI before preview deploys (story 6.2).
- Adding values to a Postgres enum (`alter type … add value`) cannot run inside a transaction block in older Postgres. Neon runs Postgres 16, which allows it, but the new value can't be used in the same transaction. Keep the enum additions in their own statements, as migration 0012 did.

## Person steps

None. The reminder cron is code (`wrangler.jsonc`), and the details key derives from the existing `FILE_LINK_SECRET`.

## Risks

- **Third-party data kept indefinitely.** The emergency contact is someone who never applied, and the D17 exemption keeps it until the lawyer answers. This is added to OQ-4 for the lawyer: how long a staff member's emergency contact may be kept.
- **The Welcome view shares `/my` with the applicant view.** A bug in the switch could show the welcome to a candidate who is not Hired. Mitigation: the view is chosen on the server from `outcome = 'hired'` and a non-cancelled onboarding only, with an integration test for every outcome.
