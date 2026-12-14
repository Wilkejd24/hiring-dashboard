---
title: 'Admin manages users and app roles, and every access is recorded'
type: feature
ticket: '2'
created: '2026-12-14'
status: done
baseline_revision: 'decb3b5d874a18d260aa554a562f92744e454b89'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
followup_review_recommended: false
context:
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Traces:** E01-REQ-08, E01-REQ-09, E01-REQ-10, E01-REQ-11, E01-REQ-12, E01-REQ-13, E01-REQ-14, E01-REQ-17; INV-1, INV-9

**Problem:** Only the first admin exists. Nobody can add, change or deactivate users, app roles grant nothing different, and nothing records who read or changed data. Every later epic needs one gate that checks permission and writes an audit event.

**Approach:** Add an append-only `audit_event` table, the approved permission table, and a data access layer in `src/access/` that checks the actor's permission, records refusals, runs the read or change and records it. Build admin pages for users and the access log on top of it, and record sign-ins and refused sign-ins from the auth hooks.

## Boundaries & Constraints

**Always:** INV-1 (protected data only to signed-in users with permission), INV-9 (every allowed read or change and every refusal recorded with actor, action, record, time). Permission table exactly as approved (Notes, 2026-12-13): admin = manage users + read access log + every hiring manager permission; hiring manager = all hiring work; interviewer = view candidates + write own notes. Audit names `noun.verb`. Audit events cannot be edited or deleted (no app function, and the database refuses UPDATE/DELETE). UUID v7 ids, UTC, Zod for input, `{ ok, data } | { ok: false, error: { code, message } }` action results, DESIGN.md tokens, WCAG 2.1 AA.

**Never:** Change story 1.1's sign-in, session or banner behavior (link lifetime, confirmation text, refused-link page, keep-alive, banner). Candidate, role or note screens (E02, story 2.x). Share-link actors (E03). New app roles. Hard-deleting users. Pages importing `src/platform/db` or `src/core/schema` directly.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-08 | Add user | Admin adds `test@example.org`, interviewer, optional name | Active interviewer listed; `user.created` event (actor admin, record new user) | Invalid email or role: field error, nothing created |
| E01-REQ-08 dup | Duplicate email | Same email (any case/spaces) again | Refused: "already belongs to <name>"; no row, no event | Unique-violation race gives the same answer |
| E01-REQ-09 | Change role | Interviewer -> hiring manager | Their next request runs with hiring manager permissions; `user.updated` with from/to | — |
| E01-REQ-09 | Deactivate | Admin deactivates interviewer | Their sessions deleted; next request goes to sign-in; `user.deactivated` | Reactivate gives `user.reactivated` |
| Deactivated users | Link for deactivated email | Request a link | Same confirmation, zero emails | — |
| E01-REQ-10 | Last admin | Sole active admin demotes or deactivates self (or another change leaves no active admin) | Refused with `last_admin`; nothing changed | Concurrent changes serialized (row lock) |
| E01-REQ-11/12 | Interviewer on admin pages/actions | Opens `/users`, `/users/<id>`, `/access-log`, or posts add/change | Refusal page / `forbidden` error; refusal event (outcome refused) per attempt | No data returned |
| Role permissions | Full table | Every role x every permission | Allowed exactly per table | — |
| E01-REQ-13 | Admin views a user | Opens `/users/<id>` | `user.viewed` with actor, record id, time | Unknown id: not found, no event |
| E01-REQ-17 | Sign-ins | Successful link sign-in; link request for unknown/inactive email; reused/expired link; inactive user opening an old link | One `sign_in.succeeded` or one `sign_in.refused` (with reason) each | Audit write failure is logged, sign-in answer unchanged |
| Audit is permanent | Edit/delete | UI, access layer, raw SQL UPDATE/DELETE | No UI or function exists; database raises | — |
| E01-REQ-14 | Access log | Admin opens `/access-log`, filters by user and/or record | Events newest first; user filter = actor; record filter = record id | Bad filter id: empty list, no crash |

