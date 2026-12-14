---
id: 2
type: story
title: "Migrations run in CI before each preview deploy"
parent: epic-records-and-safeguards
covers: []
invariants: [INV-10]
context: [.github/workflows/deploy-preview.yml, drizzle.config.ts, db/migrations/meta/_journal.json, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md]
after: []
refined: false
hitl: true
risk: high
---

# Migrations run in CI before each preview deploy

## Description

On every push to main, a `migrate` job in the GitHub `preview` environment checks the preview database's migration history against the repo, prints what is pending, applies it, and only then lets the preview deploy, so no one runs migrations by hand (Epic 2 retro A1, F-P1). Person step: the hiring manager adds the Neon connection URL as a `preview` environment secret by hand.

## Requirements

- **Job order (A1):** WHEN code is pushed to main, the deploy workflow shall run the migrate job after the test job passes.
- **Deploy waits (A1):** The deploy workflow shall start the deploy job only after the migrate job succeeds.
- **Main only (A12):** IF the migrate job runs from a branch other than main, THEN the migrate job shall stop before connecting to the database.
- **Environment:** The migrate job shall run in the GitHub `preview` environment and read the URL only from its environment secret.
- **No secret (A1):** IF the database URL secret is empty, THEN the migrate job shall fail with a message naming the missing secret.
- **History check (F-P1):** Before applying anything, the migration runner shall compare every database migration row with the repo journal by hash and `when`.
- **Unknown row refused:** IF a database row's hash and `when` match no repo migration, THEN the migration runner shall fail without applying anything.
- **Gap refused:** IF a repo migration older than the newest applied row has no database row, THEN the migration runner shall fail without applying anything.
- **Duplicate refused:** IF two database rows carry the same hash and `when`, THEN the migration runner shall fail without applying anything.
- **Changed file refused:** IF an applied migration's file in the repo no longer hashes to its database row, THEN the migration runner shall fail without applying anything.
- **Pending printed:** WHEN the history check passes, the migration runner shall print each applied and each pending migration tag before applying.
- **Nothing pending:** IF no migration is pending, THEN the migration runner shall print "nothing pending" and change nothing.
- **Apply:** WHEN migrations are pending, the migration runner shall apply them in journal order with Drizzle's migrator, writing the rows `drizzle-kit migrate` writes.
- **One runner at a time:** The migration runner shall hold a Postgres advisory lock from the history check until the after-check ends.
- **After-check:** WHEN applying ends, the migration runner shall re-run the history check and fail unless nothing is pending.
- **Failure stops deploy (A1):** IF a migration fails, THEN the deploy workflow shall fail and skip the deploy job.
- **Encrypted (INV-10):** The migration runner shall connect to any non-local host with verified TLS.
- **No secret printed:** The migration runner shall never print the connection URL, user or password.
- **One method:** `npm run db:migrate` shall run the same checked migration runner that CI runs.
- **README (A1):** The README shall describe the CI migration job, the secret, the dry run, and what to do when the history check fails.

## Invariants & Boundaries

- Binding invariants: `INV-10` (Data protected)
- Must not change: the test job, the deploy job's steps, the main-only rule, or the deploy secrets.
- Must not change: any migration file, the journal, or the existing rows in `__drizzle_migrations`.
- Boundary: the lift of story 1.3's "Never: CI steps that migrate Neon" covers only this migrate job, and only migrations from the repo.
- Boundary: no throwaway or test migration is ever applied to the Neon `production` branch.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Nothing pending | Test Postgres migrated to the repo head | "nothing pending"; rows unchanged | Integration test |
| Neon history shape | Rows for 0000-0003, 0005-0008 with ids 1-7 and 9 | Passes; nothing pending | Integration test (ids skip 8) |
| Apply | Fixture folder with one extra migration | Prints it as pending; applies it; after-check passes | Integration test |
| Unknown row | Extra row with a hash not in the repo | Fails; no schema change | Negative integration test |
| Gap | Row for 0008 but none for 0006 | Fails; no schema change | Negative integration test |
| Duplicate | 0007's row twice | Fails; no schema change | Negative integration test |
| Changed file | Applied file edited after apply | Fails; no schema change | Negative integration test |
| Failing migration | Fixture migration with bad SQL | Exits non-zero; its row absent; earlier state intact | Negative integration test |
| Job wiring | Workflow file | migrate needs test; deploy needs migrate; `preview` env; main guard | Workflow test (parses YAML) |
| Secret not printed | Runner output in every case above | No URL, user or password | Integration test |

Verify: After merge, the first `Deploy preview` run on main shows the migrate job listing 0000-0003 and 0005-0008 as applied and "nothing pending", then the deploy job runs.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- retrospective — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md, Action items A1; Findings F-P1
- plan — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/tickets/story-accounts-hardening-after-the-epic-1-retrospective-plan.md, Never
- plan — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-bring-in-hires-under-way-plan.md, "Neon migrated" and "duplicate 0007 record removed"
- plan — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-find-a-candidate-plan.md, "Neon migrated"

## Notes

- Decision: 2026-12-14 the hiring manager chose option A (migrations run in CI), relayed by BMad HQ; build it before the next migration.
- Decision: 2026-12-14 the hiring manager adds the Neon connection URL as a secret of the GitHub `preview` environment by hand (person step).
- Decision: 2026-12-14 lifts story 1.3's 'Never: CI steps that migrate Neon' for this story only, per the hiring manager's Q1 answer.
- Source conflict: the entry's verify line says "Drizzle matches hashes and `when`". Drizzle's migrator reads only the newest row's `created_at` and applies every journal entry with a later `when`; it never checks hashes or gaps. This story adds that check itself.
- Target: Neon project `hiring-dashboard`, branch `production`, database `neondb`, endpoint `ep-summer-morning`: the origin of Hyperdrive `hiring-dashboard-preview`. Not the Neon branch named `preview`.
- Assumption: secret name `NEON_DATABASE_URL`, holding the direct (non-pooled) connection string for the target above, owner role.
- Assumption: proof plan is local tests plus a nothing-pending first run after merge; the first real apply is the next story that adds a migration, watched by the hiring manager.
- Open question: the hiring manager picks the proof plan (see the BMad HQ message).
- High-risk check beyond criteria: before the first run, the hiring manager confirms in the Neon console that the secret's host is `ep-summer-morning` without `-pooler`.
