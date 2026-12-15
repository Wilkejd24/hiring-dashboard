---
title: "Committee review and decisions: epic technical design"
template: arch-epic
label: "Epic Technical Design"
version: 1.1.0
revision: "1.1.0 (2026-12-15): independent security review folded in — token in the URL fragment (AD-26), HKDF keys, throttle without per-miss audit (AD-28), dead-link and link-actor refusals recorded, feedback scoped to its link with author-name snapshot, role-consistent picks by composite key, vote rows not updatable"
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

**Driving tickets:** the [epic ticket](../epic-committee-review-and-decisions.md) and its [epic PRD](../prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md) (E03-REQ-01 to E03-REQ-52). Owns **Committee review (CAP-3)** and **Decision record (CAP-4)**.

**Target:** **No attachments (OKR-3)** — Good is 0 documents emailed per hire. The share link is what makes Good reachable: nothing in this design may make sharing harder than attaching a PDF (one link, opens on a phone, no account).

**Binding invariants:** **Shared by choice (INV-1)**, **Dead links stay dead (INV-2)**, **Hidden from outsiders (INV-3)**, **Every access recorded (INV-9)**.

| Spine decision | What it fixes for this epic |
|---|---|
| **Share links open hand-picked candidates (AD-3)** | Picked applications only, read-only plus feedback; only a hash of the token is stored; expiry; immediate revoke; viewer name on first open |
| **One gate for applicant data (AD-4)** | Every link-holder read and write goes through `src/access/` with an audit event; details hold ids, enums and counts only |
| **Files are private (AD-6)** | Link holders get the same 5-minute `/files/<token>` link, issued only after the link check |
| **Every message is a record (AD-7)** | Not exercised: this epic sends no email (E03-REQ-45) |
| **Portable by design (AD-11)** | No Cloudflare-only feature (no KV, no Cloudflare rate-limit binding); everything lives in Postgres and Web Crypto |

