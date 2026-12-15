---
title: 'Launch check before the first real applicant'
type: feature
ticket: '3'
created: '2026-12-14'
status: done
baseline_revision: '8345a5ec719230b05acedadf8e419533186bacda'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, db/migrations/0002_audit_append_only.sql, src/identity/session.ts, src/access/import.ts, tests/integration/global-setup.ts, README.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** INV-9, INV-10, INV-11; E01-REQ-15; AD-12, AD-19; Epic 1 retro A1, A2, A3, A11; Epic 2 retro A2, F-R3; deferred `importResult` log line

**Problem:** Real applicant data needs AD-12's launch check, but nothing records it: the app signs in to Neon as the table owner (can `TRUNCATE` the audit log), backups are unverified, the old Worker remains, and several log lines can write a failed query's parameters (names, emails) to Cloudflare's logs.

**Approach:** Ship what code can: an app role by migration (grants only, `NOLOGIN`), the integration suite running as that role, error logs reduced to the error's name and code, a stricter banner gate, the production cron, runbooks, and a dated launch-check record. Every Cloudflare, Neon or GitHub change is a numbered person step in that record.

## Boundaries & Constraints

**Always:** INV-9: the audit table stays append-only; the app role gets only `SELECT, INSERT` on `audit_event`. INV-10: never print secrets, connection strings or the role's password. Migration follows README "Expand first": the running Worker (owner role) keeps working. AD-15: logs carry ids, enums, counts and error names only.

**Never:** change Cloudflare, Neon or GitHub settings (person steps only); rewrite or delete audit rows, except migration 0010's one-time masking of older typed sign-in addresses (hiring manager, Q3, 2026-12-14); commit real applicant data; change what the app shows besides the banner rule; touch the sweep batch or import limits; story 6.1's admin lock work.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-15 | Banner date | unset, blank, `yes`, `2026-13-40`, `2026-12-20` | banner, banner, banner, banner, none | Invalid → banner stays |
| INV-9 | App role on `audit_event` | `TRUNCATE`, `UPDATE`, `DELETE`, `ALTER TABLE … DISABLE TRIGGER` | each refused | `42501` / must be owner |
| INV-9 | App role grants | every table in `public` | full DML except `audit_event` (`SELECT, INSERT`); owns none | Catalog test fails on a new ungranted table |
| INV-9 | Suite as app role | `npm test` with the app pool as `hiring_app` | passes | Reset uses an owner pool |
| AD-15 | Import save query error | trigger raises on `person` insert, CSV has name + email | log has `DrizzleQueryError`, no name or email | answer unchanged (`save_failed`) |
| INV-9 | Masking (Q3) | older `sign_in.refused` rows with full typed addresses | masked as `maskEmail`; one `audit_event.redacted` with the count; trigger back on; rollback leaves all as was | Owner-only; app role cannot lift the trigger |
| AD-15 | Any logged failure | error with PII in message | log fields: name, Postgres code only | — |

</frozen-after-approval>

## Code Map

