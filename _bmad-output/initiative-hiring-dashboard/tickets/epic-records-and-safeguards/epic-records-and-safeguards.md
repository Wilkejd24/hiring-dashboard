---
type: epic
title: "Records and safeguards"
parent: initiative-hiring-dashboard
covers: ["CAP-8", "CAP-9"]
okrs: []
invariants: ["INV-1", "INV-6", "INV-7", "INV-9"]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
companions:
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
after: [epic-candidate-profiles-and-notes]
refined: true
risk: high
---

# Records and safeguards

## Description

Retention and purge, legal hold, full export, and the works-with-minors checklist: each application's background-check status, which gates the hire. Scope comes from the [PRD Epic map](../../prd-hiring-dashboard/prd-hiring-dashboard.md) (E06); governing decisions are AD-4 and AD-8 in the [architecture spine](../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md). Also carries the hardening items earlier epics handed over (stories 6.1 to 6.4, and the deferred items in Notes).

## Outcome

The church keeps each applicant's record for the retention period and no longer, can pause that for a dispute, can take every record out of the app at any time, and cannot hire into a role that works with minors before the candidate's background check is Cleared.

## Invariants

- INV-1 (Shared by choice): every new read, export and change goes through the data access layer (AD-4).
- INV-6 (Kept one year): E06-REQ-01..10.
- INV-7 (Church owns the data): E06-REQ-16..21.
- INV-9 (Every access recorded): every hold, purge, export and checklist change writes one audit event holding ids, enum values and counts only (AD-4).

## Requirements

Retention period and clock (INV-6, AD-8)

- **E06-REQ-01 — One setting:** The hiring dashboard shall take the retention period from one setting in code, set to 1 year.
- **E06-REQ-02 — Pending legal confirmation:** WHILE the retention period is unconfirmed by the church's employment lawyer (PRD OQ-4), the records page shall say so beside the period.
- **E06-REQ-03 — Clock for applications:** The hiring dashboard shall start an application's retention clock when its role is marked Filled or Closed.
- **E06-REQ-04 — Clock for imports:** The hiring dashboard shall start an imported application's retention clock at its decision date from the import.
- **E06-REQ-05 — No clock while live:** IF an application has no outcome, or its role is not Filled or Closed and it was not imported, THEN the hiring dashboard shall give it no purge date.
- **E06-REQ-06 — Purge date shown:** WHEN staff with `candidate.view` open a profile, the profile shall show each application's purge date, "On legal hold", or "Kept while the role is open".

Legal hold

- **E06-REQ-07 — Place a hold:** WHEN a user with `record.manage` places a legal hold on a candidate or a role with a reason, the hiring dashboard shall record who, when and the reason.
- **E06-REQ-08 — Hold stops purge:** WHILE a legal hold covers an application, through its candidate or its role, the purge shall skip that application.
- **E06-REQ-09 — Release a hold:** WHEN a user with `record.manage` releases a hold, the hiring dashboard shall record who and when, and keep the hold's history.
- **E06-REQ-10 — Hold reason required:** IF a hold is placed without a reason, THEN the hiring dashboard shall refuse it and name the missing field.

Daily purge (AD-8)

- **E06-REQ-11 — Daily purge:** Once a day, the purge job shall delete every application whose purge date has passed and that no legal hold covers.
- **E06-REQ-12 — Everything with it:** WHEN the purge deletes an application, it shall delete every row that holds that application's data, in the same transaction.
- **E06-REQ-13 — The person and files last:** WHEN a purged candidate has no application left, the purge shall delete the person, their documents, document text and stored files.
- **E06-REQ-14 — Purge recorded:** WHEN the purge deletes records, it shall write one `record.purged` audit event per application with counts only, and never delete audit events.
- **E06-REQ-15 — Notice before purge:** The records page shall list applications whose purge date falls within the next 30 days, with their dates.
- **E06-REQ-39 — Failed file deletes retried:** IF deleting a stored file fails, THEN the purge shall retry it on the next run until it succeeds.

Export (INV-7)

- **E06-REQ-16 — One candidate:** WHEN a user with `record.manage` exports a candidate, the hiring dashboard shall download one ZIP with that candidate's complete record and documents.
- **E06-REQ-17 — Complete record:** The candidate export shall hold every application, history entry, note, writeup, message, logged contact, step, assessment, feedback, vote and legal hold for that candidate.
- **E06-REQ-18 — Whole system:** WHEN an admin exports the whole system, the hiring dashboard shall download one ZIP with every role and every candidate's export.
- **E06-REQ-19 — Readable:** Each export shall hold a JSON file of the data and the original files under their own names.
- **E06-REQ-20 — Export recorded:** WHEN an export downloads, the hiring dashboard shall record one `record.exported` audit event with the scope and counts.
- **E06-REQ-21 — Export refused:** IF a user without the permission requests an export, THEN the hiring dashboard shall refuse it and record the refusal.