Local decisions start at **AD-24** (Epic 2's design ended at AD-23).

## Codebase grounding

Read on `main` (1be87ae).

| Area | What exists | How this epic uses it |
|---|---|---|
| Data access layer | `src/access/index.ts`: `Actor = UserActor \| SystemActor`; `withAccess` checks the permission, re-reads the user row in the transaction, writes `allowed`/`refused` events; `recordSystemEvent` for actors with no user | Adds `LinkActor` and `withLinkAccess` beside `withAccess` (AD-25); staff paths unchanged |
| Permissions | `src/identity/permissions.ts` already lists `writeup.manage` and `share_link.manage` (hiring manager, admin) | S1 adds `writeup.write`; S4 adds `vote.record` (AD-29) |
| Audit | `audit_event` append-only (trigger, and `hiring_app` has no UPDATE/DELETE); `actor_user_id` nullable | Link-holder events have no user; `details.actor = "link"`, `shareLinkId`, `viewerId` (AD-25) |
| History | `application_history` with `application_history_kind` enum; one writer `appendHistoryTx` | S1's migration adds every Epic 3 kind at once (AD-30) |
| File link | `src/core/file-link.ts` signs `{d, disp, exp, u}` with `FILE_LINK_SECRET`; `openDocumentLink` re-reads the document | Claims gain an optional link form `{l, v}`; opening re-checks the link (AD-27) |
| Role status | `changeRoleStatusTx` in `src/hiring/roles.ts` handles Filled and Closed close-out in one transaction | S2 revokes the role's links in that transaction (E03-REQ-17) |
| Headers | `next.config.ts` sends `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, HSTS, nosniff on every path; `app/robots.ts` disallows all | Review pages inherit them; S2 adds `Cache-Control: private, no-store` and `<meta name="robots">` (INV-3) |
| Staff guard | `app/(staff)/layout.tsx` calls `requireStaffSession()` | Review pages live outside `(staff)` in `app/(review)/`; they never read the staff session |
| Database role | `0009_app_role.sql`: `hiring_app` gets SELECT/INSERT/UPDATE/DELETE on new tables through default privileges | New tables need no grant lines; integration tests already run as `hiring_app` |
| Migrations | Last is `0010_mask_sign_in_addresses`; CI applies all pending migrations in one transaction (`src/platform/migrations.ts`) | Epic 3 migrations are `0011`+; an enum value added in a migration is not used in the same batch (AD-30) |
| Logs | `src/core/log.ts` guards every log line | Link tokens, viewer names, writeup and feedback text never reach a log line (AD-24) |

## Threat model: share links

**Assets.** Applicant documents, writeups (the church's view of a person and its questions), committee feedback, and the fact that someone applied. Secondary: committee members' names.

**Actors.** (1) Committee and consistory members — trusted, on personal devices, often Safari on iPad or iPhone. (2) Someone who receives a forwarded link — not malicious, but not entitled. (3) An outsider guessing or harvesting links. (4) A staff user — out of scope here; staff access is E01's.

| # | Threat | Control | Where |
|---|---|---|---|
| T1 | A forwarded link opens for a stranger | Short lifetime (default 30 days), immediate revoke, auto-revoke when the role ends, the link list shows every viewer name with first and last open so the hiring manager can spot a stranger. Accepted residual risk (below) | E03-REQ-14..17, E03-REQ-20 |
| T2 | Guessing a link address | 256-bit random token (`crypto.getRandomValues`, 32 bytes, base64url, 43 characters); unknown tokens throttled per network address (AD-28) | AD-24, AD-28 |
| T3 | Token stolen from the database or a backup | Only `SHA-256(token)` is stored; the address is shown once at creation | AD-24 |
| T4 | Token leaks through referrer, history, request logs or screenshots | The link is `/r#<token>`: the token is in the URL fragment, which browsers never send to the server, so Cloudflare's request logs (`observability` is on in `wrangler.jsonc`) never hold it. A static page posts the fragment same-origin, clears it with `history.replaceState`, and moves to a token-free `/review/<linkId>`. `Referrer-Policy: no-referrer` on all paths; the token is never in a log line, audit event or page | AD-26 |
| T5 | A revoked or expired link still works from a cookie, a cached page or a file link | Every link-holder request re-reads the link row in its transaction (no cached decision); pages are `private, no-store`; a file link issued to a link holder is re-checked against the link when opened | AD-25, AD-27 |
| T6 | Link holder reaches another candidate (IDOR): an application, document or feedback id not on the link | Every link-holder operation joins through `share_link_application` for that link and refuses ids outside it with the same "not found" as an unknown id | AD-25 |
| T7 | Link holder reaches staff data or changes anything else | Review pages call only `src/access/review.ts`; `LinkActor` holds no permission, so every `withAccess` refuses it; the only write is the viewer's own feedback | AD-25, E03-REQ-51 |
| T8 | One viewer edits another's feedback | Feedback belongs to a viewer id held in an HMAC-signed, HttpOnly cookie; a different viewer id is refused and recorded (AD-20 pattern) | AD-26, S3 |
| T9 | Cookie forged or replayed on another link, or one signed value used as another | Viewer cookie value `rv1.<linkId>.<viewerId>.<issuedAt>` + HMAC under an HKDF-derived key for that purpose only; one cookie per link (`review_<linkId>`), `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/review/<linkId>`; liveness comes only from the database | AD-26 |
| T10 | Cross-site request forges feedback | Next.js server actions check `Origin`; the cookie is `SameSite=Lax`; feedback is the only mutation | AD-26 |
| T11 | Stored script in feedback, writeup or a viewer name | All text is rendered by React as text (no `dangerouslySetInnerHTML`); documents keep Epic 2's `/files` headers (CSP sandbox except inline PDF) | AD-25 |
| T12 | Search engines, link previews or mail scanners (Safe Links, Proofpoint) open or index a link | `X-Robots-Tag: noindex, nofollow`, robots.txt disallow, `<meta name="robots">`; scanners that do not run scripts never see the token (fragment) and open nothing; a scanner that runs scripts reaches only the name step, which records nothing until a name is posted | INV-3, E03-REQ-27, AD-26 |
| T13 | Enumerating link ids in `/review/<linkId>` | A link id is a UUID v7 and is useless without the matching signed cookie; without it the page is the same "no longer works" page | AD-26 |
| T14 | A viewer types someone else's name | Accepted: the name identifies, it does not authenticate (PRD Rules). The audit log keeps the viewer id | PRD |
| T16 | Guessers fill the permanent audit log | Unknown tokens write a `share_link_miss` row, not an audit event; one `share_link.throttled` event is written when an address crosses the limit; requests while throttled write nothing | AD-28 |
| T17 | An in-flight feedback write commits after a revoke | Write paths read `share_link` `FOR SHARE`; revoke takes the row lock, so it waits for or blocks the write | AD-25 |
| T18 | A picked application from another role survives that role's close-out | `share_link_application` carries `role_id` with composite foreign keys to `share_link (id, role_id)` and `application (id, role_id)` | Schema |
| T15 | Applicant data or committee names in logs or audit details | Audit details hold ids only (AD-4); viewer names live in `share_link_viewer`, purged by E06 with the role's records | AD-24, AD-25 |

**Residual risk (accepted, pending Q3).** Anyone holding a live link can open it and type any name, until it expires or is revoked. A passcode was offered to the hiring manager as the alternative (Q3); if chosen, AD-26 adds a passcode step before the name step, stored as a salted hash on the link.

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
| `getWriteupTx(tx, applicationId)`, `saveWriteupTx(tx, applicationId, userId, {whatWeThink, questions, baseVersion})` | S1 | Optimistic version: `baseVersion` 0 means none yet; a mismatch throws `WriteupConflictError` carrying the current writeup (E03-REQ-05); the same text changes nothing; history `writeup_updated` |
| `createShareLinkTx(tx, roleId, userId, {label, lifetimeDays, applicationIds})` → `{ id, token }` | S2 | Refuses roles not Open or On Hold (E03-REQ-11); token made here, only its hash stored |
| `setLinkApplicationsTx(tx, linkId, add[], remove[])`, `extendShareLinkTx`, `revokeShareLinkTx(tx, linkId, userId, reason)` | S2 | Dead links refuse every change (E03-REQ-19); an application from another role is refused (code and composite key); history `shared` / `unshared` per application |
| `revokeRoleLinksTx(tx, roleId, userId)` | S2 | Called inside `changeRoleStatusTx` for Filled and Closed (E03-REQ-17); writes one `share_link.revoked` audit event per link with `reason: "role_ended"` through `recordAuditEvent` in the same transaction |
| `resolveTokenTx(tx, token)` → link or null | S2 | Looks up `sha256(token)`; returns null for unknown, Expired or Revoked alike |
| `addViewerTx`, `touchViewerTx` | S2 | First and last open per viewer (E03-REQ-20) |
| `reviewPageTx(tx, linkId)`, `reviewCandidateTx(tx, linkId, applicationId)` | S2 | Return only the E03-REQ-23 fields; never selects email, phone, notes, rating, stage, history; feedback only where `share_link_id` is this link (E03-REQ-30); a test asserts the returned keys |
| `saveFeedbackTx(tx, linkId, viewerId, applicationId, body)` | S3 | Insert or update the viewer's own row; another viewer's row cannot be addressed (key is the triple); stores the viewer's current name as `author_name` |
| `recordVoteTx(tx, applicationId, userId, {body, outcome, decidedOn, note, correctionReason?})` | S4 | Appends a row; consistory needs a current Recommended committee vote (E03-REQ-38); a correction needs a reason (E03-REQ-39) |

### Access functions and audit events

| Permission | Holders | Actions (`noun.verb`) |
|---|---|---|
| `writeup.write` (new, S1) | HM, admin, interviewer `[PENDING Q1]` | `writeup.updated`; refused save on conflict records nothing (it is not a refusal of the actor) |
| `candidate.view` | HM, admin, interviewer | `application.viewed` (now includes writeup, feedback, votes), `share_link.listed` |
| `share_link.manage` | HM, admin | `share_link.created`, `share_link.candidates_changed`, `share_link.extended`, `share_link.revoked` |
| — (link holder) | link holder | `share_link.opened`, `share_link.named`, `review.viewed`, `review.candidate_viewed`, `document.previewed`, `document.downloaded`, `feedback.created`, `feedback.updated`; refusals with rule `not_on_link` or `not_author`; `share_link.dead` with outcome `refused` and no record id when a dead or unknown token is used |
| — (system) | role close-out | `share_link.revoked` with `details.reason = "role_ended"` written by the staff action that closes the role |
| `vote.record` (new, S4) | HM, admin | `vote.recorded`, `vote.corrected` |

Audit `details` carry ids, enum values and counts only: never tokens, token hashes, labels, viewer names, writeup, feedback or note text (AD-4).

### Routes

| Path | Story | What it does |
|---|---|---|
| `app/r/page.tsx` (static) + `app/r/open/route.ts` (POST) | S2 | The page reads `location.hash`, clears it, and POSTs the token; the route checks `Origin`, resolves the token, answers `no-store`; dead → the dead page; live → a 30-minute signed pending cookie (no viewer yet) or the existing viewer cookie, and the `/review/<linkId>` address |
| `app/(review)/review/[linkId]/…` | S2, S3 | Name step, candidate list, candidate page (writeup, documents, feedback form) |
| `app/files/[token]/route.ts` | S2 | Unchanged route; `openDocumentLink` accepts link-form claims (AD-27) |

## Data schema and migrations

**Hiring** (`src/hiring/schema.ts`). All ids UUID v7, times `timestamptz` UTC.

| Table | Story | Columns | Keys and checks |
|---|---|---|---|
| `candidate_writeup` | S1 | `application_id` (PK, FK), `what_we_think` text, `questions` text, `version` int, `created_at`, `updated_at`, `updated_by` (FK user) | `version >= 1`; each text ≤ 10,000 characters (check) |
| `share_link` | S2 | `id`, `role_id`, `label`, `token_hash` bytea, `expires_at`, `revoked_at` null, `revoked_by` null, `revoke_reason` null (`revoked`, `role_ended`), `created_by`, `created_at`, `updated_at` | `token_hash` unique, length 32; `(revoked_at is null) = (revoke_reason is null)`; label 1–60 |
| `share_link_application` | S2 | `share_link_id`, `role_id`, `application_id`, `added_by`, `added_at` | PK (`share_link_id`, `application_id`); FK (`share_link_id`, `role_id`) → `share_link (id, role_id)`; FK (`application_id`, `role_id`) → `application (id, role_id)` (each backed by a new unique key); index `application_id` |
| `share_link_viewer` | S2 | `id`, `share_link_id`, `name`, `first_seen_at`, `last_seen_at` | name 1–80; index `share_link_id` |
| `share_link_miss` | S2 | `address_hash` bytea, `occurred_at` | index (`address_hash`, `occurred_at`); rows older than 1 day deleted by the existing 15-minute cron (AD-28) |
| `committee_feedback` | S3 | `id`, `application_id`, `share_link_id`, `viewer_id`, `author_name`, `body`, `created_at`, `updated_at` | unique (`share_link_id`, `viewer_id`, `application_id`); body 1–5,000 |
| `application_vote` | S4 | `id`, `application_id`, `body` (`committee`, `consistory`), `outcome` (`recommended`, `approved`, `declined`), `decided_on` date, `note` null, `correction_reason` null, `recorded_by`, `recorded_at` | check committee ⇒ recommended/declined, consistory ⇒ approved/declined; index (`application_id`, `body`, `recorded_at`) |

The current vote per body is the newest row (AD-29). History kinds added in S1 (AD-30): `writeup_updated`, `shared`, `unshared`, `feedback_added`, `feedback_edited`, `vote_recorded`, `vote_corrected`.

```mermaid
erDiagram
  APPLICATION ||--o| CANDIDATE_WRITEUP : has
  ROLE ||--o{ SHARE_LINK : "shared by"
  SHARE_LINK ||--o{ SHARE_LINK_APPLICATION : picks
  APPLICATION ||--o{ SHARE_LINK_APPLICATION : "picked in"
  SHARE_LINK ||--o{ SHARE_LINK_VIEWER : "opened by"
  SHARE_LINK_VIEWER ||--o{ COMMITTEE_FEEDBACK : writes
  APPLICATION ||--o{ COMMITTEE_FEEDBACK : receives
  APPLICATION ||--o{ APPLICATION_VOTE : records
```

**Migration order and grants.** S1 `0011_candidate_writeup` (table + all seven history kinds); S2 `0012_share_links`; S3 `0013_committee_feedback`; S4 `0014_application_votes`. If S4 is built before S3, it takes `0013` and S3 takes `0014`; whichever merges second regenerates its number (Epic 2 A6). Each migration only adds (README "Expand first"): the running Worker never reads the new tables or writes the new enum values. Grants come from `0009`'s default privileges. No table here is append-only, since E06 must purge them; `0014` revokes UPDATE (not DELETE) on `application_vote` from `hiring_app`, so a correction can only append. `ALTER TYPE … ADD VALUE IF NOT EXISTS` runs inside CI's single migration transaction; no migration in the same batch uses the new values.

**Retention seam (E06).** `candidate_writeup`, `committee_feedback`, `application_vote` and `share_link_application` are applicant data purged with the application. `share_link` and `share_link_viewer` are purged with the role's records. `share_link_miss` keeps one day.

## Component and state flows

### Opening a link (S2)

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
  alt unknown, Expired or Revoked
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

### A link-holder request (S2, S3)

Each page and action: read the `review_<linkId>` cookie → verify HMAC and expiry → `withLinkAccess` re-reads `share_link` and the role in the transaction → refuses dead links (dead page, cookie cleared) → for a candidate, requires a `share_link_application` row and an application with no Declined or Withdrew outcome → runs the read or the feedback write → writes the audit event in the same transaction.

### File links for link holders (S2)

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

None. This epic adds no model, OCR call or ranking.

## Invariants and decisions

### AD-24 — Link tokens: 256 random bits, stored as SHA-256

- **Binds:** S2
- **Prevents:** guessable links, and working links rebuilt from a database copy (T2, T3).
- **Rule:** The identity module makes each token from 32 bytes of `crypto.getRandomValues`, encoded base64url.
- **Rule:** The hiring module stores only `SHA-256(token)` in `share_link.token_hash`; the address is returned once, at creation.
- **Rule:** No log line, audit event, page or history entry holds a token or its hash.
- **Why:** an unsalted fast hash is enough for a 256-bit random secret; lookup stays one indexed query.

### AD-25 — Link holders are a third actor kind with their own gate

- **Binds:** S2, S3
- **Prevents:** a link holder reaching anything a permission grants, and a review page that reads applicant data without a link check and an audit event (INV-1, INV-9).
- **Rule:** `LinkActor` holds no permission; `withAccess` refuses it.
- **Rule:** `withLinkAccess` re-reads the share link and its role in each transaction and refuses dead links and applications not on the link.
- **Rule:** Link-holder audit events have no user id and carry `actor: "link"`, the share link id and the viewer id.
- **Why:** one gate per actor kind keeps staff permission logic untouched and makes every link-holder path testable on its own.

### AD-26 — The token is swapped for a per-link signed cookie

- **Binds:** S2, S3
- **Prevents:** the token sitting in later URLs, history and screenshots, and one viewer acting as another (T4, T8, T9).
- **Rule:** The share address is `/r#<token>`. A static page reads the fragment, removes it with `history.replaceState`, and POSTs it to `/r/open`, which checks `Origin`; the token never appears in a request line, so request logs never hold it.
- **Rule:** Keys come from `FILE_LINK_SECRET` by HKDF-SHA256 (Web Crypto) with one info label per purpose: `review-viewer-v1`, `review-pending-v1`, `review-address-v1`. Each signed value starts with a type prefix (`rv1`, `rp1`). Staff file links keep the raw-secret key they use today.
- **Rule:** The viewer cookie `review_<linkId>` holds `rv1.linkId.viewerId.issuedAt` and its HMAC; it is `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/review/<linkId>`, `Max-Age` 90 days, re-issued on each page view; whether the link is alive comes only from the database, so an extended link keeps its viewers.
- **Rule:** Rotating `FILE_LINK_SECRET` signs every viewer out; the next name a person gives makes a new viewer, who cannot edit earlier feedback.
- **Rule:** A missing or bad cookie on `/review/<linkId>` shows the dead-link page; it never reveals whether the link exists.
- **Why:** deriving the key avoids a new secret (no person step) while keeping file links and review cookies from being swapped.

### AD-27 — File links carry the link, and are re-checked on open

- **Binds:** S2
- **Prevents:** a 5-minute file link outliving a revoke, and file links for documents off the link (T5, T6).
- **Rule:** File link claims are either `{u}` (staff) or `{l, v}` (link holder); a token with both or neither is refused.
- **Rule:** `openDocumentLink` re-checks link-form claims before streaming: the share link Active, the application on it and not Declined or Withdrew, the document not removed. A refusal writes a `refused` event with the link and viewer ids.

### AD-28 — Unknown tokens are throttled in Postgres

- **Binds:** S2
- **Prevents:** unlimited guessing and noisy logs, without a Cloudflare-only limiter (AD-11, E03-REQ-52).
- **Rule:** The client address comes only from `CF-Connecting-IP` (an adapter in `src/http/`); IPv6 addresses are grouped by their /64. With no header (local), nothing is throttled.
- **Rule:** Each unknown token writes `share_link_miss` with `HMAC(review-address-v1 key, address)`, and no audit event. 20 misses in 10 minutes refuse that address's `/r/open` requests for 10 minutes with the dead-link page.
- **Rule:** Crossing the limit writes one `share_link.throttled` audit event (no address); requests while throttled write nothing.
- **Rule:** The existing 15-minute cron deletes misses older than 1 day. Raw addresses are never stored.
- **Why:** with 256-bit tokens the limit is defence in depth; Postgres keeps it portable.

### AD-29 — Writeup is one versioned row; votes are appended

- **Binds:** S1, S4
- **Prevents:** a silent overwrite of a co-author's writeup (E03-REQ-05), and a corrected vote losing its first entry (E03-REQ-39).
- **Rule:** `candidate_writeup.version` increases by one on each changed save; a save with an older base version is refused with the current text.
- **Rule:** Each vote and each correction inserts a new `application_vote` row; the newest row per body is the current vote.
- **Rule:** S1 adds the permission `writeup.write`; S4 adds `vote.record` (HM, admin). The existing `writeup.manage` stays unused until removed in a later clean-up.

### AD-30 — Every Epic 3 history kind is added in S1

- **Binds:** S1–S4
- **Prevents:** parallel stories clashing on the enum, and a migration that uses a value added in the same transaction.
- **Rule:** `0011` adds `writeup_updated`, `shared`, `unshared`, `feedback_added`, `feedback_edited`, `vote_recorded`, `vote_corrected`.
- **Rule:** History entries for these kinds hold ids and enum values; writeup and feedback text live only in their own tables.

### AD-31 — Review pages are separate, uncached and minimal

- **Binds:** S2, S3
- **Prevents:** staff chrome, staff data or a cached copy reaching a link holder (T7, T5, INV-3).
- **Rule:** Review pages live in `app/(review)/` with their own layout: no staff header, no search, no session keep-alive.
- **Rule:** Review pages render dynamically (Next sends `private, no-store`); `/r/open` sets `Cache-Control: no-store` itself; every review page has a robots `noindex, nofollow` meta tag.
- **Note:** Safari's back-forward cache can redisplay a page already open when a link is revoked; any action or reload then shows the dead page. Accepted.
- **Rule:** Review pages follow DESIGN.md App typography and Interactive states and work at 375 px wide in Safari.

**OKR and invariant check.** OKR-3: one link, no account, phone-friendly — nothing here makes sharing harder than an attachment. INV-1: AD-25 and AD-27 gate every link-holder read. INV-2: dead links are re-checked per request, file links included; nothing revives them. INV-3: headers, robots.txt and meta tag. INV-9: every staff and link-holder read and write is an audit event; refusals included.

## Stack

No new dependencies. Web Crypto (`crypto.getRandomValues`, `crypto.subtle`) covers tokens, hashes and HMAC on Workers and Node.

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
| R5 | Different answers for unknown vs. revoked links reveal which links existed | E03-REQ-18 and AD-26: one dead page, one status, for all three |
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

- **Q3 passcode:** if the hiring manager chooses a passcode, AD-26 adds a passcode step (salted hash on `share_link`, 5 tries then the throttle). Owner: S2 builder, after the answer.
- **Client address on Workers:** the throttle reads `CF-Connecting-IP` behind an adapter in `src/http/`, falling back to no throttle locally. Owner: S2 builder.
