---
title: 'Migrations run in CI before each preview deploy'
type: feature
ticket: '2'
created: '2026-12-14'
status: done
baseline_revision: 'f859853513c5c496bef58373db79e550da7b19e2'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [.github/workflows/deploy-preview.yml, drizzle.config.ts, db/migrations/meta/_journal.json, src/platform/connection.ts]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** INV-10; Epic 2 retro A1, F-P1; Epic 1 retro A12

**Problem:** Migrations reach Neon by hand, three different ways, and one was applied twice (F-P1). Drizzle's migrator compares only the newest row's `created_at` with each journal `when`, so it cannot catch a duplicate, a gap, or an edited file.

**Approach:** A checked migration runner (`npm run db:migrate`) takes an advisory lock, checks the database history against the repo journal by hash and `when`, prints applied and pending, applies with drizzle-orm's `migrate()` on the same connection, and re-checks. A new `migrate` job in the `preview` environment runs it between `test` and `deploy`, check-only until a follow-up PR turns apply on.

## Boundaries & Constraints

**Always:** INV-10: non-local hosts use `sslmode=verify-full`, also when the URL says `require`. Never print the URL, user or password. Refuse Neon pooler hosts. Refuse a missing `drizzle.__drizzle_migrations` table unless `--init` is given (local fresh databases only; CI never passes it). The deploy job needs `migrate`. Workflow-level concurrency stays `cancel-in-progress: false`.

**Never:** No change to migration files, the journal, or snapshots. No CI step that reaches Neon other than this job. No Neon API calls, no Neon branch rehearsal, no throwaway migration against Neon. No change to the test job, deploy steps or deploy secrets. No change to `connectionStringFor`'s behavior for the app. No GitHub settings or secrets changed by the build. Opening the apply-on PR (prepared only, on BMad HQ's word).

**Decisions (hiring manager via BMad HQ, 2026-12-14):** secret `NEON_MIGRATE_DATABASE_URL` (direct, non-pooled, branch `production`); proof plan A: merge check-only (`MIGRATE_APPLY: "false"`), then a one-line PR sets it to `"true"`.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| F-P1 | Up to date | Rows for every journal entry | Lists applied; "nothing pending"; exit 0 | No error expected |
| F-P1 | Neon shape | Rows ids 1-7 and 9 for 0000-0003, 0005-0008 | Passes; nothing pending | No error expected |
| A1 | Pending, apply on | One extra fixture migration | Prints it pending; applies; after-check passes | No error expected |
| A1 | Pending, check-only | Same, `--check-only` | Prints it pending; writes nothing | Exit 1 "pending while apply is off" |
| F-P1 | Unknown row | Row hash in no journal entry | No change | Exit 1, names the row id |
| F-P1 | Gap | 0006 row missing, 0008 present | No change | Exit 1, names 0006 |
| F-P1 | Duplicate | 0007 row twice | No change | Exit 1, names 0007 |
| F-P1 | Edited file | Applied file hash differs | No change | Exit 1, names the row |
| F-P1 | No table | Empty database, no `--init` | Nothing created | Exit 1 |
| A1 | Failing SQL | Fixture migration with bad SQL | Row absent; earlier state intact | Exit 1 |
| INV-10 | Pooler / TLS | `-pooler` host; `sslmode=require` | Refused before connecting; `require` upgraded to `verify-full` | Exit 1 for pooler |
| A1 | No secret | Empty URL in CI | Step fails naming `NEON_MIGRATE_DATABASE_URL` | Deploy skipped |

</frozen-after-approval>

## Code Map

- `node_modules/drizzle-orm/pg-core/dialect.js` ~44-70 -- `migrate()`: CREATE SCHEMA/TABLE IF NOT EXISTS, reads newest row by `created_at`, applies all later journal entries in one transaction, inserts `(hash, created_at)`.
- `node_modules/drizzle-orm/migrator.js` -- `readMigrationFiles`: hash = sha256 of the whole file text; `folderMillis` = journal `when`. Reuse it.
- `tests/integration/global-setup.ts` -- migrates the shared test DB with `migrate()` from `db/migrations`; leave as is.
- `tests/integration/test-env.ts` -- `TEST_DATABASE_URL`; user `hd` can create databases.
- `src/platform/connection.ts` -- `connectionStringFor`; keep; the runner adds its own `require` upgrade.
- `eslint.config.mjs` -- `pg` and `drizzle-orm/node-postgres` allowed only in `src/platform/**`; scripts/ and tests/ are unrestricted.
- `tsconfig.json` -- `moduleResolution: bundler`, no `allowImportingTsExtensions`.
- `.github/workflows/deploy-preview.yml` -- header comment "Nothing here migrates" to update.
- `README.md` -- lines 133, 152-155 ("CI never migrates"), 157-162, 173.