Role safeguards (CAP-9)

- **E06-REQ-22 — Dropped:** (ministerial duties record; dropped 2026-12-15 by the hiring manager, see Notes).
- **E06-REQ-23 — Dropped:** (ministerial duties before hire; dropped 2026-12-15 by the hiring manager, see Notes).
- **E06-REQ-24 — Background check shown:** WHERE a role works with minors, each application's profile shall show the works-with-minors checklist: the background check with its status (Not started, Submitted, Cleared, Not cleared), the date it was set and who set it. **Superseded 2026-12-22 (hiring manager's decision):** the background check no longer gates a hire or appears in hiring; it is an onboarding task added when onboarding starts on a works-with-minors role (see Notes).
- **E06-REQ-25 — Background check changes recorded:** WHEN a user with `candidate.manage` changes the background-check status, the hiring dashboard shall record the new status, who and when. **Superseded 2026-12-22 (hiring manager's decision):** the background check no longer gates a hire or appears in hiring; it is an onboarding task added when onboarding starts on a works-with-minors role (see Notes).
- **E06-REQ-26 — Minors gate:** IF a works-with-minors role's application has a background check that is not Cleared, THEN the hiring dashboard shall refuse to mark it Hired and name the open item. **Superseded 2026-12-22 (hiring manager's decision):** the background check no longer gates a hire or appears in hiring; it is an onboarding task added when onboarding starts on a works-with-minors role (see Notes).
- **E06-REQ-27 — No report contents:** The checklist shall store the background check's status, date and who set it, never background-check report contents.

Remove an applicant added by mistake (story 6.11)

- **E06-REQ-28 — Archive:** WHEN a user with `candidate.archive` archives a candidate, the hiring dashboard shall record who and when, and hide the person and all their applications from the role candidate lists, the roles home counts, search, the decision lists and readouts, and share-link review pages.
- **E06-REQ-29 — Archived filter:** WHERE a user has `candidate.archive`, the role candidate list shall offer an Archived filter that lists the role's archived applications.
- **E06-REQ-30 — Archived profile:** WHEN staff open an archived candidate's profile by its address, the profile shall show an "Archived" banner, and an Unarchive button to users with `candidate.archive`.
- **E06-REQ-31 — Unarchive:** WHEN a user with `candidate.archive` unarchives a candidate, the hiring dashboard shall show the person and their applications everywhere they were hidden from.
- **E06-REQ-32 — Retention unchanged:** Archived records shall keep their purge dates, legal holds and place in the Records page's due list.
- **E06-REQ-33 — Archive recorded:** WHEN a candidate is archived or unarchived, the hiring dashboard shall write one `candidate.archived` or `candidate.unarchived` audit event holding ids and counts only, and IF a user without `candidate.archive` tries, THEN it shall refuse and record the refusal.
- **E06-REQ-34 — Delete permanently:** WHEN a user with `candidate.delete` confirms by typing the candidate's name, the hiring dashboard shall delete the person, their applications, notes, ratings, steps, messages, documents and stored files at once.
- **E06-REQ-35 — Delete refused under hold:** IF a legal hold covers the candidate or any of their roles, THEN the hiring dashboard shall refuse the deletion.
- **E06-REQ-36 — Delete recorded:** WHEN a candidate is deleted, the hiring dashboard shall write one `candidate.deleted` audit event with the counts removed per table and no name or email, and keep every earlier audit event.
- **E06-REQ-37 — Delete refused for others:** IF a user without `candidate.delete` requests a deletion, THEN the hiring dashboard shall refuse it and record the refusal.
- **E06-REQ-38 — New application un-archives:** WHEN someone applies through the public form with the email address of an archived person, the hiring dashboard shall unarchive that person, write an `unarchived` history entry on each of their applications that names the new application as the reason, and record `unarchived` in the application's audit event.

## Story Coverage Matrix

| Story | Items |
| --- | --- |
| 6.1 Admin changes wait out a concurrent demotion | E01-REQ-09, E01-REQ-11 (another epic's ids: cross-epic covers, not E06 requirements); INV-1, INV-9 |
| 6.2 Migrations run in CI before each preview deploy | INV-10 |
| 6.3 Launch check before the first real applicant | INV-9, INV-10, INV-11 |
| 6.4 Import and text-search hardening | INV-1, INV-9 |
| 6.5 Minors background-check gate | E06-REQ-24..27 (E06-REQ-22, 23 dropped); INV-9 |
| 6.6 Retention dates and legal hold | E06-REQ-01..10, 15; INV-6, INV-9 |
| 6.7 Daily purge | E06-REQ-11..14, 39; deferred applicant_link pruning; INV-6, INV-9 |
| 6.8 Export a candidate's record | E06-REQ-16, 17, 19..21; INV-7, INV-9 |
| 6.9 Export the whole system | E06-REQ-18..21; INV-7, INV-9 |
| 6.10 A stuck message can't send twice | Epic 5 deferred duplicate-send item; INV-9 |
| 6.11 Remove an applicant added by mistake | E06-REQ-28..38; INV-1, INV-6, INV-9 |

## Done when

- A role that works with minors cannot be marked hired until the candidate's background check is Cleared (integration test and a preview check). (Replaced 2026-12-22 by the hiring manager's decision: the hire is never blocked by a background check.)
- On the preview, a test application past its purge date is gone after the daily run, one with a hold is not, and the access log shows `record.purged` with counts only.
- An exported candidate ZIP opens on the hiring manager's Mac and holds the record and every document.
- Automated tests show interviewers refused every hold, export and checklist change, each refusal recorded.

