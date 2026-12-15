---
title: 'Share candidates by private link'
type: feature
ticket: 3
created: '2026-12-15'
status: done
baseline_revision: '5087d59'
route: full
route_source: auto
risk: high
review: thorough
review_source: pinned
lenses_ran: [security, edge-cases, acceptance]
review_loop_iteration: 1
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/tickets/story-share-candidates-by-private-link.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-15 … E03-REQ-36 (all), E03-REQ-35 (OKR-3), E03-REQ-51, E03-REQ-52, E03-REQ-53; INV-1, INV-2, INV-3, INV-9

**Problem:** The committee still gets candidates by emailed attachments; there is no way to share hand-picked candidates without accounts.

**Approach:** Read-only share links per the technical design: 256-bit token in the URL fragment, stored as SHA-256; a static `/r` page posts the fragment to `/r/open`, which sets a per-link HMAC cookie and sends the person to `/review/<linkId>`; a name step creates a viewer; review pages show only picked, open candidates' name, role, writeup and documents through a new link-holder gate (`withLinkAccess`) that re-reads the link on every request; staff create, pick, list and revoke links on the role page; role Filled/Closed revokes its links.

## Boundaries & Constraints

**Always:** the design's threat model T1–T18 and AD-24..AD-28, AD-31 (with the 2026-12-15 AD-28 amendment: misses go in `intake_attempt`, kind `share_link_miss`). Specifically:
- Token: 32 bytes `crypto.getRandomValues`, base64url (43 chars); DB stores `sha256(token)` (bytea, unique); address `${origin}/r#${token}` shown once. Token never in a log line, audit event, page, history, or any URL path/query.
- `/r` (static client page): read `location.hash`, `history.replaceState` to drop it, POST JSON `{token}` to `/r/open`, then navigate to the returned `/review/<linkId>`; no hash → dead page text.
- `/r/open` (POST route): check `Origin` equals the app origin; throttle by `cf-connecting-ip` (IPv6 grouped by /64; no header → no throttle) — 20 `share_link_miss` rows per address hash in 10 minutes refuses for 10 minutes; crossing the limit writes one `share_link.throttled` event; requests while throttled write nothing; unknown token writes a miss row only (no audit). Revoked token → `refused` event `share_link.dead` with the link id. Live → `share_link.opened`; responds `Cache-Control: no-store`; sets a 30-minute pending cookie `review_pending_<linkId>` (value `rp1.linkId.issuedAt` + HMAC) unless a valid viewer cookie exists.
- Keys: HKDF-SHA256 from `FILE_LINK_SECRET`, info labels `review-viewer-v1`, `review-pending-v1`; values prefixed `rv1`/`rp1`; verify with `crypto.subtle.verify`. Viewer cookie `review_<linkId>` = `rv1.linkId.viewerId.issuedAt` + HMAC; `Secure` (except on `http://localhost`), `HttpOnly`, `SameSite=Lax`, `Path=/review/<linkId>`, `Max-Age` 90 days, re-issued on each page view. Liveness only from the DB.
- Name step (server action): requires a valid pending or viewer cookie; name 1–80 chars trimmed; reads `share_link` `FOR SHARE`; creates `share_link_viewer`; `share_link.named` event; sets the viewer cookie, clears pending.
- `LinkActor { kind: "link", shareLinkId, viewerId }` added to `Actor`; holds no permission (`withAccess`/`assertAccess` refuse it; `recordRefusal` tags it `{actor:"link", shareLinkId, viewerId}`). `withLinkAccess` in `src/access/index.ts`: one transaction; re-reads the link and its role; dead (revoked, or role filled/closed) → `refused` `link_dead` event then `LinkDeadError`; `applicationId` given and not on the link or Declined/Withdrew → `refused` `not_on_link`, result null (same "not found" as unknown); allowed → event with `actorUserId` null and `{actor:"link", shareLinkId, viewerId, …ids}`; touches viewer `last_seen_at`.
- Review reads return only: role title; per candidate application id, person name, writeup (four texts or null), non-removed documents (id, file name, media type, size). Never email, phone, notes, rating, stage, outcome, history, feedback, votes. A test asserts the exact keys.
- Documents: `issueReviewDocumentLink(linkActor, documentId, disp)` signs claims `{d, disp, exp, l, v}`; `verifyFileLink` refuses a token with both `u` and `l`/`v`, or neither; `openDocumentLink` for link claims re-checks link alive, application on it and open, document not removed, else `refused` event with link and viewer ids and the dead/not-found answer. Staff links unchanged.
- Staff: `share_link.manage` (HM, admin) for create (role Open or On Hold; label 1–60; ≥1 open application of that role), set candidates (add/remove; refuse other roles' or Declined/Withdrew applications; refuse on revoked links), revoke. `candidate.view` (incl. interviewer) for listing links (label, status, candidate count, viewers' names with first/last open, created by/at). Revoke and close-out are one transaction each; `changeRoleStatusTx` to Filled or Closed revokes all Active links of the role with `revoke_reason 'role_ended'` and one `share_link.revoked` audit event per link. History `shared`/`unshared` per application on add/remove.
- Profile shows labels of Active links containing the application. Role page shows "Opened through a link: N" = distinct applications of the role with a `review.candidate_viewed` allowed event (or a stored counter — builder's choice, documented).
- INV-3: review pages `export const metadata = { robots: { index: false, follow: false } }`, dynamic rendering; all inherit `X-Robots-Tag` and `Referrer-Policy: no-referrer` from `next.config.ts`.
- Schema (one migration, next free number at PR time): `share_link (id, role_id FK, label, token_hash bytea unique, revoked_at, revoked_by, revoke_reason ('revoked'|'role_ended'), created_by, created_at, updated_at)` + unique `(id, role_id)`; `share_link_application (share_link_id, role_id, application_id, added_by, added_at)` PK `(share_link_id, application_id)`, FK `(share_link_id, role_id)` → `share_link(id, role_id)`, FK `(application_id, role_id)` → `application(id, role_id)` (add unique `(id, role_id)` on `application`); `share_link_viewer (id, share_link_id FK, name, first_seen_at, last_seen_at)`; replace `intake_attempt_kind_allowed` to add `'share_link_miss'`. Adds only (Expand first). Grants from 0009's default privileges; no UPDATE/DELETE revoke (E06 purges).
- Review UI: own layout in `app/(review)/` (no staff header/search/keep-alive), DESIGN.md app typography and interactive states, works at 375 px in Safari; dead page text: "This link no longer works. Ask the hiring manager for a new one."

**Never:** time-based expiry or extend (Q4); any write by a link holder except the name; feedback or votes on links; the token in a path or query; caching review pages; widening staff permissions; a Cloudflare-only API.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E03-REQ-15/16 | Create | HM, Open role, label, 2 apps | link Active; token returned once; `share_link.created` (ids, count) | — |
| E03-REQ-17 | Bad role | Draft/Filled/Closed role | refused, nothing written | — |
| E03-REQ-19 | Ended app | Declined app in picks | refused | — |
| T18 | Other role's app | app id of role B on role A's link | refused (code and FK) | — |
| E03-REQ-26 | First open | fresh browser, live token | pending cookie; name asked; no candidate data before the name | — |
| E03-REQ-27 | Candidate page | named viewer | only the allowed keys | — |
| E03-REQ-28 | Drop off | picked app declined | not listed; direct URL → not found + `not_on_link` refusal | — |
| E03-REQ-29/30 | Documents | picked doc / other doc / removed doc | 5-min link streams / refused / refused | — |
| E03-REQ-20/21/22 | Dead | revoke; role Filled; unknown token | dead page everywhere, issued file link refused; `link_dead` refusal for cookie holders | — |
| E03-REQ-23 | No revival | edit picks on revoked link | refused | — |
| E03-REQ-32 | Read-only | any other link-holder mutation path | none exists; staff actions refuse `LinkActor` | — |
| E03-REQ-33 | Throttle | 21 unknown tokens / 10 min / address | 21st refused; one `share_link.throttled`; zero per-miss audit rows | — |
| T9 | Forged cookie | wrong HMAC, `rp1` value in viewer cookie, other link's cookie | dead page | — |
| T10 | Cross-site | `/r/open` with foreign `Origin` | 403, nothing written | — |
| E03-REQ-35 | OKR-3 | 2 of 3 opened | role page shows 2 | — |
| E03-REQ-36, T4 | Audit | full flow | events carry link/viewer ids; no token, hash, label or name in audit or console | — |
| E03-REQ-53 | Interviewer | create/revoke | refused, recorded; list readable | — |

</frozen-after-approval>

## Code Map

- `src/hiring/schema.ts` -- new tables; unique `(id, role_id)` on `application`; `intakeAttemptKinds` + check gain `share_link_miss` (see `src/hiring/schema.ts` intake_attempt, `src/hiring/intake.ts:64-141` for `intakeKeyHash`, advisory-lock count pattern, `pruneAttemptsTx`)
- `src/hiring/share-links.ts` (new) -- staff operations, `resolveTokenTx`, viewer ops, review reads, `revokeRoleLinksTx`
- `src/hiring/roles.ts:335` `changeRoleStatusTx` -- call `revokeRoleLinksTx` for filled/closed; audit events per link via `recordAuditEvent` (`src/core/audit.ts`)
- `src/core/review-session.ts` (new) -- token make/hash, HKDF keys, cookie sign/verify (pattern: `src/core/file-link.ts`)
- `src/core/file-link.ts` -- claims union `{u}` | `{l, v}`; both/neither refused
- `src/access/index.ts` -- `LinkActor`, `withLinkAccess`, `LinkDeadError`, `recordRefusal` link tagging
- `src/access/share-links.ts` (new, staff), `src/access/review.ts` (new, link holders), `src/access/documents.ts` -- `issueReviewDocumentLink`, link branch in `openDocumentLink`
- `src/identity/permissions.ts` -- `share_link.manage` exists; no change unless listing needs one (use `candidate.view`)
- `app/r/page.tsx` (client, static), `app/r/open/route.ts` (POST), `app/(review)/layout.tsx`, `app/(review)/review/[linkId]/page.tsx` (name step or list), `.../[applicationId]/page.tsx`, `.../actions.ts`
- `app/(staff)/roles/[roleId]/page.tsx` + new `share-links-card.tsx` (create dialog with candidate checkboxes, one-time address with Copy, list, revoke confirm, edit picks); profile page: Active link labels; role page OKR-3 line
- `src/http/` -- client address helper (`cf-connecting-ip`, IPv6 /64), same-origin check (see `src/http/same-origin.ts`)
- `tests/integration/share-links.test.ts`, `review.test.ts` (new); `tests/integration/helpers.ts` TRUNCATE; `tests/e2e/share-link.spec.ts` (new; open the link in a second browser context, include a 375 px viewport)
- `README.md` -- share links section, audit events, person step: none (no new secret)

## Tasks & Acceptance

**Execution:**
- [x] schema + migration (generate, hand-check, Expand first) -- data
- [x] `src/core/review-session.ts`, `src/core/file-link.ts` -- crypto
- [x] `src/hiring/share-links.ts`, `roles.ts` -- domain
- [x] `src/access/index.ts`, `share-links.ts`, `review.ts`, `documents.ts` -- gates
- [x] `app/r/*`, `app/(review)/*`, staff role page and profile -- UI
- [x] integration tests for every matrix row; e2e; README

**Acceptance Criteria:**
- WHEN the hiring manager shares two candidates and a committee member opens the link on a phone, the hiring dashboard shall show the two candidates' writeups and documents and nothing else.
- WHEN the link is revoked or the role is Filled, the hiring dashboard shall show "This link no longer works" for the link, its pages and any issued file link.

## Implementation Notes

- Migration `0018_share_links` (built as `0015`, renumbered to `0017` and then `0018` as main took those numbers; shipped as `0018` in #52). drizzle-kit proposed `0014`: renamed SQL, snapshot and journal tag, restored `meta/0014_snapshot.json`. The `application_id_role_unique` statement was moved by hand to the top, because the composite FK needs it.
- OKR-3 count: computed from the audit log (distinct applications of the role with an allowed `review.candidate_viewed`), no stored counter.
- "Candidate count" in the list = picks link holders see now (open, not Declined/Withdrew); `applicationIds` holds every pick for editing.
- The viewer cookie's `Path=/review/<linkId>` keeps it from `/r/open`, so `/r/open` always sets the pending cookie and review pages prefer a valid viewer cookie.
- Pages cannot set cookies: the viewer cookie is re-issued by `POST /review/<linkId>/session` (fetched once by each rendered review page; no RSC refresh, so no duplicate audit events); the dead page calls `DELETE` on it to clear both cookies.
- The /64 grouping happens in `clientAddress` (`src/http/client-address.ts`); the miss key is `intakeKeyHash("share-ip:" + address)`. Throttled `/r/open` answers 429; unknown/revoked/ended answer the same 404. After review: the token is looked up first (a live token is never throttled); unknown, revoked and role-ended tokens all write only a `share_link_miss` row (no `share_link.dead` audit event) and count toward the throttle. Review fixes also: UUID-checked, lowercased ids from URLs/actions (bad ids: not found, no event); name step keeps an existing viewer; (security re-check) no hard viewer cap: at most 10 names per address per link an hour (`intake_attempt` kind `share_link_name`) and at most 10 recorded `share_link.opened` per address per link an hour (kind `share_link_open`, the person still gets in), both added to the `intake_attempt_kind_allowed` check in migration 0018; the staff card shows the 50 most recently seen viewers and "and N more"; `/r` clears the fragment before the POST, keeps the token in memory for Try again, and a reload after a failed try shows the reopen-the-email message; ForgetLink renders only for a valid link id; no-valid-cookie pages say to reopen the emailed link and clear the cookies; file-link re-check verifies the viewer and records `removed`; Hired picks counted, any pick removable, profile labels only where shown; IPv4-mapped IPv6 maps to IPv4.
- `withLinkAccess` also treats `run` returning null as `not_on_link` (documents off the link), and treats a viewer not on the link as dead.
- Lock order is role then link everywhere (close-out, create, pick changes) to avoid deadlocks.

- **Preview check, 2026-12-15 (hiring manager, Safari):** all share-link checks passed on the deployed preview after #52 (`1294824`): a link for two test candidates was created; on an iPhone the committee member gave a name and read the writeup and a PDF résumé; the role page listed the viewer and "Opened through a link: 1"; after revoking, the link, its pages and a document link showed "This link no longer works"; a new link died when the role was marked Filled. Story marked done.

## Plan Change Log

## Review Triage Log

**Pass 1 (thorough: security, edge-cases, acceptance lenses, 2026-12-15).** Findings grouped by root cause. Verdicts: high 0, medium 4, low 13, false 0, rejected 5.

| # | Finding (lenses) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Raw URL/action ids written to `audit_event.record_id` without a UUID check; uppercase ids miss the opened count (all three) | medium | patch | `withLinkAccess` records `not_on_link` with the raw string; body limit 26 MB. Validate and lowercase first; invalid → not found, no event |
| 2 | Link-holder writes not capped: dead token writes an audit row per request; unlimited name submits create viewers and events (security, edge) | medium | patch | `review.ts` open and name paths. Dead tokens counted as misses with no per-request audit; existing viewer cookie reused; 50 viewers per link |
| 3 | Throttle runs before the token lookup, locking out valid tokens on shared networks; 429 shown as the dead page (security, edge) | medium | patch | `openShareLink`; `link-opener.tsx:37`. Live tokens never throttled; distinct 429 message |
| 4 | Hired picks shown but not counted; ended picks cannot be removed; reopened candidates reappear with no way to opt out (edge, acceptance) | medium | patch | `share-links.ts:320/406`, card `:161`. Count = shown picks; any pick removable; profile labels only where shown |
| 5 | File-link re-check never checks the viewer; removed documents logged as `not_on_link` (all three) | low | patch | `documents.ts:254-262` |
| 6 | IPv4-mapped IPv6 collapses to one bucket (security) | low | patch | `client-address.ts:17` |
| 7 | Reload after a failed open shows the dead page (edge) | low | patch | fragment cleared before the POST; now cleared on success |
| 8 | No-valid-cookie cases (expired name form, 90 days, secret rotation) say the link is dead (edge) | low | patch | distinct "open the link from your email again" message; stale cookies cleared |
| 9 | Prefetch could render a candidate page (edge) | low | patch | `prefetch={false}` |
| 10 | NUL in label/name gives a misleading error; "under 60" wording (edge) | low | patch | schema refine |
| 11 | Review page h1 is 24px on phones; form/dead titles set as h1 (acceptance) | low | patch | DESIGN.md App typography roles |
| 12 | README describes a data wipe that doesn't exist (acceptance, edge) | low | patch | reworded as a rule for future wipes and E06 purges |
| 13 | Missing tests: role Filled → issued file link refused and `link_dead` for cookie holders; rendered count 2; console-leak check omits label, base64 hash, address (acceptance) | low | patch | tests added |
| 14 | IPv6 /48 multiplies throttle buckets (security) | low | reject | 256-bit tokens make guessing futile; one `throttled` event per bucket per 10 min; per-bucket bound accepted (AD-28 is defence in depth) |
| 15 | `/r/open` sets the pending cookie even when a viewer cookie exists, unlike the plan text (acceptance) | low | reject | the viewer cookie's `Path=/review/<id>` never reaches `/r/open`; review pages prefer the viewer cookie; documented in Implementation Notes; no user-visible effect |
| 16 | Double submit or a lost response can leave an Active link with no known address (edge) | low | reject | the link is listed as Active with no viewers and can be revoked; transition disables the button |
| 17 | `Secure` cookies break plain-http LAN testing on a phone (edge) | low | reject | dev only; the Safari check runs on the deployed preview |
| 18 | File errors replace the review page with plain text (edge) | low | reject | rare (5-minute link, then a removed document); the text is the Epic 2 file route's |

**Pass 2 (security lens re-check of the fix commit, 2026-12-15).** Earlier findings 1–3, 5, 6 confirmed closed. New or remaining:

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 19 | 50-viewer hard cap lets one pending-cookie holder lock real members out | medium | patch | `review.ts:625`; replaced by 10 names per address per link per hour (`intake_attempt` kind `share_link_name`) and a truncated staff list |
| 20 | Live-token opens still write `share_link.opened` without limit | low | patch | capped at 10 recorded opens per address per link per hour (kind `share_link_open`) |
| 21 | Fragment kept in the address bar after a failed open (T4) | low | patch | cleared before the POST again; token kept in memory for Try again |
| 22 | `ForgetLink` renders for a non-UUID `linkId`, sending a DELETE to an attacker-chosen path | low | patch | rendered only for a UUID |
| 23 | Lookup before throttle: the throttle bounds writes, not guessing; throttled requests still cost a lookup | low | reject, design amended | 256-bit tokens make guessing futile; one indexed lookup per request is acceptable; AD-28 reworded |
| 24 | Revoked tokens no longer write `share_link.dead` (plan Always rule) | low | accepted, contract amended | kept out of the permanent log to bound writes (I2/T16); cookie holders of dead links still get `link_dead` |
| 25 | Throttle per /64, not /48 | low | reject (as #14) | — |
| 26 | Revoked token does one more query than unknown | low | reject | measurable only by someone who already holds the token |

## Design Notes

- One gate per actor kind: staff paths keep `withAccess`; link paths use `withLinkAccess`. `LinkActor` never reaches a staff access function except to be refused.
- The pending cookie lets the name step run without the token; nothing applicant-related renders before a viewer exists.
- `Secure` cookies on `http://localhost` would break local e2e; set `Secure` from the request protocol.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx drizzle-kit generate` -- expected: no changes after the migration
- `npx vitest run tests/integration/share-links.test.ts tests/integration/review.test.ts tests/integration/documents.test.ts tests/integration/roles.test.ts tests/integration/migrations.test.ts` -- expected: pass
- `npm test` -- expected: pass
- `npx playwright test --trace off` -- expected: pass