## Tasks & Acceptance

**Execution:**
- [x] `src/platform/migrations.ts` -- `readRepoMigrations(folder)` (tags from journal + `readMigrationFiles`), pure `checkHistory(rows, migrations)` → `{applied, pending}` or error list; `migrationUrl(url)` (refuse `-pooler`, upgrade weak/`require`/`verify-ca` to `verify-full`, local untouched); `runMigrations({url, folder, apply, init, log})` on one `pg.Client`: `SET lock_timeout '10s'`, `statement_timeout '5min'`, `pg_advisory_lock`, check, print, `migrate()` when pending and apply, re-check, unlock, end.
- [x] `scripts/migrate.ts` -- CLI: reads `DATABASE_URL`, flags `--check-only`, `--init`; prints `Database: <db> on <host>`; exit code; run with plain `node` (type stripping).
- [x] `package.json` -- `db:migrate` → `node scripts/migrate.ts`; add `yaml` (2.9.1) devDependency.
- [x] `tsconfig.json` -- `allowImportingTsExtensions: true` so the script imports `.ts` paths Node can run.
- [x] `.github/workflows/deploy-preview.yml` -- `migrate` job: needs test, environment preview, timeout 10, main guard, secret-present step, `npm ci`, `MIGRATE_APPLY: "false"` switch; deploy needs migrate; header comment.
- [x] `tests/integration/migrations.test.ts` -- scratch database; every matrix row; output has no user/password; workflow wiring parsed with `yaml`.
- [x] `README.md` -- CI migration job, secret and its setup steps, apply switch, failure runbook, expand-first rule, `--init` for a fresh local DB, "CI never migrates" removed.
- [x] Prepare (do not open) the apply-on change: saved as `story-migrations-run-in-ci-before-each-preview-deploy-apply-on.patch` beside this plan (switch plus its test assertion); applied with `git apply` on a new branch when BMad HQ asks.

**Acceptance Criteria:**
- WHEN code is pushed to main, the workflow shall run migrate after test and deploy only after migrate succeeds.
- IF the migrate job runs off main, THEN it shall stop before any step that has the database URL.
- `npm run db:migrate` shall run the checked runner, not `drizzle-kit migrate`.

## Implementation Notes