## Boundaries

- Non-goal: scope owned by sibling epics in the initiative's Epic map.
- The audit log is append-only and is never purged (AD-4, AD-8).
- Roles and role setups are church records, not applicant data: the purge keeps them.
- Correcting a logged contact is not Epic 6's: the hiring manager decided it in Epic 5's retrospective (whoever logged it, or an admin, can correct it with a reason; the old and new values stay in History), and story 5.5 builds it.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, section Capabilities
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, section Epic map (E06), Deferred decisions (OQ-4)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, AD-4, AD-8

## Notes

- Decision: 2026-12-15 the hiring manager set a one-year retention period as a placeholder until the church's employment lawyer answers PRD OQ-4 (relayed by BMad HQ).
- Decision: 2026-12-15 (builder, under the standing rule) the retention clock starts when the role is marked Filled or Closed: closing a role decides every open application, so that is the role's hiring decision (INV-6). Imported applications count from their imported decision date, per BMad HQ. Reopening a Closed role clears the clock.
- Decision: 2026-12-15 (builder) a legal hold attaches to a candidate (all their applications) or to a role (all its applications). Released holds stay on the record until their candidate is purged.
- Decision: 2026-12-15 (builder) the purge deletes applicant data only. Roles and role setups stay. A role's share links and their viewer names go once the role has no application left. Stored files are deleted after the database commit, through a queue the next run retries.
- Decision: 2026-12-15 (builder) stories slice by journey: safeguards first (the epic's Done when), then retention dates and holds (no deletion), then the purge, then export, then the Epic 5 carry-over. Story 6.1 is independent and can go first.
- Deferred in from Epic 5: a message stuck "Sending" and retried more than 24 hours later could send twice (the email service forgets its idempotency key after 24 hours): story 6.10.
- Deferred in from Epic 4: old applicant_link rows are pruned by the purge (story 6.7).
- Open question: which hiring-manager-facing choices in the HQ question batch of 2026-12-15 are confirmed (first-purge notice, export permissions, stuck-message retry). Building on the recommendations meanwhile.
- Decision: 2026-12-15 the hiring manager narrowed the works-with-minors checklist to the background check (Not started / Submitted / Cleared / Not cleared); complete = Cleared; the list stays easy to extend.
- Dropped: 2026-12-15 the ministerial duties record, by the hiring manager; revisit with the church's employment lawyer if the ministerial exception matters.
- Decision: 2026-12-22, hiring manager: "Background checks are an onboarding thing." A background check never blocks a hire (replaces E06-REQ-24..26 and the 2026-12-15 checklist rule). The profile card and the "Background check pending" reason (E07-REQ-64) are gone. Starting onboarding on a works-with-minors role adds a staff-owned "Background check" task due on or before the start date, unless the template already has a staff-owned one. Stored check states and history are kept and still purged. The Ministerial role tick is removed.
- Decision: 2026-12-15 the hiring manager added story 6.11 (relayed by BMad HQ).
- Decision: 2026-12-15 (hiring manager, via BMad HQ) Epic 6 retro Q1: the integration tests close story 6.7; the preview purge check becomes a dated person step on or after 2027-02-01.
- Decision: 2026-12-15 (hiring manager, via BMad HQ) Epic 6 retro Q2: `PURGE_STARTS_ON` stays 2027-02-01 on the one-year placeholder; the employment lawyer's answer to PRD OQ-4 is the hiring manager's person step before that date. No code change.
- Decision: 2026-12-15 (hiring manager, via BMad HQ) Epic 6 retro Q4: a new application from an archived person un-archives them (E06-REQ-38). Imports and hand adds still refuse an archived match.
- Checks owed (2026-12-16): stories 6.7, 6.10 and 6.11, and the un-archive fix (E06-REQ-38, PR #89), are merged and marked built; their Safari checks are owed (see the [Safari and iPhone checklist](../../../../docs/checklists/safari-iphone-checks.md)). The 6.7 purge-run check waits until 2027-02-01 (Q1). Each story is marked done once the hiring manager records its check.