</intent-contract>

## Code Map

- `src/core/schema.ts` -- add `auditEvent` (id uuid, occurredAt, actorUserId uuid FK user nullable, action text, outcome `allowed|refused`, recordType text, recordId text nullable, details jsonb; indexes on occurredAt, actorUserId, recordId). Keep existing tables unchanged.
- `db/migrations/` -- `npm run db:generate` for the table, then `npx drizzle-kit generate --custom --name audit_append_only` for a trigger that raises on UPDATE or DELETE of `audit_event`. Test resets use TRUNCATE (no row triggers fire); add `audit_event` to `resetDatabase()` in `tests/integration/helpers.ts`.
- **Module direction (spine: dependencies point down; UI -> Access -> Identity/Hiring -> Core):** domain modules (`src/identity/`, later `src/hiring/` etc.) expose operations that take a transaction and never import `src/access/`. `src/access/<area>.ts` composes them with `withAccess`; pages and server actions call `src/access/`. Recover the working code from commit `aeb0ae8` (`git show aeb0ae8:<path>`) and move it; do not rewrite from scratch.
- `src/identity/session.ts` -- `getStaffSession` already re-reads user (role, active) every request and returns null when inactive: reuse it as the actor source. Do not change its refresh behavior.
- `src/identity/auth.ts` -- add audit writes: `sendMagicLink` no-match branch (`sign_in.refused`, reason `unknown_or_inactive_email`, details.email); `databaseHooks.session.create.before` false branch (`sign_in.refused`, reason `inactive_user`, actor user); `session.create.after` (`sign_in.succeeded`); refused link verify via `hooks.after` on `/magic-link/verify` when the redirect carries `error=` (reason `link_refused`). Audit failures must never change the sign-in response.
- `src/identity/first-admin.ts` -- `nameFromEmail` reused for optional names.
- `src/identity/sign-in.ts` -- `ActionResult` type lives here; move it to `src/core/result.ts` and re-export.
- `app/(staff)/layout.tsx` -- add nav (Home, Users, Access log) shown by permission; keep banner, name, role and sign-out markup as is.
- `tests/integration/helpers.ts` -- `addUser`, `signIn`, `getSessionWith`, captured email helpers to reuse. `tests/e2e/sign-in.spec.ts` -- `requestLink`, `latestLinkFor`; add new staff pages to `STAFF_PAGES`.
- `eslint.config.mjs` -- extend restricted imports: `app/**` may not import `@/src/platform/db` or `@/src/core/schema` (pages go through `src/access/` or `src/identity/`).

## Tasks & Acceptance

