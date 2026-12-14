---
title: 'Accounts hardening after the Epic 1 retrospective'
type: bugfix
ticket: '3'
created: '2026-12-14'
status: done
baseline_revision: 'e824bfed9abc23694588ff129bc60c70c6ee98c4'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions-retrospective.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E01-REQ-06, E01-REQ-09, E01-REQ-11, E01-REQ-13, E01-REQ-17; INV-1, INV-9, INV-10; retro A4, A5, A6, A8, A9, A10, A11, A12

**Problem:** Any signed-in user can rename themself through Better Auth's `/update-user` route, outside `withAccess` and with no audit event (F-R1). The gate checks a role read before its transaction (F-R3), deactivation leaves live links and a session race (F-R5), the first admin and deactivated sign-in attempts leave weak audit records (F-R6), some tests miss the paths they claim (F-R7, F-R8), and CI deploys without running tests (F-R2).

**Approach:** Allow-list the auth catch-all route to the four paths the app uses; re-check the actor's row inside `withAccess`'s transaction; delete a user's pending links on deactivation and re-check `active` under a row lock after session creation; add the missing audit events; tighten the deactivate input and keep-alive; add a Postgres-backed `npm test` job that `deploy` needs.

## Boundaries & Constraints

**Always:** INV-1, INV-9, INV-10. Dependencies point down (UI -> `src/access` -> `src/identity` -> `src/core`/`src/platform`); lint enforces it. `withAccess`'s and `assertAccess`'s signatures and refusal semantics stay as they are, so story 2.1 can merge on top. Audit names stay `noun.verb`; audit writes in sign-in never change the sign-in answer.

**Decisions:** 2026-12-14 hiring manager (via BMad HQ): A11 mask addresses typed at sign-in in new audit rows as first character of the local part + `***` + `@` + full domain (`j***@example.org`); existing rows are not rewritten. A12 hand-started preview deploys only from main.

**Never:** CI steps that migrate or deploy to Neon (ask BMad HQ first). Retro A1-A3, A7. Rewriting existing audit rows. Changes to the permission table, link lifetime, session limit, banner or noindex. Better Auth's `disabledPaths` deny-list as the main control (a deny-list misses endpoints a future upgrade adds). Epic 2 ticket files.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-11 (A4) | Self-rename | Signed-in interviewer POSTs `{name}` to `/api/auth/update-user` | 403 | Name unchanged; no audit row |
| E01-REQ-11 (A4) | Other auth paths | `/change-email`, `/delete-user`, `/list-sessions`, `/revoke-sessions`, `/sign-in/email`, unknown path | 403 each | Nothing changes |
| E01-REQ-11 (A4) | Allowed paths | POST `/sign-in/magic-link`, GET `/magic-link/verify`, GET `/get-session`, POST `/sign-out` | Same as before | — |
| E01-REQ-11 (A6) | Demoted in flight | Actor built as admin; row demoted before `withAccess` runs | `AccessRefusedError`; one `refused` event; `run` makes no change | Transaction rolled back |
| E01-REQ-11 (A6) | Deactivated in flight | Actor built as admin; row deactivated first | Same as above | Same |
| E01-REQ-09 (A8) | Old link after deactivate-reactivate | Link sent; deactivate; reactivate; open link | Refused (`INVALID_TOKEN`) | No session |
| E01-REQ-09 (A8) | Deactivated during sign-in | Row goes inactive after `session.create.before` passed | Session row deleted in `session.create.after` | `sign_in.refused` inactive_user, no `sign_in.succeeded` |
| E01-REQ-13 (A9) | First admin | Empty DB, first link request | One `user.created` event, record = new admin | — |
| E01-REQ-17 (A9) | Deactivated user asks for a link | Inactive user's email | No email; `sign_in.refused` reason `inactive_user`, actor and record = that user's id | Same confirmation answer |
| E01-REQ-09 (A10) | Demotion via real session | Cookie from real sign-in, admin demoted, actor rebuilt from headers | Refused | — |
| INV-10 (A10) | Worker entry | `http://` request to `worker.ts` default export | 308 to https; app fetch not called | — |
| E01-REQ-09 (A10) | Odd active value | Form `active` missing or `"yes"` | `invalid_input`; user unchanged | No allowed event |
| E01-REQ-06 (A10) | Client navigation | Admin clicks Home -> Users | A `/api/auth/get-session` request on each navigation | — |
| INV-9 (A11) | Unknown address at sign-in | `Jane.Doe@Example.org` requests a link | `sign_in.refused` details `email: "j***@example.org"`; full address appears in no audit row | Same confirmation answer |
| A12 | Hand-started deploy off main | `workflow_dispatch` with ref other than `refs/heads/main` | Workflow fails before `deploy:preview` | — |

