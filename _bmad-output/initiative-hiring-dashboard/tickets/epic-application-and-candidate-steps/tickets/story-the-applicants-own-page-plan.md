---
title: "The applicant's own page"
type: feature
ticket: '2'
created: '2026-12-15'
status: in-progress
baseline_revision: 'd293c545497610aacd6805a9239048eca5c734ed'
route: full
route_source: pinned
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-apply-for-an-open-role-plan.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-17, E04-REQ-18, E04-REQ-19, E04-REQ-20, E04-REQ-21, E04-REQ-38, E04-REQ-40; INV-3, INV-8, INV-9

**Problem:** An applicant has no way back to their own application; later steps (4.3, 4.4) and the acknowledgment (4.5) need a personal page and link.

**Approach:** One live personal link per application (random token, only its SHA-256 stored), opened through `GET /my/open/<token>`, which sets a path-scoped HttpOnly cookie and redirects to `/my`. An applicant gate in the access layer scopes every read to that application. "Email me my link again" replaces the live link of each of the person's live applications and emails it through Epic 5's `queueSystemMessageTx` with the token redacted. A repeat application (4.1) now emails a fresh link the same way.

## Boundaries & Constraints

**Always:** INV-8 (every applicant read takes the application id from the link, never from the request); INV-3 (`/my*` noindex and `Cache-Control: private, no-store`); INV-9 (every link issue, refusal and page view recorded; details ids, enums and counts only). The raw token is never stored, logged, audited or stored in a message (`redact`). Same answer to "link again" for known and unknown emails. Link valid while not replaced and the application has no outcome or `decided_at` is at most 30 days ago (PRD D3, confirmed by the hiring manager).

**Never:** steps and their answers (4.3, 4.4); the acknowledgment for a new application (4.5); stage, rating, notes, history or staff names on the applicant page; a message table or send code of Epic 4's own.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error Handling |
|----|----------|---------------|----------|----------------|
| E04-REQ-17 | Open link | valid token | cookie `hd_applicant` (HttpOnly, Secure, SameSite=Lax, Path=/my), 303 to `/my`; page shows that application's role, process, submitted date and own documents' names; `applicant_page.viewed` | — |
| E04-REQ-18 | Replaced link | token replaced by link-again | no cookie, 303 to `/my/expired`; `applicant_link.refused` rule `replaced` | — |
| E04-REQ-18 | Expired | application declined 31 days ago | refused, rule `expired`; at 29 days still works | — |
| E04-REQ-18 | Unknown token | random / malformed | refused, rule `unknown` | — |
| E04-REQ-19 | Link again | known email with 2 live applications; unknown email | same answer; known gets one email per live application, each with a new link; old links refused; stored message bodies hold "[personal link]" | — |
| E04-REQ-19 | Link again limits | 4th request for one email in an hour; 11th from one address | same answer, nothing sent | — |
| E04-REQ-20 | Own only | cookie for A; any request naming B | only A shown | — |
| E04-REQ-20 | Closed | application has an outcome (within 30 days) | page says "This application is closed." with no reason | — |
| E04-REQ-21 | Headers | `/my`, `/my/expired`, `/my/open/*` | noindex, `private, no-store`; final URL holds no token | — |
| E04-REQ-10 | Repeat apply | same email, same role | same 200 as 4.1; a fresh link emailed (`applicant_link` kind) | — |
| E04-REQ-40 | Secrets | logs, audit rows, message rows | no token, no email | — |

</frozen-after-approval>

## Code Map

- `src/access/index.ts` -- add `ApplicantActor {kind:"applicant", applicationId, linkId}`; `SystemActor` job `applicant_link`; `withAccess` keeps refusing non-users.
- `src/access/public.ts` -- 4.1 intake; repeat branch (`application.apply_repeated`) now also issues and emails a link; reuse `recordRefused`-style capped refusal logging and `intake_attempt` (kind `link_again` already allowed).
- `src/hiring/intake.ts` -- `checkRateTx`, `countRefusalTx`, hashing helpers to reuse for link-again limits.
- `src/comms/messages.ts` `queueSystemMessageTx(tx, actor, {applicationId, kind:"applicant_link", subject, body, redact})` → `{messageId, send()} | null`; call `send()` after commit with `runAfterResponse` (`src/http/after-response.ts`). Body plain text; Comms renders HTML; throws `SystemMessageInputError` before SQL.
- `src/hiring/schema.ts`, `src/hiring/model.ts` -- new table and the link rule.
- `app/(apply)/layout.tsx` -- public layout to reuse.
- `next.config.ts` -- global headers; add `/my/:path*` `Cache-Control`.
- `tests/integration/helpers.ts` `resetDatabase`; `tests/integration/audit-permanent.test.ts` grants.
- Do not change: 4.1's intake order and answers; Epic 5's comms code.