**Execution:**
- [x] `src/core/schema.ts`, `db/migrations/0001_*.sql`, `0002_audit_append_only.sql` -- audit table and append-only trigger -- tracer bullet first: table, gate, `/users` list with one audited read.
- [x] `src/identity/permissions.ts` -- `permissions` list (`user.manage`, `access_log.read`, `role.manage`, `candidate.view`, `candidate.manage`, `note.write_own`, `writeup.manage`, `share_link.manage`, `message.send`, `record.manage`), `ROLE_PERMISSIONS` table, `can(role, permission)` -- one place later epics add rows.
- [x] `src/core/audit.ts`, `src/access/index.ts` -- `recordAuditEvent` (insert only); `Actor` type, `actorFromSession`, `AccessRefusedError`, and `withAccess(actor, { permission, action, record }, run)`: refuse -> write refused event, throw; allow -> run in a transaction and write the allowed event in the same transaction (record id may come from the result). Export no update/delete for audit.
- [x] `src/identity/users.ts`, `src/access/users.ts` -- (amended, pass 1) `src/identity/users.ts` holds only the user operations on a transaction (list, get, create, update name/appRole, set active; Zod input; duplicate email names the existing user; last-admin check under `SELECT ... FOR UPDATE`; deactivation deletes sessions) and imports nothing from `src/access/`. `src/access/users.ts` exports the gated `listUsers`, `getUser`, `createUser`, `updateUser`, `setUserActive(actor, ...)` that wrap them in `withAccess` with `user.manage`. `setUserActive` to the state the user already has: return the user unchanged, no event, no session delete.
- [x] `src/access/access-log.ts` -- `listAccessLog(actor, { userId?, recordId? })` through `withAccess` (`access_log.read`, event `access_log.viewed`), newest first, latest 200, joined with actor name/email.
- [x] `app/(staff)/users/actions.ts` -- (amended, pass 1) server actions for add, update, activate/deactivate returning `ActionResult`; `forbidden` code on refusal; revalidate pages. Replaces `src/identity/user-actions.ts` (Identity must not depend on Access).
- [x] `app/(staff)/users/page.tsx`, `users/add-user-form.tsx`, `users/[id]/page.tsx`, `users/[id]/edit-user-form.tsx`, `app/(staff)/access-log/page.tsx`, `app/(staff)/refused.tsx` -- admin screens per DESIGN.md; refusal message for others; user page links to its log (`?record=`) and their actions (`?user=`); log filter form (user select, record id) and record links.
- [x] `src/identity/auth.ts` -- sign-in audit events as in Code Map.
- [x] `tests/integration/permissions.test.ts`, `users.test.ts`, `access-log.test.ts`, `sign-in-audit.test.ts`, `audit-permanent.test.ts` -- every I/O matrix row; full role x permission table; role change and deactivation seen on the user's next `getSession`.
- [x] `tests/e2e/users.spec.ts` -- admin adds interviewer via UI (listed, `user.created` in log); interviewer signs in from captured email, opens `/users` and `/access-log`, both refused; admin filters log by interviewer and sees only their events newest first, including both refusals; sole admin cannot demote self.
- [x] `README.md` -- users, app roles, access log, append-only audit note.
- [x] `eslint.config.mjs` -- (amended, pass 1) `src/core/**`, `src/identity/**`, `src/platform/**` may not import `@/src/access` (dependencies point down); `app/**` also may not import `@/src/core/audit` or reach `src/platform/db` / `src/core/schema` by relative paths (patterns).
- [x] `db/migrations/0002_audit_append_only.sql` (comment only, migration SQL unchanged), `README.md`, `src/access/index.ts` -- (amended, pass 1) say exactly what the trigger blocks: row UPDATE and DELETE; it does not stop TRUNCATE or the table owner disabling the trigger (a separate low-privilege app role is a launch-check item). Give `withAccess` its own JSDoc block (the stacked comment above `assertAccess` belongs to `withAccess`).

**Acceptance Criteria:**
- WHEN an interviewer and an admin each sign in, the hiring dashboard shall show the admin Users and Access log links and pages, and show the interviewer neither.
- WHEN the deployed preview's admin adds a test interviewer, changes their role and deactivates them, the access log shall show each change, and removing their own admin role shall be refused.

## Implementation Notes

