---
title: "Application and candidate steps: epic technical design"
template: arch-epic
version: 1.0.0
status: draft
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../epic-application-and-candidate-steps.md
  - ../prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md
  - "code: origin/main 1be87ae"
---

# Application and candidate steps: epic technical design

Lean: decisions, contracts and schema. Binding spine decisions: AD-4 (one gate), AD-5 (versioned setup), AD-6 (private files), AD-7 (every message a record), AD-10 (applicants use emailed links), AD-11 (adapters), AD-12 (test data until launch check). Epic 2's AD-13 (setup definition), AD-14 (person), AD-15 (history, audit details ids only), AD-16 (files) apply unchanged.

Local decisions are numbered **AD-E4-n** so the parallel Epics 3 and 5 cannot collide with them.

## Codebase grounding (origin/main 1be87ae)

| Area | What exists | Epic 4 use |
|---|---|---|
| Access layer | `withAccess` for `UserActor`; `SystemActor` + `recordSystemEvent` | Adds `PublicActor`, `ApplicantActor` and two gates (AD-E4-1) |
| Candidates | `addCandidateTx(tx, roleId, input, {origin:"applied", actorUserId:null, allowSamePerson:true})` locks the role, links by email, refuses a second application in a role (`duplicate_application`), never updates an existing person | Intake reuses it unchanged |
| Documents | `checkDocumentFile`, `attachDocumentTx` (`uploaded_by` is already nullable), `getFileStore`, text extraction after response | Intake files go through the same checks and attach path |
| Setup | `setupDefinitionSchema` (`formatVersion: 1`, `stages`), `saveStagesTx` | Adds optional keys (AD-E4-6) |
| History | `application_history_kind` enum already has `applied` | Adds step kinds (one migration, S1) |
| Email | `src/platform/email.ts` `sendEmail` (Resend or capture) | Behind `src/comms/` (AD-E4-5) |
| Headers | Global `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`; `robots.ts` disallows all | `/jobs` pages may be indexed (PRD D7) |
| DB role | App runs as `hiring_app`; default privileges grant the four rights on new tables | New tables need no grant; tests run as `hiring_app` |
| Cron | `*/15` → `/internal/text-sweep` with a job token | Same tick also prunes intake attempts (AD-E4-4) |

## Decisions

### AD-E4-1 — Two non-staff actors, each with its own gate
- `Actor` becomes `UserActor | SystemActor | PublicActor | ApplicantActor`. `PublicActor = {kind:"public"}`; `ApplicantActor = {kind:"applicant", applicationId, linkId}`. Neither holds a permission, so `withAccess` refuses both (as for system).
- `src/access/public.ts`: `withPublicIntake(action, record, run)` runs `run` in a transaction and writes the allowed event with no user and `details.actor: "public"`. Used only for submitting an application and asking for a link again.
- `src/access/applicant.ts`: `withApplicantAccess(token, request, run)` hashes the token, loads the link (AD-E4-2) in the transaction, refuses (records `applicant_link.refused` with the rule: `unknown`, `replaced`, `expired`) or runs `run` with the actor scoped to that one application, and writes the event with `details.actor: "applicant"`, `details.linkId`. Every applicant query takes the actor's `applicationId`; none takes an id from the request (INV-8).
- Coordination: Epic 3 adds a share-link actor to the same union; whichever merges second rebases the union (one line).

### AD-E4-2 — Personal link: random token, hash stored, exchanged for a path-scoped cookie
- Table `applicant_link` (S2): `id`, `application_id`, `token_hash` (hex SHA-256, unique), `created_at`, `replaced_at` null. Several unopened links may coexist (index on `application_id`); opening one sets `replaced_at` on every other link of its application (hiring manager, 2026-12-15).
- Token: 32 random bytes, base64url. Never stored, logged, put in an audit event or a Message row.
- Valid when not replaced (no newer link of the application opened) and the application has no outcome, or `decided_at` is within 30 days.
- The email links to `GET /my/open/<token>`. The route checks the token, sets cookie `hd_applicant` (the token; `HttpOnly; Secure; SameSite=Lax; Path=/my; Max-Age=2592000`) and redirects 303 to `/my`, so the token leaves the address bar and history (E04-REQ-21). A refused token sets no cookie and redirects to `/my/expired`.
- "Email me my link again" (`POST /my/link-again`, email only) issues and emails a new link for each of that person's live applications, ending nothing until a new link is opened; the answer is identical whatever the email.
- `/my/*` responses: `Cache-Control: private, no-store`, global noindex.

