---
title: 'Admin manages users and app roles, and every access is recorded'
type: feature
ticket: '2'
created: '2026-12-14'
status: in-review
baseline_revision: 'decb3b5d874a18d260aa554a562f92744e454b89'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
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
- [x] `src/identity/users.ts` -- `listUsers`, `getUser`, `createUser`, `updateUser` (name, appRole), `setUserActive`, all through `withAccess` with `user.manage`; Zod input; duplicate email names the existing user; last-admin check under `SELECT ... FOR UPDATE` of active admins; deactivation deletes the user's sessions.
- [x] `src/access/access-log.ts` -- `listAccessLog(actor, { userId?, recordId? })` through `withAccess` (`access_log.read`, event `access_log.viewed`), newest first, latest 200, joined with actor name/email.
- [x] `src/identity/user-actions.ts` -- server actions for add, update, activate/deactivate returning `ActionResult`; `forbidden` code on refusal; revalidate pages.
- [x] `app/(staff)/users/page.tsx`, `users/add-user-form.tsx`, `users/[id]/page.tsx`, `users/[id]/edit-user-form.tsx`, `app/(staff)/access-log/page.tsx`, `app/(staff)/refused.tsx` -- admin screens per DESIGN.md; refusal message for others; user page links to its log (`?record=`) and their actions (`?user=`); log filter form (user select, record id) and record links.
- [x] `src/identity/auth.ts` -- sign-in audit events as in Code Map.
- [x] `tests/integration/permissions.test.ts`, `users.test.ts`, `access-log.test.ts`, `sign-in-audit.test.ts`, `audit-permanent.test.ts` -- every I/O matrix row; full role x permission table; role change and deactivation seen on the user's next `getSession`.
- [x] `tests/e2e/users.spec.ts` -- admin adds interviewer via UI (listed, `user.created` in log); interviewer signs in from captured email, opens `/users` and `/access-log`, both refused; admin filters log by interviewer and sees only their events newest first, including both refusals; sole admin cannot demote self.
- [x] `README.md` -- users, app roles, access log, append-only audit note.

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
- Verified locally: typecheck, lint, `npm test` (99 tests: 30 from story 1.1 + 69 new, three consecutive green runs), `npm run e2e -- --trace off` (7 passed), `npm run build:worker` (succeeds). Preview manual checks not done (needs deploy and Neon migrations 0001-0002).

## Plan Change Log

## Review Triage Log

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