- Migrations: `0001_audit_event.sql` (renamed from drizzle-kit's random name; journal tag updated) and `0002_audit_append_only.sql` (trigger raises SQLSTATE 42501 on UPDATE/DELETE).
- `appRoles` moved to `src/core/app-roles.ts` (re-exported by `schema.ts` and `permissions.ts`) so client forms do not bundle Drizzle. `appRoleLabel` moved to `permissions.ts`, re-exported by `session.ts`.
- `withAccess` takes an explicit type argument where `record.id`/`details` are functions of the result (TypeScript cannot infer T from both). `assertAccess` is the permission half on its own; mutating user functions call it before input validation so a refused attempt with bad input is still recorded as a refusal.
- Lock order for E01-REQ-10: active admins (`FOR UPDATE`, ordered by id) first, then the target row, so concurrent changes queue instead of deadlocking.
- Inactive user opening an old link: Better Auth redirects with `error=failed_to_create_session`; the `hooks.after` skips that error so only the `inactive_user` refusal from `session.create.before` is recorded (one event per attempt).
- `/access-log` also calls `listUsers` for the "Done by" select, so each admin view of the log records `access_log.viewed` and `user.listed`.
- `ActionResult` errors carry optional `fields` for per-field form messages.
- E2E: Better Auth allows 5 link opens a minute per path and IP in production builds; `users.spec.ts` retries a 429 link open (never consumed), so the spec takes about a minute.
- Pass 1 amendment: `src/identity/users.ts` now holds `listUsersTx`, `getUserTx`, `createUserTx`, `updateUserTx`, `setUserActiveTx` (each takes a `Tx`) plus schemas, `UserInputError`, `findUserByEmail`, `duplicateEmail`; it imports nothing from `src/access/`. `src/access/users.ts` wraps them in `withAccess`/`assertAccess`. `Tx` moved to `src/platform/db.ts` (re-exported by `src/access`) so Identity can name a transaction without Access. `setUserActiveTx` returns `{ changed: false }` for a no-op; `src/access/users.ts` returns null from `run` (so `withAccess` writes no event, gate unchanged) and hands the user back. Server actions moved from `src/identity/user-actions.ts` to `app/(staff)/users/actions.ts`.
- Lint: page rule uses `regex` patterns so alias and relative imports of `src/platform/db`, `src/core/schema`, `src/core/audit` fail under `app/**`; `src/core/**`, `src/identity/**`, `src/platform/**` fail on `@/src/access*` or relative `../access*`. Checked with throwaway violating files (all reported, then removed).
- Verified locally (after pass 1): typecheck, lint, `npm test` (100 tests: 30 from story 1.1 + 70 new, including the no-op activate/deactivate test; three consecutive green runs), `npm run e2e -- --trace off` (7 passed), `npm run build:worker` (succeeds). Preview manual checks not done (needs deploy and Neon migrations 0001-0002).

**2026-12-14, Neon migrated (before merge).** Applied `0001_audit_event` and `0002_audit_append_only` to the Neon `production` branch (`neondb` on `ep-summer-morning`, the one the preview's Hyperdrive uses) over Neon's HTTPS SQL endpoint, in one transaction, with the same `drizzle.__drizzle_migrations` rows (sha256 of each file, journal `when`) that `drizzle-kit migrate` writes; the existing `0000_init` hash was checked first. Afterwards: ids 1-3 in the migrations table, `audit_event` with its columns, trigger `audit_event_append_only` present. Connection details came from the Neon API (key saved in the cloud environment for `console.neon.tech`).

**2026-12-14, preview manual check, by the hiring manager: all passed.** On the deployed preview the hiring manager added a test interviewer, changed the role, deactivated them, saw each change in the access log, and was refused when removing their own admin role. This is the story's Verify walkthrough and the plan's second acceptance criterion. Recorded afterwards, from the hiring manager's answer relayed through the BMad HQ session (Epic 1 retrospective action A13).

## Plan Change Log

### 2026-12-14 — Review pass 1 (bad_plan)
- **Trigger:** `src/identity/users.ts` and `src/identity/user-actions.ts` imported `src/access/` while `src/access/index.ts` imports `src/identity/` — an upward edge against the spine's "dependencies point down" (UI -> Access -> Identity). The original Code Map put the gated user functions in Identity, so later epics would copy the inversion.
- **Amended:** Code Map (module direction note), tasks for `src/identity/users.ts` + new `src/access/users.ts`, server actions moved to `app/(staff)/users/actions.ts`, lint rule enforcing direction. Folded in this pass's patch findings (no-op activate/deactivate writes no event; accurate append-only wording; `withAccess` JSDoc; wider page import rule).
- **Known-bad state avoided:** domain modules depending on the gate; a two-way Identity <-> Access dependency.
- **KEEP:** everything else from commit `aeb0ae8` — schema, migrations 0001/0002 SQL, `src/core/audit.ts`, `src/core/result.ts`, `src/core/app-roles.ts`, `src/identity/permissions.ts`, `src/access/index.ts` (gate semantics), `src/access/access-log.ts`, sign-in audit in `src/identity/auth.ts` (including the `failed_to_create_session` skip), all pages and forms, the staff nav, every test (adjust imports only), the e2e 429 retry, the README section. Restore them with `git show aeb0ae8:<path>`, then make the amended changes.

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 8 findings — high 0, medium 2, low 4, false 2, maybe-false 0
- findings:
  - `[false]` `[reject]` Second acceptance criterion not met on the deployed preview — names no code defect; the preview deploys only from `main`, so these are the manual post-merge checks listed under Verification.
  - `[low]` `[patch]` Append-only comment and README claim "every client" but row triggers do not stop TRUNCATE or the owner disabling the trigger — real; folded into the pass-1 plan amendment as a wording correction (separate DB role noted for the launch check).
  - `[medium]` `[patch]` `setUserActive` to the current state records `user.reactivated`/`user.deactivated` for a change that never happened (stale tab, second admin) — confirmed at `src/identity/users.ts:254-283`, no `before.active === active` check; folded into the pass-1 amendment.
  - `[medium]` `[bad_plan]` Identity imports Access while Access imports Identity, against the spine's downward dependencies — confirmed; plan Code Map placed gated functions in Identity. Amendment: gated functions in `src/access/users.ts`, actions in `app/(staff)/users/actions.ts`, lint enforces direction.
  - `[false]` `[reject]` A session insert failure redirects with `failed_to_create_session` and is skipped, leaving no event — `internalAdapter.createSession` returns null only when a before-hook returns false (`with-hooks.mjs`: `if (result === false) return null`); an insert failure throws instead, so the skip only covers the already-recorded inactive-user case.
  - `[low]` `[reject]` `/access-log` also records `user.listed` because the "Done by" picker reads every user's name and email — that is a real read of user data, and E01-REQ-13 asks for every read to be recorded; skipping it would need a gate bypass option.
  - `[low]` `[patch]` Stacked JSDoc leaves `withAccess` undocumented — direct correction; folded into the pass-1 amendment.
  - `[low]` `[patch]` Page import rule misses relative paths and `@/src/core/audit` — config-only correction; folded into the pass-1 amendment.

### 2026-12-14 — Review pass (loop 1)
- verdicts: 2 findings — high 0, medium 1, low 1, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` Saving a user with no change to name or app role still ran the UPDATE and recorded `user.updated` with empty from/to — confirmed in `updateUserTx`/`updateUser`; patched: no-op returns the user unchanged with no UPDATE and no event (mirrors `setUserActive`), new integration test "saving the same name and app role changes nothing".
  - `[low]` `[reject]` `/access-log` also needs `user.manage` because the "Done by" picker calls `listUsers` — real only if a future role gets `access_log.read` without `user.manage`; today only admin holds `access_log.read` and it also holds `user.manage`, so nobody meets it, and the fix adds a permission branch to the page. Revisit if the permission table changes.

## Design Notes

- **Gate shape** (later epics copy this):
  ```ts
  const user = await withAccess(actor,
    { permission: "user.manage", action: "user.viewed", record: { type: "user", id } },
    (tx) => tx.query.user.findFirst({ where: eq(schema.user.id, id) }));
  ```
  `record.id` may be a function of the result (create). A refused call never runs `run`.
- **Actor freshness (E01-REQ-09):** the actor is built from `getStaffSession()` on each request, which reads the user row; no cookie cache, so role and active changes apply on the next request.
- **Filters:** "by user" means the actor (who did it, INV-9); "by record" is the record id, so an admin sees changes made to a user via the record filter. The user page links to both.
- **Refusals for validation** (duplicate email, last admin) are not permission refusals and write no event.
- **Unknown-email refusals** store the typed email in `details` so the admin can see attempts; it is not linked to any user.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: no errors
- `npm test` -- expected: all integration tests pass (story 1.1's 30 plus the new ones)
- `npm run e2e -- --trace off` -- expected: all Playwright tests pass
- `npm run build:worker` -- expected: OpenNext Cloudflare build succeeds

**Manual checks (if no CLI):**
- After merge, on the deployed preview: admin adds a test interviewer, changes the role, deactivates them, sees each change in the access log, and is refused when removing their own admin role. Apply migrations 0001-0002 to Neon first.

## Auto Run Result

Status: built

**Summary.** Admins add, change (name, app role) and deactivate/reactivate users; each app role gets exactly the approved permissions; every read or change of protected data passes one gate (`withAccess` in `src/access/`) that checks permission, records refusals, and records allowed reads/changes in the same transaction; sign-ins and refused sign-ins are recorded; the access log lists events newest first, filterable by actor and record; audit events are append-only (no app path; database trigger refuses row UPDATE/DELETE).

**Files changed.**
- `src/core/schema.ts`, `src/core/app-roles.ts`, `db/migrations/0001_audit_event.sql`, `0002_audit_append_only.sql` -- audit table, append-only trigger.
- `src/core/audit.ts`, `src/core/result.ts` -- insert-only audit writes; shared `ActionResult`.
- `src/identity/permissions.ts` -- permission list and approved role table.
- `src/identity/users.ts` -- user operations on a transaction (validation, duplicate email, last admin, session delete).
- `src/access/index.ts`, `src/access/users.ts`, `src/access/access-log.ts` -- the gate and gated user/log functions.
- `src/identity/auth.ts` -- `sign_in.succeeded` / `sign_in.refused` events.
- `src/platform/db.ts` -- `Tx` type.
- `app/(staff)/users/**`, `app/(staff)/access-log/page.tsx`, `app/(staff)/refused.tsx`, `app/(staff)/format.ts`, `app/(staff)/layout.tsx` -- admin screens, refusal page, permission-based nav.
- `eslint.config.mjs` -- pages cannot reach db/schema/audit; core/identity/platform cannot import access.
- `tests/integration/*` (5 new files, helpers), `tests/e2e/users.spec.ts`, `tests/e2e/sign-in.spec.ts` -- coverage of every matrix row.
- `README.md` -- users, roles, access log, append-only scope, Neon migration step.

**Review findings.** Pass 1 (8): 1 bad_plan (Identity imported Access against the spine) -> plan amended, code re-derived; 4 patches folded into the amendment (no-op activate event, append-only wording, `withAccess` JSDoc, wider page import rule); rejected: preview AC not yet run (manual post-merge check, no code defect), `failed_to_create_session` skip (false: null only from the before-hook), `user.listed` on log view (a real read of user data, REQ-13). Pass 2 (2): 1 medium patched (no-op user save); 1 low rejected (log page also needs `user.manage`, unreachable with today's table). Deferred: none. Patched by verdict this pass: medium 1.

**Follow-up review recommended:** false (one medium patched, no high).

**Verification.** `npm run typecheck && npm run lint` clean; `npm test` 101/101; `npm run e2e -- --trace off` 7/7 (on the installed Chromium 1243 via a temporary symlink, since the pinned 1259 build cannot be downloaded here); `npm run build:worker` succeeds.

**Residual risks.**
- Not yet run on the deployed preview: apply migrations 0001-0002 to Neon, then the story's Verify walkthrough (add a test interviewer, change role, deactivate, see each in the log, refused removing own admin role).
- The append-only trigger does not stop TRUNCATE or the table owner disabling it; a separate low-privilege database role for the app belongs to the launch check.
- E2E takes about a minute because Better Auth rate-limits link opens (5/min/IP); the spec waits and retries on 429.
