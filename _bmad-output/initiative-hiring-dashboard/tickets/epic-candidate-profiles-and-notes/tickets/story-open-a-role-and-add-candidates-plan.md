---
title: 'Open a role and add candidates'
type: feature
ticket: '1'
created: '2026-12-14'
status: done
baseline_revision: '7a6268eb50d20f94df3ecdef2779212c1dd83f9c'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-open-a-role-and-add-candidates.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-01, E02-REQ-02, E02-REQ-03, E02-REQ-04, E02-REQ-05, E02-REQ-06, E02-REQ-07, E02-REQ-08, E02-REQ-09, E02-REQ-10, E02-REQ-11, E02-REQ-12, E02-REQ-13, E02-REQ-14, E02-REQ-15, E02-REQ-40, E02-REQ-41, E02-REQ-46, E02-REQ-47, E02-REQ-51, E02-REQ-52, E02-REQ-42, E02-REQ-43, E02-REQ-50; OKR-3; INV-1, INV-9

**Problem:** The app has users and an access log but no roles or candidates, so the hiring manager still tracks a hire in a spreadsheet. Every later Epic 2 story and E04 need the role, setup-version, person, application and history records.

**Approach:** Add `person` (Core) and `role`, `role_setup_version`, `application`, `application_history` (new Hiring module) in migration 0003, per the arch-epic schema; domain operations in `src/hiring/` that take a `Tx`; gated `src/access/roles.ts` and `src/access/candidates.ts` on story 1.2's `withAccess`; and the roles home, role page (Candidates and Setup tabs), add-candidate dialog and candidate profile per EXPERIENCE.md.

## Boundaries & Constraints

**Always:**
- INV-1 (Shared by choice), INV-9 (Every access recorded): every read and change of roles, applicants and applications goes through `src/access/` with a permission check and one audit event in the same transaction; refusals are recorded (E02-REQ-42, E02-REQ-43).
- Audit `details` hold only ids, enum values and counts — never titles, names, emails, phones, sources or reasons (AD-4, AD-15).
- Dependencies point down: pages → `src/access` → `src/hiring` → `src/core` → `src/platform`; `src/hiring` never imports `src/access`; pages never import `db`, `src/core/schema`, `src/hiring/schema` or `audit`.
- Role and candidate changes need `role.manage` / `candidate.manage`; reads need `candidate.view` (interviewer too); admins hold every hiring-manager permission (E02-REQ-50). No permission row changes.
- Setup definition per AD-13: one `setupDefinitionSchema` value per version; stage ids stable across versions; version 1 locks when the role leaves Draft; any later stage change inserts version n+1. Stage shown by its name in the current version; a stage missing from it shows its own version's name with a "vN" tag.
- Migrations are additive and start at `0003`; `application` includes `decided_at` (AD-21) with its check constraint.

