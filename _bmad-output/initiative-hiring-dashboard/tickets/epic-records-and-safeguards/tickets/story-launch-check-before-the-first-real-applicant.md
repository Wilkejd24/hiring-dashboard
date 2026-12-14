---
id: 3
type: story
title: "Launch check before the first real applicant"
parent: epic-records-and-safeguards
covers: []
invariants: [INV-9, INV-10, INV-11]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions-retrospective.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md, _bmad-output/deferred-work.md, docs/brand/DESIGN.md]
after: []
refined: false
hitl: true
risk: high
---

# Launch check before the first real applicant

## Description

The hiring manager and the developer run one launch check that confirms every item AD-12 requires before real applicant data enters the app, and the app's test-data banner comes off only when it passes (Epic 2 retro A2). The developer ships the code, the runbooks and a dated launch-check record with evidence slots; the hiring manager makes the Cloudflare, Neon and GitHub changes from one numbered person-step checklist, runs the restore test and the near-limit ZIP import, and sets the launch-check date.

## Requirements

Launch-check record

- **Record:** The launch-check record shall list each of the nine items below with its evidence, its result and the date it was checked.
- **Banner gate (E01-REQ-15):** IF any launch-check item has no passing result, THEN the hiring manager shall leave the launch-check date unset.
- **Banner off:** WHEN the launch-check date is set to a valid calendar date, the hiring dashboard shall show no test-data banner.
- **Bad date:** IF the launch-check date is not a valid `YYYY-MM-DD` date, THEN the hiring dashboard shall keep showing the test-data banner.

Item 1 — low-privilege database role (Epic 1 A1, INV-9)

- **App role:** The database shall hold a separate app role that owns no table.
- **No truncate:** IF the app role runs `TRUNCATE` on `audit_event`, THEN the database shall refuse it.
- **No rewrite:** IF the app role runs `UPDATE`, `DELETE` or `ALTER TABLE` on `audit_event`, THEN the database shall refuse it.
- **App works:** WHILE the app connects as the app role, the integration suite shall pass.
- **Live app:** The live Worker's Hyperdrive connection shall sign in as the app role.

Item 2 — backups, restore, TLS (Epic 1 A2, INV-10, INV-11)

- **Backups:** The live database shall have the backup the hiring manager chose: a manual snapshot each week (Decision 2026-12-14, an accepted deviation from daily).
- **Restore tested:** WHEN the hiring manager restores a backup to a new branch, the restored branch shall answer the runbook's row-count check.
- **TLS only:** IF a client connects to Neon without TLS, THEN Neon shall refuse the connection.

Item 3 — old Worker (Epic 1 A3)

- **Removed:** The Cloudflare account shall hold no Worker named `hiring-dashboard` that is not this app.

Item 4 — older sign-in address rows (Epic 1 A11)

- **Erasure rule:** The launch-check record shall state the hiring manager's dated rule for audit rows that hold a full typed sign-in address.
- **Masked once:** WHEN the masking migration runs, every older `sign_in.refused` row's typed address shall read in the `j***@domain` form.
- **Masking recorded:** WHEN the masking migration runs, the access log shall gain one entry giving the count of rows masked.
- **Still append-only:** WHEN the masking migration finishes, the database shall refuse row `UPDATE` and `DELETE` on `audit_event` again.

Item 5 — Google Vision terms (AD-19)

- **Terms accepted:** The launch-check record shall hold the hiring manager's dated acceptance of Vision's data-usage terms, or the Vision key shall be unset.

Item 6 — encryption at rest (INV-10)

- **At rest:** The launch-check record shall cite each provider's statement that R2 and Neon encrypt stored data.

Item 7 — text sweep cron (Epic 2 retro F-R3)

- **Cron:** The Worker real applicants use shall run the text sweep on a 15-minute cron.