### AD-E4-3 — Intake is one multipart request, checked cheapest first
- `POST /jobs/<roleId>/apply` (route handler, not a server action, so limits apply before parsing). Order: same-origin (CSRF) → `Content-Length` ≤ 31,457,280 (30 MiB) → parse → honeypot `website` empty → Turnstile (AD-E4-4) → rate limits (AD-E4-4) → Zod schema shared with the form → each file: ≤ 10,485,760 bytes, type by extension and first bytes (`checkDocumentFile`), resume and cover letter limited to PDF, `.docx`, `.doc`, `.odt` → store files → one `withPublicIntake` transaction: `addCandidateTx(origin "applied")`, `attachDocumentTx` per file (`uploadedBy: null`), `message` row queued (and in S2 the link), event `application.applied` (`roleId`, `applicationId`, `personId`, `samePerson`, `documentCount`, `elapsedBucket`).
- `duplicate_application`: delete stored files, record `application.apply_repeated` (ids only), and (from S2) replace the existing link and email it. The response is the same as success (E04-REQ-10, 11).
- Bot or rate refusal: nothing stored; record `intake.refused` with `{reason: "honeypot"|"turnstile"|"rate_ip"|"rate_email"}` and the role id; same response as success, except a Turnstile failure, which returns a retryable error (a real person can retry).
- A database failure after storage deletes the stored objects (Epic 2 rule).
- `elapsedBucket` (counter-metric): the form sends the page-load time; the server buckets the difference (`<5m`, `5-15m`, `15-30m`, `>30m`) and stores only the bucket.

### AD-E4-4 — Abuse controls: Turnstile adapter and rate limits in Postgres
- `src/platform/captcha.ts`: `verifyHuman(token, ip) → "passed" | "failed" | "skipped"`. Calls `https://challenges.cloudflare.com/turnstile/v0/siteverify` with `TURNSTILE_SECRET_KEY`; unset key → `skipped` (honeypot and rate limits still run; the launch check requires the key). Tests use a fake. Site key `TURNSTILE_SITE_KEY` is a plain var.
- Table `intake_attempt` (S1): `id`, `kind` (`apply`, `link_again`), `key_hash`, `created_at`; index (`kind`, `key_hash`, `created_at`). `key_hash` = HMAC-SHA256 with `FILE_LINK_SECRET` and prefix `intake:` of the network address (`cf-connecting-ip`) or of `lower(email)+roleId`. No address or email is stored in clear.
- Limits: per address 10 applies an hour; per email+role 3 a day; link again per address 10 an hour and per email 3 an hour. Rows older than 2 days are deleted by the cron tick.
- Why Postgres, not a Cloudflare rate-limit binding: portable (AD-11), no settings change, load is tiny.

