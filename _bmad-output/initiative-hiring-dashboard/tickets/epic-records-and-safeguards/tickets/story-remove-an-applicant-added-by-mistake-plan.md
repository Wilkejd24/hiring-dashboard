---
title: 'Remove an applicant added by mistake'
type: feature
ticket: '11'
created: '2026-12-15'
status: built
baseline_revision: '599b978091bfb9fcde7239e180e7ec042232aa7b'
route: full
route_source: pinned
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/tickets/story-retention-dates-and-legal-hold-plan.md]
warnings: [oversized]
deferred:
  - summary: >-
      An import or public application from an archived person's email joins that person and stays hidden.
    evidence: |-
      By decision archive is per person (spam stays hidden); the import preview does not say the match is archived. Revisit if the hiring manager wants a notice.
    location: >-
      src/hiring/import.ts:207, src/hiring/intake.ts
    severity: low
  - summary: >-
      Removing a stage that only archived open candidates sit in is refused with a count the visible list does not show.
    evidence: |-
      saveSetupTx counts every open application on the version; archived ones appear only under the Archived chip, where they can be moved.
    location: >-
      src/hiring/roles.ts saveSetupTx
    severity: low
---

<intent-contract>

## Intent

**Traces:** E06-REQ-28, E06-REQ-29, E06-REQ-30, E06-REQ-31, E06-REQ-32, E06-REQ-33 (part 1); E06-REQ-34, E06-REQ-35, E06-REQ-36, E06-REQ-37 (part 2, after story 6.7); INV-1, INV-6, INV-9

**Problem:** An applicant added by mistake (spam, wrong person, duplicate) stays in every list, search and share link until the yearly purge.

**Approach:** Part 1: `archived_at` / `archived_by` on `person`; archive and unarchive through `withAccess` with `candidate.archive`; every staff list, count and share-link read leaves archived people out; an Archived chip on the role candidate list; a banner and Unarchive on the profile. Part 2 (later): admin-only permanent delete built on 6.7's deletion routine.

## Boundaries & Constraints

**Always:** INV-1 (through `src/access/`, `withAccess`, `permissionFirst` so refusals are recorded), INV-6 (archive changes no purge date; archived stay in `dueApplicationsTx` and hold logic), INV-9 (events `candidate.archived` / `candidate.unarchived` on record type `person`, details `{ applicationCount }` only; no names in logs or events).