</frozen-after-approval>

## Code Map

- `app/api/auth/[...all]/route.ts` -- today passes every request to `getAuth().handler`. Route through a new `handleAuthRequest(request)` from `src/identity/auth-routes.ts`.
- `src/identity/auth-routes.ts` (new) -- `ALLOWED_AUTH_ROUTES` = `POST /sign-in/magic-link`, `GET /magic-link/verify`, `GET /get-session`, `POST /sign-out`; match method + path after `/api/auth`; else `Response(403)` JSON `{ code: "forbidden" }`. The sign-in server action and sign-out action call `auth.api.*` directly, not HTTP, so they are unaffected.
- `tests/integration/helpers.ts` -- `postLinkRequest`, `openLink`, `getSessionWith` call `getAuth().handler`; switch them to `handleAuthRequest` so every existing test proves the allowed paths still work.
- `src/access/index.ts` `withAccess` -- inside `db.transaction`, before `run`, read the actor's row (`appRole`, `active`) with a plain SELECT (no lock: `lockActiveAdmins` takes `FOR UPDATE` later; a share lock first would deadlock two admins). If missing, inactive, or `!can(role, permission)`: throw a private sentinel; outside the transaction write the `refused` event with `db` and throw `AccessRefusedError`. Read through a new `getActorStateTx(tx, userId)` in `src/identity/users.ts`.
- `src/identity/session.ts` -- split `getStaffSession` into exported `staffSessionFrom(headers: Headers)` plus the cached wrapper, so tests rebuild the actor through the real path.
- `src/identity/users.ts` `setUserActiveTx` -- on deactivate, also `DELETE FROM verification WHERE identifier LIKE 'magic-link:%' AND lower(value::jsonb->>'email') = lower(<email>)` (value is JSON `{type, email, name}`, see `better-auth/dist/plugins/magic-link/index.mjs`).
- `src/identity/auth.ts` -- `session.create.after`: re-read `active` with `.for("share")` (waits for an in-flight deactivation's row lock); if inactive, delete that session, record `sign_in.refused` inactive_user, skip `sign_in.succeeded`. `sendMagicLink` no-match branch: if a user row exists for the email (inactive), record reason `inactive_user` with actor and record = its id, no email detail; unknown stays as is.
- `src/identity/first-admin.ts` -- insert and a `user.created` event (`actorUserId: null`, record = new id, details `{ email, name, appRole: "admin", source: "first_admin" }`) in one transaction.
- `src/access/users.ts` `setUserActive` / `app/(staff)/users/actions.ts` -- action passes `true`/`false` for `"true"`/`"false"`, else the raw value; `setUserActive` takes `active: unknown`, checks permission first (action name `user.reactivated` only when `active === true`), then returns `fail("invalid_input")` for a non-boolean.
- `app/(staff)/session-keep-alive.tsx` -- add `usePathname()` to the effect's dependencies.
- `worker.ts` -- unchanged. `vitest.config.ts` -- alias `./.open-next/worker.js` (regex) to `tests/integration/stubs/open-next-worker.ts`; include the new test.
- `.github/workflows/deploy-preview.yml` -- new `test` job: `postgres:16` service (user/password/db `hd`/`hd`/`hiring_dashboard_test`, health check), `npm ci`, typecheck, lint, `npm test` with `TEST_DATABASE_URL`; `deploy` gets `needs: test` and drops its own typecheck/lint step.

## Tasks & Acceptance

**Execution:**
- [x] `src/identity/auth-routes.ts`, `app/api/auth/[...all]/route.ts`, `tests/integration/helpers.ts` -- allow-list (tracer bullet: update-user 403 test first).
- [x] `tests/integration/auth-routes.test.ts` -- A4 rows, including the F-R1 probe through the route module's `POST` export.
- [x] `src/identity/users.ts`, `src/access/index.ts` -- `getActorStateTx`; in-transaction re-check in `withAccess`.
- [x] `src/identity/session.ts` -- `staffSessionFrom`.
- [x] `tests/integration/users.test.ts` -- A6 rows; rewrite "a demoted admin is refused on their next request" with a real cookie and `staffSessionFrom`.
- [x] `src/identity/users.ts`, `src/identity/auth.ts` -- A8 link delete and post-create re-check.
- [x] `src/identity/first-admin.ts`, `src/identity/auth.ts` -- A9 events.
- [x] `tests/integration/sign-in-audit.test.ts`, `first-admin.test.ts`, `users.test.ts` -- A8, A9 rows.
- [x] `src/access/users.ts`, `app/(staff)/users/actions.ts` -- A10 active value; test in `users.test.ts`.
- [x] `app/(staff)/session-keep-alive.tsx`, `tests/e2e/sign-in.spec.ts` -- keep-alive on navigation and its e2e check.
- [x] `vitest.config.ts`, `tests/integration/stubs/open-next-worker.ts`, `tests/integration/worker-entry.test.ts` -- Worker entry test.
- [x] `.github/workflows/deploy-preview.yml` -- test job before deploy.
- [x] `src/core/mask.ts`, `src/identity/auth.ts`, `tests/integration/sign-in-audit.test.ts` -- A11 `maskEmail` (trim, lowercase; no `@` -> `***`) used for every typed sign-in address in audit details; unit + integration test.
- [x] `.github/workflows/deploy-preview.yml` -- A12 first step of the deploy job fails unless `github.ref == 'refs/heads/main'`.
- [x] `README.md` -- one paragraph: auth route allow-list (add a path there when a feature needs one), CI test job.

**Acceptance Criteria:**
- WHEN code is pushed to main, the deploy workflow shall run `npm test` against Postgres and deploy only after it passes.
- The deploy workflow shall contain no step that migrates or writes to Neon.

## Implementation Notes

- Built by a context-free implementation subagent from this plan, then verified here (2026-12-14), commits `42c5fe3` (code) and the review patch after it.
- **A4:** `src/identity/auth-routes.ts` (`ALLOWED_AUTH_ROUTES`, `isAllowedAuthRoute`, `handleAuthRequest`); route and test helpers go through it, so every existing sign-in test also proves the allowed paths. F-R1 reproduced through the raw Better Auth handler (200, name changed) and refused through the route (403).
- **A6:** `getActorStateTx` (plain SELECT); `withAccess` re-checks inside its transaction and records the stale-actor refusal after rollback via a shared `recordRefusal` helper. Signatures unchanged. `staffSessionFrom(headers)` split out of `getStaffSession` for the real-session test.
- **A8:** pending `magic-link:%` verification rows deleted on deactivation (CASE limits the JSON cast); `session.create.after` re-reads `active` `FOR SHARE` and deletes the session if inactive. The FK check on the session insert already waits on the deactivation's row lock, so `FOR SHARE` changes no test result; kept as defence.
- **A9:** first admin + `user.created` (actor null, `source: first_admin`) in one transaction; deactivated user's link request recorded as `inactive_user` against their id, no address.
- **A10:** `setUserActive(actor, id, input: unknown)`; keep-alive depends on `usePathname`; Worker entry tested through a vitest alias stub for `.open-next/worker.js`.
- **A11:** `src/core/mask.ts` `maskEmail`. Older `audit_event` rows (local and the Neon preview) keep full typed addresses; not rewritten (append-only).
- **A5/A12:** `test` job (postgres:16) before `deploy`; deploy's first step fails off `refs/heads/main`. No Neon step. e2e stays a hand step.
- Outside the file list: `tests/e2e/users.spec.ts` filter tightened (the A9 first-admin `user.created` row made it match two rows); `tests/integration/session.test.ts` sign-out through `handleAuthRequest`.
- Mutation checks by the implementer: removing the `withAccess` re-check (4 tests fail), the link delete (1), the post-create re-check (2), the `usePathname` dependency (e2e fails).
- Verified here: typecheck, lint, `npm test` 122/122 (13 files), `npm run e2e -- --trace off` 8/8 (Chromium 1243 via a scratch `PLAYWRIGHT_BROWSERS_PATH`), `npm run build:worker` OK. Re-run after the review patch.

**2026-12-14, preview manual check, by the hiring manager: all passed.** Main's deploy runs for PR #4 (`1c72f03`), PR #5 (`f86c359`) and PR #6 (`d7974df`) each ran `test` before `deploy`, both green. The PR #6 run deployed through the `preview` environment after the hiring manager limited it to `main` and moved `CLOUDFLARE_API_TOKEN` into it. On the preview, the hiring manager confirmed: `POST /api/auth/update-user` returned 403 and the name was unchanged; sign-in by emailed link and sign-out worked; an unknown address showed masked in the access log; a link sent before a deactivate-then-reactivate was refused; and the deactivated user's link request showed on their record with no "Done by" name. Recorded from the hiring manager's answer, relayed through the BMad HQ session (retro A13).

## Plan Change Log

## Review Triage Log

### 2026-12-14 — Review pass (quick)
- verdicts: 5 findings — high 0, medium 0, low 4, false 1, maybe-false 0
- findings:
  - `[low]` `[reject]` `ensureFirstAdmin` writes `user.created` with the throwing `recordAuditEvent` in the admin's transaction, so a failed audit insert fails the first link request — real only when the audit insert fails while the user insert succeeds in the same transaction, which no test or path shows reachable; the plan asks for both in one transaction so the admin never exists without its record, and the server action still returns the same confirmation.
  - `[low]` `[reject]` `setUserActiveAction`'s `"true"`/`"false"` mapping has no test of its own — real; `setUserActive` refuses every non-boolean, but a regression in the action back to `=== "true"` would pass. Fix needs a new exported helper or a Next request context in tests (adds structure); unlikely to regress silently. Noted for the next touch of that file.
  - `[low]` `[reject]` A user deactivated during their own sign-in gets the deleted session's dead cookie and lands on `/sign-in` without the E01-REQ-04 refusal text — real (Better Auth sets the cookie after `create.after`); a sub-second race, no session survives and the refusal is recorded; fixing needs control over Better Auth's redirect.
  - `[low]` `[patch]` Reason `unknown_or_inactive_email` now only ever means an unknown address on new rows, and the README did not say so — README sentence now says the reason name is kept for older rows and new rows with it are unknown addresses only.
  - `[false]` `[reject]` Retro rows A11/A12 say "built in story 1.3" before review — names no code defect; BMad HQ asked for that note, and the story's done state is still gated by the preview check (A13).

### 2026-12-14 — Full code review after merge (bmad-code-review, thorough)
- Requested by the hiring manager via BMad HQ after PR #4 merged; range `e824bfe..67c69b1`; lenses blind-hunter, edge-case-hunter, verification-gap, intent-alignment (none failed). Fixes on branch `claude/epic-1-hardening-followup`.
- verdicts: 26 raw findings — high 0, medium 9, low 15, false 1, maybe-false 0 (1 duplicate); 9 kept after grouping (F1-F9)
- kept:
  - F1 `[medium]` `[decision_needed]` A12 step guard can be bypassed: a `workflow_dispatch` run uses the branch's own workflow copy, and the token is a repo secret. Options sent to BMad HQ: (a) document as mistake-stopper; (b, recommended) `environment: preview` with a main-only deployment-branch rule and the token as an environment secret. **Decision: 2026-12-14 hiring manager chose (b)** — deploy job has `environment: preview`, the step guard stays as a second check, README lists the two settings steps; the settings themselves are the hiring manager's to change.
  - F2 `[medium]` `[decision_needed]` A6 re-check is a plain read before `run`; a demotion that commits while `run` waits on `lockActiveAdmins` lets the change commit after it, logged as allowed. A post-run re-read broke legitimate self-demotion (E01-REQ-10 tests) and was reverted. The Design Note claim "orders after the change" is wrong for user changes. The `withAccess` comment now states the gap. Options sent to BMad HQ: (a, recommended) defer to a follow-up story before a second admin; (b) lock-order redesign now. **Decision: 2026-12-14 hiring manager chose (a)** — deferred to story 1.4 "Admin changes wait out a concurrent demotion" (Epic 1), with the lock-order design note; trigger: before a second admin is added.
  - F3 `[medium]` `[patch]` A deactivated user's link request recorded the user as actor, though anyone can type the address. Now `actorUserId: null`, `recordId` = user; test updated.
  - F4 `[medium]` `[patch]` (verification gap) The action's "true"/"false" mapping was untested. Moved to `app/(staff)/users/form-values.ts` `activeFromForm`; new `tests/integration/user-form-values.test.ts`.
  - F5 `[medium]` `[patch]` (intent alignment) The A6 in-flight cases did not go through the real session path. The users-functions case now builds the actor from a real cookie via `staffSessionFrom`.
  - F6 `[medium]` `[patch]` "Deletes only that user's pending links" never created that user's link. Now requests links for both users and checks `verification` rows and both opens.
  - F7 `[medium]` `[patch]` The keep-alive e2e test could count the landing page's own refresh. It now awaits that response before counting.
  - F8 `[low]` `[patch]` README claimed old-link opens by a deactivated user are recorded against them; links are deleted now. Corrected.
  - F9 `[low]` `[patch]` `assertAccess` doc now says it does not re-read the row; only `withAccess` does.
- rejected:
  - `[false]` No `concurrency` group: the workflow has `concurrency: deploy-preview`.
  - `[low]` Guard as a failing step rather than a job-level `if`: the spec and the hiring manager asked for "fails before deploying".
  - `[low]` Reason name `unknown_or_inactive_email` narrowed: README notes it; renaming is churn.
  - `[low]` Masked full domain can still identify a person: this is the hiring-manager-decided form (A11); reported to BMad HQ.
  - `[low]` Refused odd active value logged as `user.deactivated`: rare; needs a new action name.
  - `[low]` Race test timing (`setTimeout`), and the A8 race test may pass without the `after` hook: already stated in Implementation Notes; a lock-polling rewrite adds complexity.
  - `[low]` Trigger-test leftovers on a failed run and `if (cookie)`: test-only, only on a failed run.
  - `[low]` Query-only navigations don't refresh: E01-REQ-06 says between pages.
  - `[low]` Mask unit tests sit in a DB-backed file: cosmetic.
  - `[low]` A stale actor with an odd value gets `invalid_input` with no refusal row: nothing changes.
  - `[low]` `db.delete` in `session.create.after` can throw: `getStaffSession` still rejects the inactive user.
  - `[low]` First-admin audit failure: carried from the quick review.
  - `[low]` HEAD on allowed paths gets 403: fails closed; nothing sends HEAD.
  - `[low]` Server-action `auth.api.updateUser` path not blocked: no such call exists.
  - `[low]` e2e not gated in CI: decided in the plan.
- verified after patches: typecheck, lint, `npm test` 124/124 (14 files), `npm run e2e -- --trace off` 8/8.

## Design Notes

- **`withAccess` change (for story 2.1):** signature unchanged. One extra SELECT of the actor's `user` row inside the transaction before `run`; a role or active change committed since the request began now refuses with the same `AccessRefusedError` and one `refused` event (written outside the rolled-back transaction). A plain read does not catch a demotion that commits while `run` waits on a row lock; see the full-review triage (F2).
  ```ts
  return db.transaction(async (tx) => {
    const state = await getActorStateTx(tx, allowed.userId);
    if (!state?.active || !can(state.appRole, request.permission)) throw STALE;
    const result = await run(tx); /* ...unchanged */
  }).catch(async (e) => { if (e !== STALE) throw e; await recordRefusal(...); throw new AccessRefusedError(...); });
  ```
- **Allow-list over `disabledPaths`:** default-closed; a Better Auth upgrade that adds an endpoint stays blocked until a path is listed.
- **E2E in CI:** left out (needs a Next build and browser install per run); `npm run e2e` stays a hand step before merge.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: no errors
- `npm test` -- expected: all pass (101 before plus new)
- `npm run e2e -- --trace off` -- expected: all pass
- `npm run build:worker` -- expected: succeeds

**Manual checks (if no CLI):**
- After merge, on the preview: signed-in interviewer's POST to `/api/auth/update-user` returns 403 and the name is unchanged; the Actions run on main shows `test` green before `deploy`.