- `db/migrations/0009_app_role.sql` (new, via `drizzle-kit generate --custom --name app_role`) -- idempotent `CREATE ROLE hiring_app NOLOGIN`; grants; default privileges for future tables.
- `tests/integration/global-setup.ts` -- after migrate: `ALTER ROLE hiring_app LOGIN PASSWORD` (test-only) on the local cluster.
- `tests/integration/test-env.ts`, `setup-env.ts`, `helpers.ts` -- app URL as `hiring_app`; `resetDatabase` and owner-only SQL use an owner pool.
- `tests/integration/audit-permanent.test.ts` -- trigger tests run on the owner pool; new app-role refusals and catalog test.
- `src/identity/session.ts:50` `isLaunchChecked` -- valid `YYYY-MM-DD` only; test in `tests/integration/not-indexed.test.ts`.
- `src/core/log.ts` (new) `errorFields(error)` -- `{ error: name, code? }`; used by every `console.error` that passed `error.message` or the error: `src/access/import.ts:114`, `src/access/documents.ts:90,98`, `src/identity/actions.ts`, `src/identity/auth.ts` (2), `src/identity/sign-in.ts`, `src/core/audit.ts`, `app/files/[token]/route.ts`, `app/(staff)/roles/actions.ts`, `app/(staff)/roles/[roleId]/applications/[applicationId]/document-actions.ts` (2), `app/applications/[applicationId]/documents/route.ts`.
- `wrangler.jsonc` -- top-level `triggers.crons` `*/15 * * * *` (production config, F-R3).
- `README.md` -- app role section, local role needs `createrole`, settings row for `LAUNCH_CHECK_DATE`.
- `docs/runbooks/` (new) -- `app-database-role.md`, `restore-test.md`.
- `docs/launch-check/launch-check-record.md` (new) -- dated record, nine items, evidence, results, person-step checklist.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/log.ts` + call sites -- error name and code only -- AD-15, item 9
- [x] `tests/integration/log-fields.test.ts` -- helper test; import save query error leaks no name/email; source scan forbids `.message`/raw error in `console.*`
- [x] `src/identity/session.ts` + test -- valid date only
- [x] `db/migrations/0009_app_role.sql` + journal/snapshot -- app role
- [x] test harness runs as `hiring_app`; `audit-permanent.test.ts` app-role cases
- [x] `wrangler.jsonc` -- production cron
- [x] `README.md`, runbooks, launch-check record with person steps
- [x] `db/migrations/0010_mask_sign_in_addresses.sql` + `tests/integration/mask-migration.test.ts` -- Q3 masking (added after the hiring manager's answer)

**Acceptance Criteria:**
- WHEN the full integration suite runs, the app pool shall connect as `hiring_app`.
- The launch-check record shall list each of the nine items with evidence, result and date, and one numbered person-step checklist.

## Implementation Notes

- Closed 2026-12-15: every launch-check item is recorded as passed, waived or accepted in docs/launch-check/launch-check-record.md (PRs #35, #36, #56); launch date 2026-12-15.

- 2026-12-14 (planning): the implementer does the code tasks and the README's code-facing lines (local `createrole`, app role paragraph in "Audit events are append-only", `LAUNCH_CHECK_DATE` row). The orchestrator writes `docs/runbooks/` and `docs/launch-check/` (they carry the read-only evidence gathered in planning).
- 2026-12-14 (implementer): all code tasks done; drizzle-kit named the custom migration `0008_…`, renamed to `0009_app_role` per README and `0008_snapshot.json` restored. `DrizzleQueryError.name` is "Error", so `errorFields` falls back to the constructor name. Every `console.*` with an error in `src/`, `app/` and `worker.ts` uses `errorFields`, not only the listed sites. `send-failure.test.ts` expectation changed to the name only.
- 2026-12-14 (orchestrator): added `0010_mask_sign_in_addresses` (renamed from drizzle's `0009_…`, `0009_snapshot.json` restored, new `0010_snapshot.json`) and `mask-migration.test.ts`; masked only `sign_in.refused` rows with reason `unknown_or_inactive_email` and a string `email` not already containing `***` (`user.created` rows of the first admin keep their staff address, outside A11). `migrations.test.ts` counts moved to 10 migrations and the fixture renamed `0011_fixture`. Local `hd` made superuser to match CI so `migrations.test.ts` runs here.
- Verification 2026-12-14: typecheck, lint, `drizzle-kit check` clean; `npm test` 32 files, 417 tests pass (app pool as `hiring_app`); `npm run build:worker` builds.

- 2026-12-14 (follow-up, branch `claude/story-6-3-error-log-fix`): BMad HQ decided, under the hiring manager's standing instruction, to fix the deferred Next.js logging gap before launch as part of item 9, in a separate PR. Built a log guard in `src/core/log.ts` (`installLogGuard`, `guardLogArg`): wraps the console's methods once; an error argument, or a plain object holding one, becomes `errorFields` plus Next's `digest`; query text in a string is cut. Installed at module scope in `worker.ts` (Cloudflare) and in `instrumentation.ts` `register()` under `next start` (not `next dev`). Chosen over `onRequestError`, which runs beside Next's own `console.error(err)` and cannot stop it (`next/dist/server/app-render/create-error-handler.js`). Tests: integration (a real failed query holding a search term and an email, logged as Next does), worker entry installs the guard, e2e reads the `next start` server's log after a role page fails on a term-and-email id. Deferred entries for this gap and the fixed `importResult` line removed.

## Plan Change Log

- 2026-12-14: the hiring manager answered Q1-Q5 (relayed by BMad HQ). Q3 = mask older typed sign-in addresses once before launch; the frozen **Never** line and the I/O matrix were amended to admit migration 0010 (the hiring manager's own renegotiation). Q2 = stay on Neon Free with a weekly manual snapshot (accepted deviation; runbook and record changed, no code). KEEP: everything else in the plan.

## Review Triage Log

- 2026-12-14, pass 1 (lens: quick). Verdicts: high 0, medium 2, low 4, false 0, maybe-false 0.
  - medium, patch: `src/core/log.ts` `kindOf` used the class name, which the production build minifies (`class a extends Error` in `.open-next`), so a failed query would log `error: "a"`. Fixed: `instanceof DrizzleQueryError` from `drizzle-orm/errors`; test builds a real `DrizzleQueryError`; an unnamed other class logs "Error".
  - medium, defer: errors that pages re-throw are logged by Next.js with their message (query values). Not caused by this diff (pre-existing logging path), but item 9's wording claimed more than the code does. Record item 9 narrowed to the app's own log calls with the residual gap stated; deferred to `_bmad-output/deferred-work.md`.
  - low, patch: launch-check record items lacked a date and evidence for pending items. Added an "Assessed" column and evidence text for items 2b and 8; item 9 result made concrete.
  - low, patch: the rollback test never made the migration fail. Rewritten: a temporary trigger refuses the `audit_event.redacted` insert, the whole migration runs and fails, rows stay unmasked, no event, append-only trigger on.
  - low, patch: 0010 skipped any old address containing `***`. Filter now skips only the exact masked forms (`^.?\*\*\*(@[^@]*)?$`); test covers `a***b@example.org`.
  - low, patch: runbook's CLI alternative put the `hiring_app` password on a command line, and P14's CLI alternative made the date a secret. Both CLI alternatives removed; dashboard steps only.
- Post-patch verification: lint, typecheck clean; `npm test` 32 files, 417 tests pass; `npm run build:worker` builds; e2e 14 passed (run before the patches, which touch no page).

## Design Notes

Role by SQL, not console: Neon gives console/API roles `neon_superuser` (neon.com/docs/manage/roles). `NOLOGIN` in the migration keeps the password out of the repo; the hiring manager runs `ALTER ROLE hiring_app WITH LOGIN PASSWORD '…'` and points Hyperdrive at it. CI's `hd` is a superuser; local `hd` needs `createrole` (README).

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hiring_app;
REVOKE UPDATE, DELETE ON audit_event FROM hiring_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hiring_app;
```

Consolidate the logging: one helper replaces eleven hand-written variants, and a source-scan test stops new ones.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npm test` -- expected: all pass, as `hiring_app`
- `npm run build:worker` -- expected: builds (wrangler config valid)