**Never:** delete any row or file in part 1 (deletion is part 2, built on story 6.7's purge code); change retention, legal holds or the purge due list; change existing event names.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E06-REQ-28 | Archive | person with apps in two roles, on a share link | absent from both role lists, search, review list/page, home active and no-contact counts, decision batch and readout | — |
| E06-REQ-29 | Archived chip | HM opens role `?chip=archived` | lists archived rows; Active/All do not | interviewer: no chip, no archived rows |
| E06-REQ-30 | Profile by URL | archived app id | profile loads with `archived: {at, byName}` | — |
| E06-REQ-31 | Unarchive | archived person | back in every list; columns null | not archived → `not_archived` refusal, nothing written |
| E06-REQ-32 | Retention | archived, past purge date | still in /records due list | — |
| E06-REQ-33 | Interviewer | archive or unarchive | `forbidden`; one refused event | — |
| E06-REQ-33 | Twice | archive an archived person | `already_archived`, no second event | — |
| E06-REQ-28 | Hand add same email | email of archived person | refused `person_archived` naming field email | nothing saved |

</intent-contract>

## Code Map

- `src/core/schema.ts` `person` -- add `archivedAt` (utc, nullable), `archivedBy` (uuid → user.id, nullable), check both null together.
- `src/hiring/model.ts` `historyKinds` -- add `archived`, `unarchived` (pg enum value; history card labels).
- `src/hiring/archive.ts` (new) -- `notArchivedSql` (`not exists (select 1 from person ap where ap.id = application.person_id and ap.archived_at is not null)`), `archivePersonTx`, `unarchivePersonTx` (lock person `FOR UPDATE`, set columns, one history entry per application), `archiveOfApplicationTx`.
- Queries that now exclude archived: `src/hiring/candidates.ts` `listApplicationsTx` (option `archived`), `src/hiring/roles.ts` `listRolesTx.activeCount`, `src/comms/contacts.ts` `staleCountByRoleTx`, `src/comms/decisions.ts` `needsDecisionTx`, `decisionReadoutTx`, `src/hiring/search.ts` `rankApplications`, `src/hiring/share-links.ts` `shownOutcome` (→ review list, review candidate, review documents, profile link labels), `assertOpenApplicationsOfRole`, `listRoleLinksTx.candidateCount`.
- Kept inclusive on purpose: `getRoleTx` counts (close-out declines archived open applications too, so the status menu's decline-reason prompt and the setup editors count them), `/records` due list and holds (E06-REQ-32), per-application reads (profile, messages, documents, steps), close-out decline, stage-removal check, the applicant's own `/my` page, imports and public intake (a new application of an archived person stays hidden: archive is per person).
- `src/access/candidates.ts` -- `archiveCandidate`, `unarchiveCandidate` (by application id → person); profile gets `archived`.
- `src/access/roles.ts` `getRole` -- `archivedApplications` only for `candidate.archive` holders.
- `src/identity/permissions.ts` + test -- `candidate.archive` (HM, admin), `candidate.delete` (admin).
- UI: role page Archived chip; profile banner + Archive…/Unarchive buttons (`archive-controls.tsx`, actions in `app/(staff)/roles/actions.ts`); history card labels.
- `db/migrations/0027_archive.sql` -- generated, renamed; `when` later than all; snapshot `0027_snapshot.json` (renumbered twice as main and 6.7 took 0025 and 0026).

## Tasks & Acceptance

**Execution:**
- [x] schema, model, migration 0026 -- columns, enum values; no drift.
- [x] `src/hiring/archive.ts` + the listed query filters.
- [x] `src/access/candidates.ts`, `src/access/roles.ts`, permissions + test.
- [x] UI: chip, banner, buttons, actions, history labels; README.
- [x] `tests/integration/archive.test.ts` -- matrix rows; `tests/e2e/archive.spec.ts` -- archive, Archived chip, unarchive.
- [x] Part 2: `src/hiring/archive.ts` `deletePersonTx` (reuses 6.7's `deleteApplicationDataTx`, `deletePersonIfEmptyTx`), `src/access/candidates.ts` `deleteCandidate` (drains files after commit, queue fallback), Delete permanently… dialog, `?deleted=1` notice, README; `tests/integration/delete-candidate.test.ts`, `tests/e2e/delete-candidate.spec.ts`.

**Acceptance Criteria:**
- E06-REQ-28: WHEN a hiring manager archives a candidate, the role list, search, share-link review pages and home counts shall omit them.
- E06-REQ-29/31: WHEN the hiring manager picks Archived, the list shall show them; after Unarchive the default list shall show them again.

## Implementation Notes

- No subagent tool in this headless session: implementation and the quick review lens ran in the orchestrating agent (inspection of the full diff), as in story 6.6; a workflow deviation.
- Migration generated as 0023_*, renamed to `0026_archive.sql`; drizzle overwrote `meta/0023_snapshot.json`, which was restored from git, and the new snapshot moved to `meta/0026_snapshot.json` (prevId = 0024's id). Re-generate reports no changes.
- Story filed by the builder as Sofia: tickets.toml entry 11, E06-REQ-28..37 in the epic with the coverage row and Decision line, story file beside this plan.

- Part 2 (2026-12-15, after 6.7's code was pushed): merged `claude/epic-6-story-7-purge`; the archive migration was regenerated after `0025_purge` (snapshot chain checked, no drift). Delete locks roles, then the person's applications, then the person; refuses under an active person or role hold (`NotPermittedError` rule `legal_hold`, so the refusal is recorded); does not call `deleteEndedRoleShareLinksTx` (the role's links are church records until the purge). Name check: trimmed, spaces collapsed, any case.

## Plan Change Log

- 2026-12-15 (review, in-session): `getRoleTx` counts stay inclusive. Excluding archived made the status menu's `openCount` 0 while close-out still declines archived open applications, so the decline-reason field would not show and closing would fail. KEEP: every other filter in the Code Map.

## Review Triage Log

### 2026-12-15 — Review pass
- verdicts: 5 findings — high 0, medium 2, low 3, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` Archive locked the person, then inserted history rows (key-share on applications); `updateApplicantTx` locks the application then the person: a deadlock. — `lockPersonOfApplication` now takes `FOR KEY SHARE` on the person's applications before `FOR UPDATE` on the person, and re-reads the list under the person lock.
  - `[medium]` `[patch]` `getRoleTx.openCount` excluding archived hid the decline-reason prompt at close-out while the server still required it. — counts reverted to inclusive; test asserts it.
  - `[low]` `[defer]` Import / public intake of an archived person's email stays hidden. — by decision; deferred for a possible notice.
  - `[low]` `[defer]` Stage removal refused by archived open candidates. — they are reachable under the Archived chip.
  - `[low]` `[reject]` A crafted decision-batch request could include an archived application id. — needs a hand-made request by a `message.send` user; the profile can message them anyway.

### 2026-12-15 — Review pass (part 2, in-session)
- verdicts: 3 findings — high 0, medium 1, low 0, false 2, maybe-false 0
- findings:
  - `[medium]` `[patch]` Delete locked roles then the person and then deleted applications; an archive holding key-share locks on the applications while waiting for the person would deadlock with it. — delete now locks the person's applications `FOR UPDATE` before the person.
  - `[false]` `[reject]` A hold placed during the delete could be missed. — `placeHoldTx` locks its person or role `FOR UPDATE`; delete holds both locks before it reads holds, so the hold either waits or is seen.
  - `[false]` `[reject]` 6.7's `deleteEndedRoleShareLinksTx` skips role holds. — delete never calls it.

### 2026-12-15 — Full review (orchestrator)
- verdicts: 7 findings — high 0, medium 2, low 5, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` An archived applicant kept their /my link and could get new ones (wrong-email case leaks role and document names). — archive sets `replaced_at` on the person's applicant links; `findLinkTx` returns `archived` and `linkState` refuses it (rule `archived`, dead-link page) in `/my`, `/my/open` and step submits; `liveApplicationsOfEmailTx` leaves archived people out; unarchive revives nothing. Tests in `archive.test.ts`.
  - `[medium]` `[patch]` Imports joined an archived person silently. — preview skips the row with "matches an archived candidate. Unarchive them first"; `addCandidateTx` refuses `imported` as well as `added` (backstop). Test in `archive.test.ts`.
  - `[low]` `[patch]` A role joined after delete's first read was not locked before the hold check. — extra roles are locked `FOR UPDATE` before the hold check (out of order; a deadlock aborts cleanly).
  - `[low]` `[patch]` Delete drained only files of documents whose `person_id` matched. — it now drains every document it removed (the person's plus those its applications linked or reported). Test in `delete-candidate.test.ts`.
  - `[low]` `[patch]` Stage-removal refusal didn't mention archived candidates. — "(includes N archived; unarchive them to move them)". Test.
  - `[low]` `[patch]` Cancel and Escape worked while Archiving…/Deleting… — disabled while pending.
  - `[low]` `[patch]` Archived profile allowed messages, steps and moves. — hidden on the profile with "Unarchive to make changes"; `sendMessage`, retry/resend, `sendStep`/`reopenStep` and every `application.move` action refuse with `NotPermittedError` rule `archived` (recorded). Rating stays. Test and e2e assertion.
- Merged origin/main (#76, #77) and 6.7 at 8ce69e1; migration stays `0027_archive.sql`, prevId = 0026's snapshot, no drift. Full vitest 60 files / 883 tests, tsc, lint, e2e archive, delete-candidate, import, apply passed.

## Design Notes

- Archive is a person flag, not per application: the hiring manager decided "the person and ALL their applications". One SQL helper (`notArchivedSql`) is used where `person` is not joined; `isNull(person.archivedAt)` where it is.
- Hand add of an archived person's email is refused ("unarchive first") rather than silently creating a hidden application.

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_test_611 npx vitest run` -- all pass
- `npx tsc --noEmit`, `npm run lint` -- clean
- `npx drizzle-kit generate` -- no changes
- `E2E_DATABASE_URL=… flock … npx playwright test tests/e2e/archive.spec.ts --trace off` -- pass

## Auto Run Result

Status: built

- Summary: part 1 (archive). `person.archived_at/archived_by` (migration 0026_archive, plus history kinds `archived`/`unarchived`); `archiveCandidate`/`unarchiveCandidate` through `withAccess` with `candidate.archive`; events `candidate.archived`/`candidate.unarchived` (application id, count); role list, roles home active and no-contact counts, search, decision batch and readout, share links exclude archived people; Archived chip, profile banner, Archive…/Unarchive; `candidate.archive` and `candidate.delete` permissions.
- Review: 2 medium patched, 2 low deferred, 1 low rejected.
- Follow-up review recommended: true — two medium findings were patched (lock order, close-out counts); a reviewer should re-check lock ordering against other person-locking paths.
- Verification: full vitest, tsc, lint, drizzle-kit generate (no changes), e2e archive + roles/profile/share-link/search/records/decisions specs passed.
- Part 2: admin-only Delete permanently (type the name), refused under a person or role hold, one `candidate.deleted` event with per-table counts, files deleted after commit with the purge queue as fallback. Review: 1 medium patched (lock order), 2 rejected.
- Verification (part 2): full vitest 57 files / 838 tests, tsc, lint, e2e archive + delete-candidate passed.
- 2026-12-15: merged 6.7's re-push (purge now 0026 after main's 0025_vote_entered_after_hire, plus 6.8/6.9 export); archive regenerated as `0027_archive.sql`, prevId = 0026's snapshot id, 0025/0026 snapshots identical to 6.7's, `drizzle-kit generate` no changes; full vitest on a fresh database 60 files / 864 tests (migration-journal test included), e2e archive, delete-candidate, records passed.
- Residual risks: migration numbering follows the coordinator (renumbered on each merge of 6.7); a full code review before merge (deletes personal data).