## Tasks & Acceptance

**Execution:**
- [ ] `src/hiring/schema.ts` -- table `applicant_link` (`id`, `application_id` FK, `token_hash` unique, `created_at`, `replaced_at` null; partial unique index on `application_id` where `replaced_at is null`).
- [ ] `src/hiring/applicant-links.ts` -- `newToken()` (32 random bytes, base64url), `hashToken`, `issueLinkTx` (replace live, insert new, return token), `findLinkTx` (by hash, with application outcome/decided_at), `linkState` (pure: ok / unknown / replaced / expired), `liveApplicationsOfEmailTx`, `applicantViewTx` (role title, created_at, outcome flag, own documents' names — nothing else).
- [ ] `src/access/applicant.ts` -- `openApplicantLink(token)`, `withApplicantAccess(token, request, run)`, `getApplicantPage(token)`, `requestLinkAgain({email, honeypot, ip})` (honeypot, limits 10/hour/address and 3/hour/email, capped refusal logging, issue + queue per live application, `send()` after commit), `emailLinkTx` shared with the repeat branch. Email text: subject "Your application link"; body names the role, the link URL (`BETTER_AUTH_URL` + `/my/open/<token>`), and "This link is personal. Don't forward it." `redact: [token]`.
- [ ] `src/access/public.ts` -- repeat branch calls `emailLinkTx`.
- [ ] `app/(apply)/my/open/[token]/route.ts`, `app/(apply)/my/page.tsx`, `app/(apply)/my/expired/page.tsx`, `app/(apply)/my/link-again/route.ts` + small client form -- pages per the matrix; phone first; same DESIGN.md rules as 4.1.
- [ ] Migration via `npm run db:generate`, renamed after main's last.
- [ ] Tests: `tests/integration/applicant-page.test.ts` (every matrix row), grants in `audit-permanent`; `tests/e2e/apply.spec.ts` extended: link again → open emailed link at 360 px → own page, URL without token.
- [ ] README: "Applicant page" section; access-log label for applicant actions.

**Acceptance Criteria:**
- E04-REQ-21: WHEN `/my/open/<token>` succeeds, the browser's final URL shall be `/my`.
- E04-REQ-20: The applicant page shall show no stage, rating, note, history entry or staff name.
- E04-REQ-14 (carried): WHILE the viewport is 360 px wide, `/my` and `/my/expired` shall show no horizontal scroll and controls at least 44 px tall.

## Implementation Notes

- 2026-12-15: plan approved unattended (BMad HQ brief: decide and record). Q3 confirmed by the hiring manager. New applications get their first link with the acknowledgment (4.5); until then only repeat applications and "link again" email links.

## Plan Change Log

- 2026-12-15 (during implementation): BMad HQ added a 4.1 hardening item to this PR: Turnstile siteverify also checks `hostname` (host of `BETTER_AUTH_URL`) and `action` (`apply`, set on the widget); a mismatch is `failed`; tests for both. This reverses 4.1 review row #20 (rejected then as low) at the coordinator's request. Replayed tokens need no change (Turnstile rejects them).

## Review Triage Log

## Design Notes

- Cookie holds the raw token (hash in the database); `Path=/my` keeps it off every other request. `Secure` is set except when the request is plain `http://localhost` (local and e2e).
- `/my` without a valid cookie shows the expired page content (link again form), not an error.
- Link again on Workers: sends run in `runAfterResponse`; a failed send shows on the staff Messages card (Epic 5). A redacted message is never retried from storage; the applicant asks again.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- clean
- `npm test` -- all pass (migrations.test.ts cannot run in this sandbox; CI runs it)
- `npx drizzle-kit generate` -- no changes
- `PLAYWRIGHT_BROWSERS_PATH=<scratch symlink dir> npm run e2e -- --trace off` -- all pass
