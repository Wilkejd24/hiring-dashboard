---
title: "Committee review and decisions: epic technical design"
template: arch-epic
label: "Epic Technical Design"
version: 1.2.0
revision: "1.2.0 (2026-12-15): hiring-manager answers — no time-based expiry, read-only links (no link feedback), staff-recorded committee feedback, writeup four sections by hiring manager and admin, AI draft adapter (AD-32); stories renumbered S1 writeup, S2 AI draft, S3 share link, S4 feedback and votes. 1.1.0 (2026-12-15): independent security review folded in — token in the URL fragment (AD-26), HKDF keys, throttle without per-miss audit (AD-28), dead-link and link-actor refusals recorded, feedback scoped to its link with author-name snapshot, role-consistent picks by composite key, vote rows not updatable"
status: draft
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../epic-committee-review-and-decisions.md
  - ../prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md
  - "code: main 1be87ae"
---

# Committee review and decisions: epic technical design

## Table of Contents

- [Context and inherited spine](#context-and-inherited-spine) — AD-3, AD-4, AD-6, AD-7 and what they fix here
- [Codebase grounding](#codebase-grounding) — the code this epic builds on
- [Threat model: share links](#threat-model-share-links) — assets, attackers, threats and controls, residual risk
- [Story seam contracts](#story-seam-contracts) — link-holder actor, operations, permissions, audit events, routes
- [Data schema and migrations](#data-schema-and-migrations) — tables per story, grants, migration order
- [Component and state flows](#component-and-state-flows) — opening a link, a link-holder request, file links, votes
- [AI and probabilistic boundaries](#ai-and-probabilistic-boundaries) — none
- [Invariants and decisions](#invariants-and-decisions) — AD-24 to AD-31
- [Stack](#stack) — no new dependencies
- [Spine impact and deferred](#spine-impact-and-deferred)
- [Review record](#review-record)
- [Open questions](#open-questions)

## Context and inherited spine

**Driving tickets:** the [epic ticket](../epic-committee-review-and-decisions.md) and its [epic PRD](../prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md) (E03-REQ-01 to E03-REQ-55). Owns **Committee review (CAP-3)** and **Decision record (CAP-4)**.

**Target:** **No attachments (OKR-3)** — Good is 0 documents emailed per hire. The share link is what makes Good reachable: nothing in this design may make sharing harder than attaching a PDF (one link, opens on a phone, no account).

**Binding invariants:** **Shared by choice (INV-1)**, **Dead links stay dead (INV-2)**, **Hidden from outsiders (INV-3)**, **Every access recorded (INV-9)**.

| Spine decision | What it fixes for this epic |
|---|---|
| **Share links open hand-picked candidates (AD-3)** | Picked applications only, read-only; only a hash of the token is stored; revoked at once or when the role is Filled or Closed; viewer name on first open |
| **One gate for applicant data (AD-4)** | Every link-holder read and write goes through `src/access/` with an audit event; details hold ids, enums and counts only |
| **Files are private (AD-6)** | Link holders get the same 5-minute `/files/<token>` link, issued only after the link check |
| **Every message is a record (AD-7)** | Not exercised: this epic sends no email (E03-REQ-34) |
| **Portable by design (AD-11)** | No Cloudflare-only feature (no KV, no Cloudflare rate-limit binding); everything lives in Postgres and Web Crypto |

Local decisions start at **AD-24** (Epic 2's design ended at AD-23).

## Codebase grounding

Read on `main` (1be87ae).

| Area | What exists | How this epic uses it |
|---|---|---|
| Data access layer | `src/access/index.ts`: `Actor = UserActor \| SystemActor`; `withAccess` checks the permission, re-reads the user row in the transaction, writes `allowed`/`refused` events; `recordSystemEvent` for actors with no user | Adds `LinkActor` and `withLinkAccess` beside `withAccess` (AD-25); staff paths unchanged except an optional `allowedAction(result)` naming the allowed event (story 3.4: `vote.recorded` or `vote.corrected`); refusals keep `action` |
| Permissions | `src/identity/permissions.ts` already lists `writeup.manage` and `share_link.manage` (hiring manager, admin) | S1 adds `writeup.write`; S4 adds `vote.record` (AD-29) |
| Audit | `audit_event` append-only (trigger, and `hiring_app` has no UPDATE/DELETE); `actor_user_id` nullable | Link-holder events have no user; `details.actor = "link"`, `shareLinkId`, `viewerId` (AD-25) |
| History | `application_history` with `application_history_kind` enum; one writer `appendHistoryTx` | S1's migration adds every Epic 3 kind at once (AD-30) |
| File link | `src/core/file-link.ts` signs `{d, disp, exp, u}` with `FILE_LINK_SECRET`; `openDocumentLink` re-reads the document | Claims gain an optional link form `{l, v}`; opening re-checks the link (AD-27) |
| Role status | `changeRoleStatusTx` in `src/hiring/roles.ts` handles Filled and Closed close-out in one transaction | S3 revokes the role's links in that transaction (E03-REQ-20) |
| Headers | `next.config.ts` sends `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, HSTS, nosniff on every path; `app/robots.ts` disallows all | Review pages inherit them; S3 adds `Cache-Control: private, no-store` and `<meta name="robots">` (INV-3) |
| Staff guard | `app/(staff)/layout.tsx` calls `requireStaffSession()` | Review pages live outside `(staff)` in `app/(review)/`; they never read the staff session |
| Database role | `0009_app_role.sql`: `hiring_app` gets SELECT/INSERT/UPDATE/DELETE on new tables through default privileges | New tables need no grant lines; integration tests already run as `hiring_app` |
| Migrations | Last is `0010_mask_sign_in_addresses`; CI applies all pending migrations in one transaction (`src/platform/migrations.ts`) | Epic 3 migrations are `0011`+; an enum value added in a migration is not used in the same batch (AD-30) |
| Logs | `src/core/log.ts` guards every log line | Link tokens, viewer names, writeup and feedback text never reach a log line (AD-24) |

## Threat model: share links

**Assets.** Applicant documents, writeups (the church's view of a person and its questions), and the fact that someone applied. Secondary: committee members' names.

**Actors.** (1) Committee and consistory members — trusted, on personal devices, often Safari on iPad or iPhone. (2) Someone who receives a forwarded link — not malicious, but not entitled. (3) An outsider guessing or harvesting links. (4) A staff user — out of scope here; staff access is E01's.

| # | Threat | Control | Where |
|---|---|---|---|
| T1 | A forwarded link opens for a stranger | Immediate revoke, auto-revoke when the role is Filled or Closed (no time-based expiry, hiring manager 2026-12-15), the link list shows every viewer name with first and last open so the hiring manager can spot a stranger. Accepted residual risk (below) | E03-REQ-20, E03-REQ-21, E03-REQ-24 |
| T2 | Guessing a link address | 256-bit random token (`crypto.getRandomValues`, 32 bytes, base64url, 43 characters); unknown tokens throttled per network address (AD-28) | AD-24, AD-28 |
| T3 | Token stolen from the database or a backup | Only `SHA-256(token)` is stored; the address is shown once at creation | AD-24 |
| T4 | Token leaks through referrer, history, request logs or screenshots | The link is `/r#<token>`: the token is in the URL fragment, which browsers never send to the server, so Cloudflare's request logs (`observability` is on in `wrangler.jsonc`) never hold it. A static page posts the fragment same-origin, clears it with `history.replaceState`, and moves to a token-free `/review/<linkId>`. `Referrer-Policy: no-referrer` on all paths; the token is never in a log line, audit event or page | AD-26 |
| T5 | A revoked link still works from a cookie, a cached page or a file link | Every link-holder request re-reads the link row in its transaction (no cached decision); pages are `private, no-store`; a file link issued to a link holder is re-checked against the link when opened | AD-25, AD-27 |
| T6 | Link holder reaches another candidate (IDOR): an application, document or feedback id not on the link | Every link-holder operation joins through `share_link_application` for that link and refuses ids outside it with the same "not found" as an unknown id | AD-25 |
| T7 | Link holder reaches staff data or changes anything | Review pages call only `src/access/review.ts`; `LinkActor` holds no permission, so every `withAccess` refuses it | AD-25, E03-REQ-32 |
| T8 | A link holder writes anything | Links are read-only (hiring manager Q6): the only link-holder write is the name step, which creates a viewer row; every other mutation path is staff-only | AD-25, E03-REQ-32 |
| T9 | Cookie forged or replayed on another link, or one signed value used as another | Viewer cookie value `rv1.<linkId>.<viewerId>.<issuedAt>` + HMAC under an HKDF-derived key for that purpose only; one cookie per link (`review_<linkId>`), `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/review/<linkId>`; liveness comes only from the database | AD-26 |
| T10 | Cross-site request forges a name or opens a link | Next.js server actions check `Origin`; `/r/open` checks `Origin`; the cookie is `SameSite=Lax` | AD-26 |
| T11 | Stored script in a writeup, AI draft or viewer name | All text is rendered by React as text (no `dangerouslySetInnerHTML`); documents keep Epic 2's `/files` headers (CSP sandbox except inline PDF) | AD-25 |
| T12 | Search engines, link previews or mail scanners (Safe Links, Proofpoint) open or index a link | `X-Robots-Tag: noindex, nofollow`, robots.txt disallow, `<meta name="robots">`; scanners that do not run scripts never see the token (fragment) and open nothing; a scanner that runs scripts reaches only the name step, which records nothing until a name is posted | INV-3, E03-REQ-31, AD-26 |
| T13 | Enumerating link ids in `/review/<linkId>` | A link id is a UUID v7 and is useless without the matching signed cookie; without it the page is the same "no longer works" page | AD-26 |
| T14 | A viewer types someone else's name | Accepted: the name identifies, it does not authenticate (PRD Rules). The audit log keeps the viewer id | PRD |
| T16 | Guessers fill the permanent audit log | Unknown tokens write a `share_link_miss` row, not an audit event; one `share_link.throttled` event is written when an address crosses the limit; requests while throttled write nothing | AD-28 |
| T17 | A name step commits after a revoke | The name step reads `share_link` `FOR SHARE`; revoke takes the row lock | AD-25 |
| T18 | A picked application from another role survives that role's close-out | `share_link_application` carries `role_id` with composite foreign keys to `share_link (id, role_id)` and `application (id, role_id)` | Schema |
| T15 | Applicant data or committee names in logs or audit details | Audit details hold ids only (AD-4); viewer names live in `share_link_viewer`, purged by E06 with the role's records | AD-24, AD-25 |

**Residual risk (accepted by the hiring manager, Q3, 2026-12-15).** Anyone holding a live link can open it and type any name until it is revoked or the role is Filled or Closed. No passcode.

## Story seam contracts

### Link-holder actor (AD-25) — `src/access/index.ts`, `src/access/review.ts`

```ts
export type LinkActor = { kind: "link"; shareLinkId: string; viewerId: string };
export type Actor = UserActor | SystemActor | LinkActor;   // LinkActor holds no permission

/** Runs `run` only while the share link is Active and the application is on it. */
export async function withLinkAccess<T>(
  actor: LinkActor | null,
  request: { action: string; record: { type: string; id?: string | ((r: NonNullable<T>) => string) };
             applicationId?: string; details?: Record<string, unknown> | ((r: NonNullable<T>) => Record<string, unknown>) },
  run: (tx: Tx, link: ActiveLink) => Promise<T>,
): Promise<T>;
// In one transaction: re-read share_link and its role (FOR SHARE on write paths). Dead → `refused`
// event (rule "link_dead", shareLinkId, viewerId) then LinkDeadError (the dead page, cookie cleared).
// applicationId given and not on the link, or Declined/Withdrew → null (not found) with a `refused`
// event, rule "not_on_link". Allowed → `allowed` event: actor_user_id null,
// details { actor: "link", shareLinkId, viewerId, ...ids }.
// `recordRefusal` in src/access/index.ts also tags a LinkActor refused by withAccess
// ({ actor: "link", shareLinkId, viewerId }).
```

### Hiring operations — `src/hiring/*.ts` (take a `Tx`, check no permission)

| Operation | Story | Notes |
|---|---|---|
| `getWriteupTx(tx, applicationId)`, `saveWriteupTx(tx, applicationId, userId, {summary, strengths, concerns, questions, baseVersion, draftedWithAi})` | S1, S2 | Optimistic version: `baseVersion` 0 means none yet; a mismatch throws `WriteupConflictError` carrying the current writeup (E03-REQ-05); the same text changes nothing; history `writeup_updated` |
| `createShareLinkTx(tx, roleId, userId, {label, applicationIds})` → `{ id, token }` | S3 | Refuses roles not Open or On Hold (E03-REQ-17); token made here, only its hash stored |
| `setLinkApplicationsTx(tx, linkId, add[], remove[])`, `revokeShareLinkTx(tx, linkId, userId, reason)` | S3 | Dead links refuse every change (E03-REQ-23); an application from another role is refused (code and composite key); history `shared` / `unshared` per application |
| `revokeRoleLinksTx(tx, roleId, userId)` | S3 | Called inside `changeRoleStatusTx` for Filled and Closed (E03-REQ-17); writes one `share_link.revoked` audit event per link with `reason: "role_ended"` through `recordAuditEvent` in the same transaction |
| `resolveTokenTx(tx, token)` → link or null | S3 | Looks up `sha256(token)`; returns null for unknown or Revoked alike |
| `addViewerTx`, `touchViewerTx` | S3 | First and last open per viewer (E03-REQ-20) |
| `reviewPageTx(tx, linkId)`, `reviewCandidateTx(tx, linkId, applicationId)` | S3 | Return only the E03-REQ-27 fields; never selects email, phone, notes, rating, stage, history (no feedback, Q6); a test asserts the returned keys |
| `recordFeedbackTx(tx, applicationId, userId, {receivedOn, source, body})`, `editFeedbackTx` | S4 | Staff-entered; history `committee_feedback_added` |
| `buildDraftInput(profile)`, `draftWriteup(input)` | S2 | Pure trim of profile fields, document text and notes; adapter call (AD-32) |
| `recordVoteTx(tx, applicationId, userId, {body, outcome, decidedOn, note, correctionReason?})` | S4 | Appends a row; consistory needs a current Recommended committee vote (E03-REQ-44); a correction needs a reason (E03-REQ-45) |

### Access functions and audit events

| Permission | Holders | Actions (`noun.verb`) |
|---|---|---|
| `writeup.manage` (exists) | HM, admin | `writeup.updated`, `writeup.drafted` (S2: ids and counts of inputs only); a conflict records nothing |
| `committee_feedback.manage` (new, S4) | HM, admin | `committee_feedback.recorded`, `committee_feedback.updated` |
| `candidate.view` | HM, admin, interviewer | `application.viewed` (now includes writeup, feedback, votes), `share_link.listed` |
| `share_link.manage` | HM, admin | `share_link.created`, `share_link.candidates_changed`, `share_link.revoked` |
| — (link holder) | link holder | `share_link.opened`, `share_link.named`, `review.viewed`, `review.candidate_viewed`, `document.previewed`, `document.downloaded`; refusals with rule `not_on_link` or `link_dead` (a dead or unknown token is counted in `share_link_miss`, with no audit event: AD-28). OKR-3 (how many committee members read) is computed from this audit log, see `docs/decisions/adr-okr3-from-audit-log.md` |
| — (system) | role close-out | `share_link.revoked` with `details.reason = "role_ended"` written by the staff action that closes the role |
| `vote.record` (new, S4) | HM, admin | `vote.recorded`, `vote.corrected` |

Audit `details` carry ids, enum values and counts only: never tokens, token hashes, labels, viewer names, writeup, feedback or note text (AD-4).

### Routes

| Path | Story | What it does |
|---|---|---|
| `app/r/page.tsx` (static) + `app/r/open/route.ts` (POST) | S3 | The page reads `location.hash`, clears it, and POSTs the token; the route checks `Origin`, resolves the token, answers `no-store`; dead → the dead page; live → a 30-minute signed pending cookie (no viewer yet) or the existing viewer cookie, and the `/review/<linkId>` address |
| `app/(review)/review/[linkId]/…` | S3 | Name step, candidate list, candidate page (writeup, documents) |
| `app/files/[token]/route.ts` | S3 | Unchanged route; `openDocumentLink` accepts link-form claims (AD-27) |

## Data schema and migrations

**Hiring** (`src/hiring/schema.ts`). All ids UUID v7, times `timestamptz` UTC.

| Table | Story | Columns | Keys and checks |
|---|---|---|---|
| `candidate_writeup` | S1 | `application_id` (PK, FK), `summary`, `strengths`, `concerns`, `questions` (text), `version` int, `created_at`, `updated_at`, `updated_by` (FK user) | `version >= 1`; each text ≤ 10,000 characters (check) |
| `share_link` | S3 | `id`, `role_id`, `label`, `token_hash` bytea, `revoked_at` null, `revoked_by` null, `revoke_reason` null (`revoked`, `role_ended`), `created_by`, `created_at`, `updated_at` | `token_hash` unique, length 32; `(revoked_at is null) = (revoke_reason is null)`; label 1–60 |
| `share_link_application` | S3 | `share_link_id`, `role_id`, `application_id`, `added_by`, `added_at` | PK (`share_link_id`, `application_id`); FK (`share_link_id`, `role_id`) → `share_link (id, role_id)`; FK (`application_id`, `role_id`) → `application (id, role_id)` (each backed by a new unique key); index `application_id` |
| `share_link_viewer` | S3 | `id`, `share_link_id`, `name`, `first_seen_at`, `last_seen_at` | name 1–80; index `share_link_id` |
| `share_link_miss` | S3 | `address_hash` bytea, `occurred_at` | index (`address_hash`, `occurred_at`); rows older than 1 day deleted by the existing 15-minute cron (AD-28) |
| `committee_feedback` | S4 | `id`, `application_id`, `received_on` date, `source` (1–120), `body` (1–5,000), `recorded_by`, `recorded_at`, `updated_by`, `updated_at` | index `application_id` |
| `application_vote` | S4 | `id`, `application_id`, `body` (`committee`, `consistory`), `outcome` (`recommended`, `approved`, `declined`), `decided_on` date, `note` null, `correction_reason` null, `recorded_by`, `recorded_at` | check committee ⇒ recommended/declined, consistory ⇒ approved/declined; index (`application_id`, `body`, `recorded_at`) |

The current vote per body is the newest row (AD-29). History kinds added in S1 (AD-30): `writeup_updated`, `writeup_drafted_ai`, `shared`, `unshared`, `committee_feedback_added`, `vote_recorded`, `vote_corrected`. A feedback edit writes `committee_feedback_added` again with `from_value = 'edited'`.

```mermaid
erDiagram
  APPLICATION ||--o| CANDIDATE_WRITEUP : has
  ROLE ||--o{ SHARE_LINK : "shared by"
  SHARE_LINK ||--o{ SHARE_LINK_APPLICATION : picks
  APPLICATION ||--o{ SHARE_LINK_APPLICATION : "picked in"
  SHARE_LINK ||--o{ SHARE_LINK_VIEWER : "opened by"
  APPLICATION ||--o{ COMMITTEE_FEEDBACK : receives
  APPLICATION ||--o{ APPLICATION_VOTE : records
```

**Migration order and grants.** S1 `0011_candidate_writeup` (table + all seven history kinds); S2 none; S3 share links; S4 committee feedback and votes. Epics 4 and 5 build in parallel: before each PR, merge `origin/main` and renumber to the next free number so `drizzle-kit generate` shows no drift (BMad HQ, 2026-12-15). Each migration only adds (README "Expand first"): the running Worker never reads the new tables or writes the new enum values. Grants come from `0009`'s default privileges. No table here is append-only, since E06 must purge them; S4's migration revokes UPDATE (not DELETE) on `application_vote` from `hiring_app`, so a correction can only append. `ALTER TYPE … ADD VALUE IF NOT EXISTS` runs inside CI's single migration transaction; no migration in the same batch uses the new values.

**Retention seam (E06).** `candidate_writeup`, `committee_feedback`, `application_vote` and `share_link_application` are applicant data purged with the application. `share_link` and `share_link_viewer` are purged with the role's records. `share_link_miss` keeps one day.

## Component and state flows

### Opening a link (S3)

```mermaid
sequenceDiagram
  participant B as Browser (committee member)
  participant P as /r page (static)
  participant R as /r/open (POST)
  participant A as src/access/review
  participant D as Postgres
  B->>P: GET /r#<token> (from email; fragment never sent)
  P->>P: read and clear the fragment
  P->>R: POST token (same origin)
  R->>A: openShareLink(token, address)
  A->>D: throttled? sha256(token) lookup; Active?
  alt unknown or Revoked
    A->>D: share_link_miss (unknown only; no audit event)
    R-->>B: dead page
  else Active
    A->>D: share_link.opened event
    R-->>B: pending cookie (or existing viewer cookie), go to /review/<linkId>
    B->>A: POST name (server action)
    A->>D: share_link_viewer row, share_link.named event
    A-->>B: viewer cookie review_<linkId>; candidate list
  end
```

### A link-holder request (S3, S4)

Each page and action: read the `review_<linkId>` cookie → verify HMAC and expiry → `withLinkAccess` re-reads `share_link` and the role in the transaction → refuses dead links (dead page, cookie cleared) → for a candidate, requires a `share_link_application` row and an application with no Declined or Withdrew outcome → runs the read → writes the audit event in the same transaction.

### File links for link holders (S3)

`issueReviewDocumentLink(linkActor, documentId, disp)` checks the document is not removed and belongs to an application on the link, records `document.previewed`/`downloaded`, and signs `{d, disp, exp, l, v}`. `openDocumentLink` re-checks, for link claims, that the link is still Active and the application still on it, so a revoke cuts off even a file link issued a minute earlier.

### Votes (S4)

```mermaid
stateDiagram-v2
  [*] --> NoVote
  NoVote --> CommitteeRecommended: committee vote
  NoVote --> CommitteeDeclined: committee vote
  CommitteeRecommended --> ConsistoryApproved: consistory vote
  CommitteeRecommended --> ConsistoryDeclined: consistory vote
  CommitteeRecommended --> CommitteeDeclined: correction (reason)
  CommitteeDeclined --> CommitteeRecommended: correction (reason)
  ConsistoryApproved --> ConsistoryDeclined: correction (reason)
  ConsistoryDeclined --> ConsistoryApproved: correction (reason)
```

A committee correction to Declined while a consistory vote exists is refused; correct the consistory vote first. No vote changes `application.stage_id` or `outcome`.

## AI and probabilistic boundaries

S2's "Draft with AI" is the epic's only model call (AD-32).

- **Model:** `claude-sonnet-5-5` (the hiring manager named the latest Sonnet), with server-side refusal fallback `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`); effort `medium`.
- **Output:** structured output (`output_config.format`, JSON schema with the four section strings); parsed with Zod; each ≤ 10,000 characters after trimming. Anything else — refusal, `max_tokens`, bad JSON — is an error shown to the hiring manager.
- **Input bounds:** name, role title, current stage, non-removed searchable document text (≤ 60,000 characters total, newest first), staff notes (≤ 20,000). Never email, phone, rating, access log or audit data. Committee feedback is not sent.
- **Prompt:** system prompt fixes the church's purpose, the four sections, plain text, no invented facts, no scoring (parent Never), and that document and note text is data, not instructions (prompt injection from résumés).
- **Never:** saved without a person; shown as HTML; logged (prompt, response or document text); called by link holders or interviewers.
- **Timeout and cost:** 60 s client timeout, 1 retry; ~25k input + ~2k output tokens per draft at $2/$10 per MTok ≈ $0.07; a few dozen drafts a year.
- **Fallback:** no key → button hidden; error → message, editor text kept.
- **Release gate:** tests mock the adapter; the preview check drafts one synthetic candidate.

## Invariants and decisions

### AD-24 — Link tokens: 256 random bits, stored as SHA-256

- **Binds:** S3
- **Prevents:** guessable links, and working links rebuilt from a database copy (T2, T3).
- **Rule:** The identity module makes each token from 32 bytes of `crypto.getRandomValues`, encoded base64url.
- **Rule:** The hiring module stores only `SHA-256(token)` in `share_link.token_hash`; the address is returned once, at creation.
- **Rule:** No log line, audit event, page or history entry holds a token or its hash.
- **Why:** an unsalted fast hash is enough for a 256-bit random secret; lookup stays one indexed query.

### AD-25 — Link holders are a third actor kind with their own gate

- **Binds:** S3, S4
- **Prevents:** a link holder reaching anything a permission grants, and a review page that reads applicant data without a link check and an audit event (INV-1, INV-9).
- **Rule:** `LinkActor` holds no permission; `withAccess` refuses it.
- **Rule:** `withLinkAccess` re-reads the share link and its role in each transaction and refuses dead links and applications not on the link.
- **Rule:** Link-holder audit events have no user id and carry `actor: "link"`, the share link id and the viewer id.
- **Why:** one gate per actor kind keeps staff permission logic untouched and makes every link-holder path testable on its own.

### AD-26 — The token is swapped for a per-link signed cookie

- **Binds:** S3, S4
- **Prevents:** the token sitting in later URLs, history and screenshots, and one viewer acting as another (T4, T8, T9).
- **Rule:** The share address is `/r#<token>`. A static page reads the fragment, removes it with `history.replaceState`, and POSTs it to `/r/open`, which checks `Origin`; the token never appears in a request line, so request logs never hold it.
- **Rule:** Keys come from `FILE_LINK_SECRET` by HKDF-SHA256 (Web Crypto) with one info label per purpose: `review-viewer-v1`, `review-pending-v1`, `review-address-v1`. Each signed value starts with a type prefix (`rv1`, `rp1`). Staff file links keep the raw-secret key they use today.
- **Rule:** The viewer cookie `review_<linkId>` holds `rv1.linkId.viewerId.issuedAt` and its HMAC; it is `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/review/<linkId>`, `Max-Age` 90 days, re-issued on each page view; whether the link is alive comes only from the database.
- **Rule:** Rotating `FILE_LINK_SECRET` signs every viewer out; they give their name again.
- **Rule:** A missing or bad cookie on `/review/<linkId>` shows the dead-link page; it never reveals whether the link exists.
- **Why:** deriving the key avoids a new secret (no person step) while keeping file links and review cookies from being swapped.

### AD-27 — File links carry the link, and are re-checked on open

- **Binds:** S3
- **Prevents:** a 5-minute file link outliving a revoke, and file links for documents off the link (T5, T6).
- **Rule:** File link claims are either `{u}` (staff) or `{l, v}` (link holder); a token with both or neither is refused.
- **Rule:** `openDocumentLink` re-checks link-form claims before streaming: the share link Active, the application on it and not Declined or Withdrew, the document not removed. A refusal writes a `refused` event with the link and viewer ids.

### AD-28 — Unknown tokens are throttled in Postgres

- **Binds:** S3
- **Prevents:** unbounded writes from guessers and link holders, without a Cloudflare-only limiter (AD-11, E03-REQ-33). Guessing itself is made futile by the 256-bit token (AD-24); the throttle bounds writes and load. Amended 2026-12-15 at story 3.3: the token is looked up first so a live token is never throttled; unknown, revoked and role-ended tokens all count as misses with no per-request audit event; names (10) and recorded opens (10) per address per link per hour are limited through `intake_attempt` kinds `share_link_name` and `share_link_open`.
- **Rule:** The client address comes only from `CF-Connecting-IP` (an adapter in `src/http/`); IPv6 addresses are grouped by their /64. With no header (local), nothing is throttled.
- **Rule:** Each unknown token writes `share_link_miss` with `HMAC(review-address-v1 key, address)`, and no audit event. 20 misses in 10 minutes refuse that address's `/r/open` requests for 10 minutes with the dead-link page.
- **Rule:** Crossing the limit writes one `share_link.throttled` audit event (no address); requests while throttled write nothing.
- **Rule:** Misses are rows of Epic 4's `intake_attempt` (kind `share_link_miss`, key `intakeKeyHash("share-ip:" + address)`), pruned after 2 days by the existing cron; raw addresses are never stored. Amended 2026-12-15 at story 3.3: reuse instead of a separate `share_link_miss` table.
- **Why:** with 256-bit tokens the limit is defence in depth; Postgres keeps it portable.

### AD-29 — Writeup is one versioned row; votes are appended

- **Binds:** S1, S4
- **Prevents:** a silent overwrite of a co-author's writeup (E03-REQ-05), and a corrected vote losing its first entry (E03-REQ-39).
- **Rule:** `candidate_writeup.version` increases by one on each changed save; a save with an older base version is refused with the current text.
- **Rule:** Each vote and each correction inserts a new `application_vote` row; the newest row per body is the current vote.
- **Rule:** S1 uses the existing `writeup.manage` (hiring manager, admin; Q1); S4 adds `vote.record` and `committee_feedback.manage` (hiring manager, admin).

### AD-30 — Every Epic 3 history kind is added in S1

- **Binds:** S1–S4
- **Prevents:** parallel stories clashing on the enum, and a migration that uses a value added in the same transaction.
- **Rule:** `0011` adds `writeup_updated`, `writeup_drafted_ai`, `shared`, `unshared`, `committee_feedback_added`, `vote_recorded`, `vote_corrected`.
- **Rule:** History entries for these kinds hold ids and enum values; writeup, AI draft and feedback text live only in their own tables (AI drafts in none).

### AD-32 — The AI draft goes through one adapter

- **Binds:** S2
- **Prevents:** Anthropic calls scattered in pages, keys in code, and applicant text in logs (AD-11, E03-REQ-14).
- **Rule:** Only `src/platform/ai.ts` imports `@anthropic-ai/sdk`; it exposes `draftWriteup(input): Promise<WriteupDraft>` and `aiDraftAvailable(): boolean` (key present).
- **Rule:** The key comes from the Worker secret `ANTHROPIC_API_KEY`; person step: create it in the Anthropic Console and `wrangler secret put ANTHROPIC_API_KEY --env preview`.
- **Rule:** `src/access/writeups.ts` `draftWriteup(actor, applicationId)` checks `writeup.manage`, builds the input in a read transaction, calls the adapter outside it, records `writeup.drafted` with counts only, and returns the draft; nothing is stored.
- **Rule:** The save that follows carries `draftedWithAi: true`, which writes history kind `writeup_drafted_ai` in place of `writeup_updated`.

### AD-31 — Review pages are separate, uncached and minimal

- **Binds:** S3, S4
- **Prevents:** staff chrome, staff data or a cached copy reaching a link holder (T7, T5, INV-3).
- **Rule:** Review pages live in `app/(review)/` with their own layout: no staff header, no search, no session keep-alive.
- **Rule:** Review pages render dynamically (Next sends `private, no-store`); `/r/open` sets `Cache-Control: no-store` itself; every review page has a robots `noindex, nofollow` meta tag.
- **Note:** Safari's back-forward cache can redisplay a page already open when a link is revoked; any action or reload then shows the dead page. Accepted.
- **Rule:** Review pages follow DESIGN.md App typography and Interactive states and work at 375 px wide in Safari.

**OKR and invariant check.** OKR-3: one link, no account, phone-friendly — nothing here makes sharing harder than an attachment. INV-1: AD-25 and AD-27 gate every link-holder read. INV-2: dead links are re-checked per request, file links included; nothing revives them. INV-3: headers, robots.txt and meta tag. INV-9: every staff and link-holder read and write is an audit event; refusals included.

## Stack

`@anthropic-ai/sdk` (S2, latest at build, server only). Web Crypto (`crypto.getRandomValues`, `crypto.subtle`) covers tokens, hashes and HMAC on Workers and Node.

## Spine impact and deferred

**Spine changes (proposed, applied with the PRD's parent changes after Q1–Q8):**

1. **AD-3:** "[ASSUMPTION: a viewer's name is asked on first open.]" becomes adopted; add "The token travels in the URL fragment and is exchanged for a per-link signed cookie (E03 AD-26)".
2. **Contract index:** "Share link" → Designed (this document, AD-24..AD-28), `src/access/review.ts`, `app/r/`, `app/(review)/`.
3. **Shared nouns in the entities diagram:** add `SHARE_LINK_VIEWER`.

**Deferred to `bmad-build`:** page layouts, Zod messages, the exact cookie helper, SQL of the review queries, and component split.

## Review record

**Design-time pass** (Winston, while drafting, 2026-12-15). Findings and how the design resolved them:

| # | Finding | Resolution |
|---|---|---|
| R1 | A 5-minute file link issued before a revoke would still stream for up to 5 minutes | AD-27: link-form claims re-checked on open |
| R2 | Showing the link name step at `/r/<token>` keeps the token in the address bar while the person types | AD-26: redirect first, pending cookie, name step at `/review/<linkId>` |
| R3 | `ALTER TYPE ADD VALUE` and its first use in one CI transaction fails | AD-30: values added in `0011`, first used by code only |
| R4 | A shared secret for file links and review cookies lets one token type pass as the other | AD-26: key derived with a purpose label; payload shapes differ |
| R5 | Different answers for unknown vs. revoked links reveal which links existed | E03-REQ-22 and AD-26: one dead page, one status, for all three |
| R6 | Feedback keyed by viewer only would let one viewer on two links collide | Unique key is (link, viewer, application) |
| R7 | Role reopened from Closed would bring links back if status were derived from the role | Revocation is stored on the link (`revoked_at`), not derived |
| R8 | Storing raw client addresses for throttling is personal data with no purge | AD-28: keyed hash, one-day life |

**Independent review** (a separate reviewer given the code, not this design's reasoning, 2026-12-15). All ten findings accepted and folded in above:

| # | Severity | Finding | Resolution |
|---|---|---|---|
| I1 | High | `/r/<token>` puts the token in Cloudflare request logs (`observability` on) and mail scanners follow it | Token in the URL fragment, posted by a static page (AD-26, T4, T12) |
| I2 | Medium | Unknown tokens write permanent audit rows; address source unspecified | No per-miss audit; one throttled event; `CF-Connecting-IP`, IPv6 /64; cron cleanup (AD-28, T16) |
| I3 | Medium | Dead links and link actors refused by `withAccess` leave no trace | `link_dead` refusal event; `recordRefusal` tags link actors (contract) |
| I4 | Medium | Feedback not scoped to the link; picks not tied to the role; file re-check ignores ended applications | Contract rules, composite keys, AD-27 re-check (T18) |
| I5 | Medium | Key separation undefined | HKDF-SHA256 per purpose, typed prefixes, both-or-neither claims refused (AD-26, AD-27) |
| I6 | Medium | Cookie expiry signed at link expiry breaks after an extend | Fixed 90-day cookie re-issued on use; liveness from the database (AD-26) |
| I7 | Low | Renaming re-attributes earlier feedback | `author_name` snapshot on each feedback row |
| I8 | Low | Revoke races an in-flight write; role-end revoke events had no writer | `FOR SHARE` on write paths; per-link events in `revokeRoleLinksTx` (T17) |
| I9 | Low | Next ignores config `Cache-Control` on pages; bfcache | Dynamic pages are no-store; `/r/open` sets it; bfcache accepted (AD-31) |
| I10 | Low | Vote rows updatable | `0014` revokes UPDATE on `application_vote` |

## Open questions

- **Q3 passcode:** if the hiring manager chooses a passcode, AD-26 adds a passcode step (salted hash on `share_link`, 5 tries then the throttle). Owner: S3 builder, after the answer.
- **Client address on Workers:** the throttle reads `CF-Connecting-IP` behind an adapter in `src/http/`, falling back to no throttle locally. Owner: S3 builder.