Item 8 — near-limit ZIP (story 2.4 review #3)

- **Near-limit import:** WHEN the hiring manager imports a ZIP of 45 to 50 MB on the live app, the import shall finish with its files attached or listed with a cause.

Item 9 — logs carry no applicant data (deferred from story 6.4, AD-15)

- **Import log:** IF an import's save fails, THEN the app shall log the error's name only.
- **No query text:** IF a database query fails, THEN no app log line shall contain that query's parameters.

## Invariants & Boundaries

- Binding invariants: `INV-9` (Every access recorded), `INV-10` (Data protected), `INV-11` (Recoverable)
- Must not change: what the app shows, stores or records; the 15-minute sweep and its batch; the import's limits and messages.
- Must not change: the audit table stays append-only; no migration rewrites, deletes or truncates audit rows except the hiring manager's one-time masking of older typed sign-in addresses (Q3).
- Boundary: agents make no change to Cloudflare, Neon or GitHub settings; each one is a person step. Agents read Cloudflare and Neon only.
- Boundary: no real applicant data in the repository, the record, tests or logs.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Banner gate | Launch-check date unset, `2026-13-40`, `yes`, `2026-12-20` | Banner, banner, banner, no banner | Integration test |
| App role grants | Migration applied | App role owns nothing; holds only `SELECT`, `INSERT` on `audit_event` | Integration test (catalog) |
| App role refused | App role runs `TRUNCATE`, `UPDATE`, `DELETE`, `ALTER TABLE` on `audit_event` | Each refused (`42501`) | Integration test |
| App works as role | Integration suite with the app connecting as the app role | Suite passes | CI test job |
| Import log | Import save fails with a query error holding a name and email | Log line has the error name; no name or email | Integration test |
| Other logs | A failed query in the other logged paths | No parameters in the log line | Integration test |
| Live role | Hyperdrive's user after the person step | The app role, not the owner | Cloudflare API read |
| Backups | Neon snapshots | A manual snapshot no older than 7 days (accepted deviation from daily) | Neon API read |
| Masking | Older rows with full typed addresses | Masked; one entry with the count; trigger back on | Integration test |
| Restore | Snapshot restored to a new branch | Row counts match the runbook check | Hiring manager, recorded |
| TLS | `psql "sslmode=disable …"` against Neon | Refused | Hiring manager, recorded; Neon docs |
| Old Worker | Cloudflare Workers list | No stray `hiring-dashboard` | Cloudflare API read |
| Cron | Live Worker schedules | `*/15 * * * *` | Cloudflare API read |
| Near-limit ZIP | Real ZIP of 45-50 MB | Import finishes | Hiring manager, recorded |

Verify: The hiring manager opens the launch-check record, sees every item passed with evidence and a date, sets the launch-check date on the live Worker, and the staff pages no longer show the test-data banner.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- retrospective — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md, Action items A2; Findings F-R3; Previous-retro follow-through
- retrospective — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions-retrospective.md, Action items A1, A2, A3, A11; Findings F-S1, F-S2, F-R9
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, AD-12, AD-11; Operations envelope
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, AD-19
- requirement — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions.md, E01-REQ-15
- deferred — _bmad-output/deferred-work.md, `importResult` log line
- vendor — https://docs.cloud.google.com/vision/docs/data-usage
- vendor — https://developers.cloudflare.com/r2/reference/data-security/
- vendor — https://neon.com/docs/security/security-overview
- vendor — https://neon.com/docs/connect/connect-securely
- vendor — https://neon.com/docs/guides/backup-restore
- vendor — https://neon.com/docs/manage/roles

## Notes

- Decision: 2026-12-14 the hiring manager made this story the owner of the AD-12 launch check, closing the initiative's 'no epic owns the launch check' question (relayed by BMad HQ).
- Decision: 2026-12-14 Epic 1's A11 erasure rule for older rows is still undecided; the hiring manager decides it in this story.
- Added 2026-12-14 by BMad HQ from story 6.4 review: before launch, fix the deferred `importResult` log line in src/access/import.ts that can log CSV names and emails (see _bmad-output/deferred-work.md).
- Decision: 2026-12-14 (developer, technical) the banner gate stays the existing `LAUNCH_CHECK_DATE` setting, tightened to a valid date; the hiring manager sets it on the live Worker after every item passes. No code release is needed to take the banner off.
- Decision: 2026-12-14 (developer, technical) the app role is created by SQL in a migration (`NOLOGIN`, grants only), because Neon gives console- and API-made roles `neon_superuser`; the hiring manager turns on its sign-in and moves Hyperdrive to it as person steps.
- Decision: 2026-12-14 (developer, technical) item 9 covers every log line that wrote a raw error message or object, not only `importResult`: a failed query's message carries its parameters (AD-15).
- Decision: 2026-12-14 (developer, technical) the production config in `wrangler.jsonc` gets the same 15-minute cron as the preview, so a future production deploy does not repeat F-R3.
- Decision: 2026-12-14 the hiring manager (Q1, relayed by BMad HQ): real applicants use the current Worker `hiring-dashboard-preview`, same address, Neon branch `production`. Item 7 is met by its existing 15-minute cron.
- Decision: 2026-12-14 the hiring manager (Q2): stay on Neon Free with one manual snapshot by hand each week. This does not meet "daily backups" (item 2); the launch-check record lists it as a deviation the hiring manager knowingly accepted, with its consequences (Free keeps one snapshot; the restore window is 6 hours). The weekly snapshot is a runbook step; a restore test that leaves production untouched must still pass once before launch. Don't move the plan.
- Decision: 2026-12-14 the hiring manager (Q3): mask the older full sign-in address rows once, before launch, to the `j***@domain` form, with an access-log entry giving the count. Built as a migration run by the owner in CI, before the app role takes over; the migration lifts the append-only trigger only inside its own transaction and records why.
- Decision: 2026-12-14 the hiring manager (Q4): read and accepts Google Vision's data-usage terms, as of 2026-12-14.
- Decision: 2026-12-14 the hiring manager (Q5): once every item passes, the hiring manager sets the launch-check date on the live Worker; the banner disappears; nothing replaces it.
- Evidence (read-only, 2026-12-14): Hyperdrive `hiring-dashboard-preview` signs in to Neon branch `production` as the owner role; the Worker `hiring-dashboard` is the Cloudflare hello-world template with no bindings; Neon project is on the Free plan with a 6-hour restore window and one manual snapshot. Full detail in the launch-check record.
- Risk: high; real applicant data depends on it. Check beyond the criteria: after the Hyperdrive switch, the hiring manager signs in, opens a profile and a document, and sees the events in the access log (the live app works as the app role).