- **Runner** (`src/platform/migrations.ts`): `readRepoMigrations`, pure `checkHistory`, `migrationUrl`, `runMigrations`, plus `describeTarget`, `isLocalUrl` and `redact` helpers. `checkHistory` also refuses (a) a journal whose `when` does not strictly increase (drizzle's `migrate()` would silently skip such an entry) and (b) rows recorded out of journal order. Mismatch messages distinguish "hash differs from <tag>.sql" (edited file: `created_at` matches an entry), "created_at differs" (hash matches) and "unknown migration". The advisory lock key is `hashtext('hiring-dashboard:migrations')`. `--init` is refused for non-local hosts. `-pooler` is detected on the first host label.
- **CLI** (`scripts/migrate.ts`): rejects unknown flags; prints `Database: <db> on <host>` and `Mode:`; every printed line and error passes through `redact()` (URL, user, password, raw and URL-decoded), because pg's auth error names the user (`password authentication failed for user "…"`). Runs under plain `node` 22.23 (type stripping, no warning printed).
- **Workflow**: `deploy.needs` is `[test, migrate]` (deploy steps untouched). The secret is only in the env of two steps (`Database secret present`, `Migrate`), both after the main guard; `MIGRATE_APPLY` is job-level env. The apply-on change is the one line `MIGRATE_APPLY: "false"` → `"true"`.
- **Tests** (`tests/integration/migrations.test.ts`, 29 tests): a template database is migrated by the CLI itself with `--init` as a throwaway login role `mig_probe_q7x` (distinctive user/password, to prove neither is printed); each case copies it into a scratch database. Every matrix row is covered; "no change" is asserted as identical history rows + table list before/after. The "No secret" row runs the workflow step's own shell with an empty `DATABASE_URL`. The pooler row asserts the refusal message (the host is unresolvable, so a connect attempt would give a different error).
- **Also changed**: `drizzle.config.ts` comment only (says `db:migrate` is the checked runner now); behavior unchanged. `yaml` 2.9.1 added as an exact devDependency (it was already in the tree transitively).
- **Verification (2026-12-14, local Postgres 16)**: `npm run typecheck && npm run lint` clean; `npx vitest run tests/integration/migrations.test.ts` 29/29; `npm test` 30 files / 377 tests pass; `npm run db:migrate -- --init` on an empty local DB applied 8, then `-- --check-only` printed `Applied (8): 0000_init, … 0008_document_text` / `Pending: nothing pending`, exit 0. Not verified: against Neon (no network; out of scope) or in GitHub Actions.
- **Review fixes (2026-12-14)**: `migrationUrl` now forces `sslmode=verify-full` for every non-local URL (so `no-verify` and unknown modes no longer pass; tests added). The `finally` block ignores an unlock or `end()` failure so the original error propagates, and `client.end()` still runs. The missing-table error now says `--init` is for fresh local databases and points remote ones to README "Deploy the preview", step 2. That step now says CI checks/applies for the existing preview database, and a brand-new remote database is bootstrapped once with `npx drizzle-kit migrate`. `engines.node` is `>=22.18` (package.json and the lockfile root); the README says "Node 22.18 or later". Migration tests: 31/31.
- **Left undone**: preparing branch `claude/story-6-2-apply-on` (coordinator does it).

- **2026-12-14, first CI run on main (check-only).** PR #23 merged (99325f4) after the hiring manager added `NEON_MIGRATE_DATABASE_URL` to the `preview` environment. Run 49391753946 passed test, migrate and deploy. The Migrate step printed `Mode: check only`, `Applied (8): 0000_init … 0008_document_text` (no 0004), `Pending: nothing pending`, `Done: nothing to do.` Nothing was written to Neon. Relayed by BMad HQ.
- **2026-12-14, apply switched on.** With the hiring manager's approval (via BMad HQ), branch `claude/story-6-2-apply-on` applies the prepared patch: `MIGRATE_APPLY` `"false"` → `"true"`, its test assertion, and the README and workflow comment wording. The first run after that merge should print `Mode: apply`, the same `Applied (8)`, `Pending: nothing pending`, `Done: nothing to do.`; the first real apply is the next migration.

- Apply on, verified (hiring manager, 2026-12-14): PR #24 merged as b04afbc. CI run 49394967388 passed test, migrate and deploy; the Migrate step printed Mode: apply, Applied (8) 0000-0008 (no 0004), Pending: nothing pending, Done: nothing to do. From now on, migrations reach Neon only through this CI step; the SQL Editor is no longer used for them.

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens), 2026-12-14:** 6 findings: high 0, medium 2, low 4 (2 rejected), false 0, maybe-false 0. Routes: 4 patch, 0 defer, 2 rejected.

| Finding | Verdict | Route | Evidence / action |
|---|---|---|---|
| `migrationUrl` lets `sslmode=no-verify` through (INV-10) | medium | patch | pg-connection-string 2.14.1 maps `no-verify` to `rejectUnauthorized: false`; fix: force `verify-full` unless already set; tests added. |
| Unlock failure in `finally` hides the original error | medium | patch | A dropped connection makes the unlock query throw and replace the real error; fix: swallow unlock failure, still `end()`. |
| README bootstrap of a new Neon DB dead-ends (`--init` refused remotely) | low | patch | Error and README step 2 pointed at a refused flag; reworded, bootstrap of a brand-new remote DB documented as a one-time `drizzle-kit migrate`. |
| Plain `node` on `.ts` needs Node 22.18+ | low | patch | `engines.node` raised to `>=22.18`; README updated. |
| Some matrix rows check `runMigrations` rejection, not CLI exit code | low | rejected | The CLI maps every rejection through one `try/catch` to exit 1, already exercised by the unknown-row and no-table CLI tests; extra tests add no new path. |
| Wrong-password test depends on local `pg_hba` | low | rejected | CI's postgres:16 and the README's local role use password auth; a trust setup is unlikely in everyday use and the test still passes in CI. |

## Design Notes

History rule (rows in id order): each row must match exactly one journal entry on hash and `created_at == when`; no entry matched twice; matched entries must be a prefix of the journal; pending = the rest. Ids may skip (Neon's 8 was deleted). The runner skips `migrate()` when nothing is pending, so check-only and apply runs on an up-to-date database write nothing.

Check-only output (expected first CI run):
```
Database: neondb on ep-summer-morning-….neon.tech
Applied (8): 0000_init … 0008_document_text
Pending: nothing pending
```

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/integration/migrations.test.ts` -- expected: all pass
- `npm test` -- expected: full suite passes
- `DATABASE_URL=<local scratch> npm run db:migrate -- --check-only` -- expected: prints applied list and "nothing pending"