### AD-E4-5 — Messages go through Epic 5's comms
- Epic 5 owns Message, its table (full subject and body stored, Epic 5's decision) and `src/comms/` (AD-7; BMad HQ ruling 2026-12-15). Epic 4 creates no message table and no send code of its own.
- 4.1 sends nothing; its confirmation screen says "check your email" ahead of S5.
- Link emails (4.2), step emails (4.3) and the acknowledgment (4.5) call Epic 5's send-and-record API. A story ready before Epic 5's 5.1 merges is based on 5.1's branch and says so in its PR. The API shape is agreed with the Epic 5 session directly, copying BMad HQ.
- Agreed API (Epic 5, 2026-12-15): `queueSystemMessageTx(tx, actor: SystemActor, { applicationId, kind: "acknowledgment" | "applicant_link" | "step_sent", subject, body, redact?: string[] })` → `{ messageId, send() } | null` (null: no email, nothing stored). Called inside Epic 4's transaction; `send()` after commit via `runAfterResponse`. Recipient is the application's person. Plain-text body; Comms renders HTML. Every `redact` string (the token or whole link) is stored as "[personal link]"; a redacted message is never retried from storage, so Epic 4 re-issues a link instead. Reply-To from Epic 5's `EMAIL_REPLY_TO`. Status shows in Epic 5's Messages card (`listMessages`). Step emails (4.3) are sent as a system job after the staff action's own audited transaction.
- Base: Epic 5's PR "5.1a comms foundation" (branch `claude/epic-5-comms-foundation`); until it merges, stories that send email are based on that branch.

### AD-E4-6 — Steps and form questions extend the setup definition
- `setupDefinitionSchema` keeps `formatVersion: 1` and gains optional keys (AD-13): `formQuestions`, `formAssessments`, `candidateSteps`. Missing keys read as empty.
- `formQuestions`: ≤ 10 × `{id, label ≤ 200, help ≤ 500, required}` (short text answers ≤ 2,000).
- No `formAssessments` key: the five assessments (PRD D2, hiring manager 2026-12-15) are fixed for every role and always offered on the form, all optional.
- `candidateSteps`: ≤ 10 × `{id, kind: "questionnaire"|"intro_video"|"assessments", title ≤ 80, instructions ≤ 2,000, openOnApply}`; questionnaire adds `questions` (≤ 40 × `{id, label, help, long, required}`); an assessments step asks for the same fixed five.
- `saveStagesTx` becomes `saveSetupTx(tx, roleId, definition)`: the stage editor and the step editor each send the whole definition, merged on the server from the current version so one editor never drops the other's keys. A change past Draft inserts the next version; equality is a deep compare.
- Assessment result shapes live in one Zod module `src/hiring/assessments.ts` (PRD D2), shared by form, step page and staff dialog.

### AD-E4-7 — Step state per application, submissions append-only in effect
- Table `candidate_step` (S3): `id`, `application_id`, `step_id` (from the application's own version), `kind`, `status` (`sent`, `completed`), `sent_at`, `sent_by` null, `completed_at` null; unique (`application_id`, `step_id`). A step with no row is "Not sent". `openOnApply` steps get a `sent` row in the intake transaction.
- Table `step_submission` (S3): `id`, `candidate_step_id`, `application_id`, `content` jsonb, `submitted_at`, `superseded_at` null. "Ask again" sets `superseded_at` and the step back to `sent`; nothing is deleted (E04-REQ-32). Questionnaire content copies each question's label beside its answer, so the profile reads right whatever the version.
- Table `assessment_result` (S4): `id`, `application_id`, `assessment` (key), `other_name` null, `fields` jsonb, `notes` null, `document_id` null, `source` (`form`, `step`, `staff`), `recorded_by` null (user), `recorded_at`, `superseded_at` null. A staff correction supersedes, never edits.
- Applicant writes go through `withApplicantAccess`; a completed step refuses another submission (`NotPermittedError` rule `step_completed`, recorded).

### AD-E4-8 — Public pages: own route group, phone first, indexable job pages only
- `app/(apply)/jobs`, `app/(apply)/jobs/[roleId]`, `app/(apply)/my`: own layout, no staff session, DESIGN.md tokens, sans only, single column, 16px body, ≥ 44px targets, works at 360px.
- `/jobs*` overrides the global header with `X-Robots-Tag: index, follow` and `robots.ts` allows `/jobs` only (PRD D7, pending Q7; flipping it back is one line each).
- Role columns (S1): `public_description` text null (≤ 5,000, plain text with line breaks), `takes_applications` boolean default false. Listed when `status = open and takes_applications`.

### AD-E4-9 — Permissions and audit
- New permission `candidate_step.manage` (hiring manager, admin): send, ask again, record or correct an assessment. Step setup uses `role.manage`. Interviewers read through `candidate.view`.
- Events: `application.applied`, `application.apply_repeated`, `intake.refused`, `applicant_link.issued`, `applicant_link.refused`, `applicant_page.viewed`, `candidate_step.sent`, `candidate_step.reopened`, `candidate_step.submitted`, `assessment.recorded`, `role.updated` (public fields). Details: ids, enums, counts only.
- History kinds added once in S1: `step_sent`, `step_submitted`, `step_reopened`, `assessment_recorded`, `message_failed`.

## Data and migrations

| Story | Migration (number taken at PR time, after main's last) | Expand-only? |
|---|---|---|
| S1 | `role.public_description`, `role.takes_applications`; enum values for history; table `intake_attempt` | Yes (add columns with defaults, add enum values, add tables) |
| S2 | table `applicant_link` | Yes |
| S3 | tables `candidate_step`, `step_submission` | Yes |
| S4 | table `assessment_result` | Yes |

No table here is append-only by rule (supersede is an update), so none revokes `UPDATE, DELETE`. Every table holding applicant data (`applicant_link`, `candidate_step`, `step_submission`, `assessment_result`) is E06 purge scope; `intake_attempt` holds only hashes and expires in 2 days.

## Threat model (public, unauthenticated surface)

| Threat | Control |
|---|---|
| Bot spam, mass fake applications | Turnstile, honeypot, per-address and per-email limits (AD-E4-4); nothing stored on refusal |
| Storage exhaustion via uploads | 30 MiB body cap before parsing; 10 MB per file; ≤ 2 files (S1), ≤ 7 with assessment files (S4); limits checked before storage |
| Malicious files | Type by extension and first bytes; stored privately; served only to staff by 5-minute link with `nosniff` and sandbox CSP (AD-16); never served to the public |
| CSRF on intake | Same-origin check (`src/http/same-origin.ts`) |
| Enumerating who applied | Same response for new, repeat and rate-limited submissions; link-again answers identically |
| Overwriting someone's record | Public intake never updates a person (D5) |
| Stolen or forwarded personal link | Hash only stored; replaced on "link again"; dies 30 days after decision; scoped to one application; cookie path `/my`, HttpOnly, no token in address bar after open |
| Stored XSS into staff pages | Answers and descriptions rendered as text only; video URL must be `https`, rendered as a link with `rel="noopener noreferrer"` |
| Data in logs | Only `errorFields` logged; token, email, answers never logged (`src/core/log.ts` guard) |
| Indexing | `/my` noindex and no-store; only `/jobs` indexable |

## Stack

No new dependency. Turnstile is called over `fetch`; its widget script loads from `challenges.cloudflare.com` on the apply page only.

## Person steps (for BMad HQ, when S1 merges)

1. Cloudflare dashboard → Turnstile → add widget for the preview host, mode "Managed". Then `npx wrangler secret put TURNSTILE_SECRET_KEY --env preview` and add `TURNSTILE_SITE_KEY` as a plain variable (Workers → Settings → Variables).

## Deferred to bmad-build

Page layout, field messages, the exact cron batching, file names inside modules.