**Never:**
- No resume upload, documents or Docs column (story 2.2); no notes, ratings UI, stage moves, outcomes, history list, close-out declines or Move menu (story 2.3); no import (2.4); no header search (2.5). Filled/Closed here set status and count only (E02-REQ-49 is 2.3's).
- No change to story 1.2's permission table, `withAccess`/`assertAccess` behavior or audit trigger.
- No PR, no merge to main, no deploy.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E02-REQ-01, E02-REQ-02, E02-REQ-04 | Create role | "Youth Pastor", ministerial + works-with-minors | Draft role, both flags, v1 unlocked with the six default stages; `role.created` | Empty title → field error, nothing saved |
| E02-REQ-05 | Draft stage edits | rename, add, remove, reorder | Saved in order into the unlocked v1; no new version | Empty/duplicate (case-insensitive) name, 0 or >20 stages → refused |
| E02-REQ-06, E02-REQ-08 | Open, then change stages | Draft → Open; add a stage | v1 locked at Open; v2 inserted; `role.stages_changed` | — |
| E02-REQ-07 | Add before/after change | candidate A, then candidate B | A on v1, B on v2, both in the version's first stage | — |
| E02-REQ-09 | Remove used stage | stage holds an open current-version application | Refused, stage kept, message names stage and count | Same stage holding only ended applications → allowed |
| Newest stage name, Removed stage name | Older-version application | v2 renames Interview → First interview, removes Committee interview | v1 apps show "First interview" and "Committee interview v1" | — |
| E02-REQ-03, E02-REQ-46 | Status change | every from→to pair | Only the diagram's changes apply (Draft→Open, Open→On Hold/Filled/Closed, On Hold→Open/Closed, Closed→Open) | Others refused, e.g. Filled→Open, Draft→Filled |
| E02-REQ-41, OKR-3 | Mark Filled/Closed | no count; then 2 | Refused without; with 2 the role is Filled and the role page and home row show "Emailed attachments: 2" | Count must be a whole number ≥ 0 |
| Role details | Edit title/flags | Open role; Filled role | Saved, no new version, `role.updated`; Filled refused | — |
| Reopen a Closed role | Closed role with Declined applications | Reopen | Role Open; Declined applications stay Declined | — |
| E02-REQ-47 | Add to Draft/Filled/Closed | name only | Refused; nothing created | — |
| E02-REQ-10, E02-REQ-11, E02-REQ-12 | Add by hand | Sam Rivera, email, source Referral | person + application, origin Added, first stage, current version; profile opens | Missing name → field error |
| E02-REQ-13, E02-REQ-14 | Same email, other role | Sam's email on a second role | Dialog first shows "Same person: …"; on confirm one person, two applications; profile lists the other with role and outcome | — |
| E02-REQ-40 | Same email, same role | Sam again | Refused; existing profile opens with "Sam Rivera already has an application for <role>." | — |
| E02-REQ-15 | No email | candidate without email; then add one | Warning on profile and ⚠ on list; gone after edit | — |
| E02-REQ-51, E02-REQ-52 | Edit details | name and phone; email of another applicant | Saved, `applicant.updated`; email edit refused naming the other applicant | — |
| E02-REQ-43, INV-1, INV-9 | Interviewer | create role, add or edit candidate, change status or stages | Each refused and recorded; roles, list, setup and profile readable; no controls shown | — |
| E02-REQ-50 | Admin | every hiring-manager action | Allowed | — |
| E02-REQ-42, INV-9 | Every action | each action above | One event: role.created/updated/stages_changed/status_changed/listed/viewed, application.created/viewed, applicant.updated; details ids/enums/counts only | — |

</frozen-after-approval>

## Code Map

- `src/access/index.ts` -- `withAccess`, `assertAccess`, `Actor`, `AccessRefusedError`: reuse as is.
- `src/access/users.ts` -- pattern to copy: `permissionFirst` (refusal before validation), Zod parse, `withAccess`, `toResult`, unique-violation retry, no-op returns null.
- `src/identity/users.ts` -- pattern for domain ops: `*Tx(tx, …)`, input error class with `code`/`fields`, `fieldErrors`, `isUniqueViolation` (reuse by import or move to `src/core`).
- `src/identity/permissions.ts` -- `role.manage`, `candidate.manage`, `candidate.view` already granted correctly; unchanged.
- `src/core/schema.ts` -- add `person` here. `src/core/result.ts` -- `ActionResult`, `ok`, `fail`.
- `drizzle.config.ts` -- `schema` becomes `["./src/core/schema.ts", "./src/hiring/schema.ts"]`. `db/migrations/` last is `0002`.
- `eslint.config.mjs` -- add `src/hiring/**` to the never-import-access group; add `src/hiring/schema` to `pagesThroughAccess`.
- `app/(staff)/layout.tsx` -- Home link becomes **Roles**; `main` becomes `max-w-6xl`; add `data-testid="app-role"` to the header role label (home no longer shows it).
- `app/(staff)/page.tsx` -- replaced by the roles home. `app/(staff)/users/*`, `refused.tsx`, `format.ts` -- UI patterns (`useActionState` forms, `FieldError`, badges, date formatting in `America/Chicago`).
- `tests/integration/helpers.ts` -- `resetDatabase` must also truncate the new tables; `addUser`, `actorFor`, `auditEvents` reused.
- `tests/e2e/users.spec.ts`, `tests/e2e/sign-in.spec.ts` -- expect the Home link and `app-role` on the home page; update to the Roles link and header test id.
- Mockup `epic-2-screens.html` screens *Roles (home)*, *Role · candidates*, *Role · setup & stages*, *Candidate profile*, *Profile · no email*, dialog `d-newrole`.

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/schema.ts`, `src/core/schema.ts`, `drizzle.config.ts`, `db/migrations/0003_*` -- tables, enums, checks and indexes from the arch-epic (S1 rows, full history kind list, `decided_at`); generate with `npm run db:generate`.
- [x] `src/hiring/setup-definition.ts` -- `setupDefinitionSchema` (+ unique names), `defaultSetupDefinition()`, stage-name resolution (newest name / "name vN").
- [x] `src/hiring/roles.ts` -- `createRoleTx`, `updateRoleTx`, `saveStagesTx`, `changeRoleStatusTx` (transition table, count), `listRolesTx`, `getRoleTx`; `HiringInputError`.
- [x] `src/hiring/candidates.ts` -- `addCandidateTx`, `findSamePersonTx`, `updateApplicantTx`, `appendHistoryTx`, `listApplicationsTx`, `getApplicationTx` (with other applications).
- [x] `src/access/roles.ts`, `src/access/candidates.ts` -- gated functions with the audit names and id-only details above.
- [x] `eslint.config.mjs` -- module-direction rule covers `src/hiring`.
- [x] `app/(staff)/page.tsx`, `app/(staff)/roles/**`, `app/(staff)/layout.tsx` -- roles home and new-role dialog; role page with tabs, status menu, open and close-out dialogs, stage editor; candidate list with chips and sorting; add-candidate dialog; profile with details edit, warning and other applications.
- [x] `tests/integration/roles.test.ts`, `tests/integration/candidates.test.ts`, `tests/integration/helpers.ts`, `tests/integration/lint-direction.test.ts` (or extend an existing one) -- every matrix row; table-driven status test; audit-details test; admin permission test.
- [x] `tests/e2e/roles.spec.ts`, existing e2e specs -- hiring manager journey and interviewer view through captured email.
- [x] `README.md` -- layout and roles/candidates section.

**Acceptance Criteria:**
- WHEN a staff member signs in, the hiring dashboard shall open on the roles home, with a Roles link in the header.
- WHILE a role is Filled or Closed, the hiring dashboard shall show its emailed-attachment count on the role page and its home row.
- WHEN a page shows applicant or role data, the data shall come only from a `src/access/` function, and `npm run lint` shall fail if a page imports a schema, the database or audit.
- WHERE an interviewer views a role or profile, the hiring dashboard shall show no create, add, edit, status or stage controls.

## Implementation Notes

- Environment (2026-12-14): `npm ci` done; local Postgres 16 is running with role `hd`/`hd` and databases `hiring_dashboard_dev`, `_test`, `_e2e` (README defaults). Playwright's Chromium is pre-installed; do not run `playwright install`.
- Playwright 1.x in package-lock wants Chromium revision 1259; the machine has 1243. E2E ran with `PLAYWRIGHT_BROWSERS_PATH` pointing at a scratch folder of symlinks (1259 -> 1243). Plain `npm run e2e` fails here until the browser revision matches.
- `fieldErrors` and `isUniqueViolation` moved from `src/identity/users.ts` to `src/core/errors.ts` (re-exported from users.ts) so `src/hiring` can use them without importing identity. `ActionResult` errors gained optional `details` (ids for duplicate / email-owner links), returned to the page only and never audited.
- E2E users are seeded through the database (after the admin link bootstraps the first admin) to stay under the per-client link-open rate limit; `sign-in.spec.ts` retries a 429 link open and has a 120 s timeout; `users.spec.ts` expects `role.listed` in the filtered log because home now lists roles.
- Interviewer refusals for every write are covered in integration tests; the e2e checks the interviewer sees no controls (there are none to click).
- **2026-12-14, Neon migrated (after merge, d7974df).** Applied `0003_hiring_roles_candidates` to the Neon `production` branch (`neondb` on `ep-summer-morning`, the one the preview's Hyperdrive `hiring-dashboard-preview` uses; checked through the Cloudflare API) over Neon's HTTPS SQL endpoint, in one transaction: its 24 statements plus the `drizzle.__drizzle_migrations` row `drizzle-kit migrate` writes (sha256 of the file, journal `when` 1797252532415). Before: 0000-0002 present with matching hashes and only 0003 pending. After: ids 1-4 in the migrations table; `person`, `role`, `role_setup_version`, `application` (with `decided_at`) and `application_history` present and empty; 5 new enums, 5 check constraints and the partial unique indexes present; `audit_event_append_only` trigger still present. No seeding or other writes. Connection details came from the Neon API and were never printed or stored in the repo.

**2026-12-14, Neon migrated (after merge).** Applied `0003_hiring_roles_candidates` to the Neon `production` branch (the one the preview's Hyperdrive uses) the same way as 0001-0002. Recorded in PR #7.

**2026-12-14, preview manual check, by the hiring manager: all passed.** After PR #6 merged (`d7974df`) and migration 0003 was applied, the hiring manager ran all of the PR's checks on the deployed preview and all passed: the roles home and Roles link; Draft role with six stages and setup version 1 on open; version 2 on a stage save; adding a candidate with source; the no-email warning and marker clearing; the duplicate refused in the same role; the Same person notice across two roles; removing an occupied stage refused with the count; Mark filled refused without a count, then "Emailed attachments: 2"; read-only interviewer view; and the access log events with no names, emails or titles. Recorded from the hiring manager's answer, relayed through the BMad HQ session.

## Plan Change Log

- 2026-12-14: Source is stored on the application (per role), while name, email and phone are on the person; the edit dialog says so. Reopening a Closed role clears its attachment count. `role.viewed` is one event for the role page including its candidate list. The same-person check records `applicant.viewed` on the matched person.

## Review Triage Log

**Pass 1 (quick lens), 2026-12-14** -- 9 findings: high 0, medium 2, low 3, false 4, maybe-false 0. Routes: 5 patch, 4 rejected, 0 defer.

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | E02-REQ-43 refusals not exercised end to end | false | reject | The human approved this split at Checkpoint 1 (Design Notes, decision 5); each refusal and its `refused` audit row is proven in `roles.test.ts` and `candidates.test.ts`, and e2e signs Chad in by captured email and checks no controls. |
| 2 | `applicant.viewed` is outside the nine audit names | false | reject | Approved at Checkpoint 1 (Design Notes, Same person). INV-9 requires recording the read of another applicant's name and roles; the list is a minimum, details are ids and counts only. |
| 3 | Whitespace-only attachment count saved as 0 | medium | patch | Confirmed: `Number("".trim())` is 0. Fixed: trim, blank = missing, only `/^\d+$/`; test covers "   ", "0x10", "1e2". |
| 4 | Typed name/phone dropped on a confirmed same-person add | low | reject | By design the person's shared record is kept (AD-14, E02-UX-35); E02-UX-76 fixes the notice text; rare path, fix would add a merge branch. |
| 5 | Failed saves lose typed text and stage edits look saved (E02-UX-99) | medium | patch | Confirmed: `hiringResult` rethrows unexpected errors and `stage-editor` `save()` had no catch. Fixed: `guarded()` in `actions.ts` returns `save_failed` with the UX-99 message (redirects outside the try); stage editor catches, shows it, and reverts Draft or keeps unsaved past Draft. |
| 6 | Profile under the wrong role logged as viewed | low | patch | Confirmed: event written before the page's role check. Fixed: `getApplication(actor, id, roleId)` filters in `getApplicationTx`; mismatch returns null, no event; test added. |
| 7 | Refused and allowed events point at different records | false | reject | The refusal names the application id from the URL, which the access-log record filter matches; the person id is unknown before the permission check and reading it first would be an unrecorded read. |
| 8 | Role not-found text differs from E02-UX-101 | low | patch | Confirmed. `ROLE_NOT_FOUND` now "This candidate isn't available." with the Roles link. |
| 9 | Older-stage chip reads "name · v1" | low | patch | Confirmed. Chip uses `stageLabelText`, "Committee interview v1". |

After the patches: `npm run typecheck`, `npm run lint`, `npm test` (160 passed), `npm run e2e` (8 passed) all green.

## Design Notes

- **Close-out in this story:** the Mark filled / Close role dialog asks only for the count (whole number ≥ 0). Open applications stay open until story 2.3 adds the decline reason and E02-REQ-49 to the same dialog. The "Reopen a Closed role" test seeds Declined applications directly to prove reopen leaves them alone. Leave a `tickets.py note` for story 2.3.
- **Close-out summary:** the role page shows "Filled · Emailed attachments during this hire: 2" (Closed likewise). The "Dec 14 by Justin" part needs who/when, which the arch-epic `role` table lacks; story 2.3 adds it with its decline summary (note it).
- **Same person (E02-UX-76):** two-step submit. The first submit with a matching email returns `same_person` with the person's name and roles (recorded as `applicant.viewed` on the person) and saves nothing; the dialog shows the notice and the second **Add candidate** sends `confirmSamePerson`. No email or no match saves on the first submit.
- **Duplicate (E02-REQ-40):** the action returns the existing application id; the client navigates to its profile with `?notice=duplicate`, which shows the message.
- **Stage edits on a Filled role** are refused like details (terminal role). Draft edits save each change at once (whole definition per save); past Draft the editor batches and **Save stages** inserts one version. Unsaved changes warn on tab change and `beforeunload`.
- **Versions:** past Draft, a new version is inserted already locked; v1 locks in the Open transition. Only one unlocked version can exist (Draft's v1).
- **List (E02-UX-20..30):** columns Name, Stage, Rating (empty until 2.3), Source (origin), Added; Docs waits for 2.2. Chips Active / each current stage / older stage names holding applications / Ended / All, by query string; sorting by query string, default stage order then rating.
- **Profile:** header card (name, stage, origin badge, "Setup version n", added date), Details card with Edit dialog, Other applications card (hidden when none), Wheat warning with **Add email address** for the hiring manager. Notes, History, rating and Move are story 2.3's.
- **Email conflict (E02-REQ-52):** message "This email address belongs to <name>." with a link to that person's newest application.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors; a temporary page import of `src/hiring/schema` or a `src/hiring` import of `src/access` fails (checked by test or by hand, then removed).
- `npm test` -- expected: all integration tests pass, old and new.
- `npm run e2e -- --trace off` -- expected: all Playwright specs pass, old and new.

**Manual checks (if no CLI):**
- Screens match the mockup's layout and DESIGN.md tokens at 1280px and at 390px wide (screenshots).
