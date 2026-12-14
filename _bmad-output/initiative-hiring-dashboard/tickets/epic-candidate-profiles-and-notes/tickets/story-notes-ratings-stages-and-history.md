---
id: 3
type: story
title: "Notes, ratings, stages and history"
parent: epic-candidate-profiles-and-notes
covers: [E02-REQ-21, E02-REQ-22, E02-REQ-23, E02-REQ-24, E02-REQ-25, E02-REQ-26, E02-REQ-27, E02-REQ-28, E02-REQ-29, E02-REQ-30, E02-REQ-31, E02-REQ-32, E02-REQ-48, E02-REQ-49, E02-REQ-54, E02-REQ-55, E02-REQ-56, E02-REQ-42, E02-REQ-43, E02-REQ-50]
okrs: []
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html, docs/brand/DESIGN.md]
after: [1, '1.2']
refined: true
hitl: false
risk: medium
---

# Notes, ratings, stages and history

## Description

The hiring manager and Chad keep shared notes on each application; the hiring manager rates candidates and moves, declines, reopens and hires them with reasons; everyone reads the full history on the profile.

## Requirements

- **E02-REQ-21 — Write a note:** The hiring dashboard shall let the hiring manager and interviewers write notes on an application.
- **E02-REQ-22 — Notes are shared:** The hiring dashboard shall show every note on an application to every user who may view the application.
- **E02-REQ-23 — Edit own note:** The hiring dashboard shall let a note's author edit the note at any time.
- **E02-REQ-24 — Others' notes are read-only:** IF a user tries to edit a note that another user wrote, THEN the hiring dashboard shall refuse the edit.
- **E02-REQ-25 — Rate a candidate:** The hiring dashboard shall let the hiring manager set one rating per application: Top candidate, Strong, Maybe or Not a fit.
- **E02-REQ-26 — Rating on the list:** The hiring dashboard shall show each application's rating on the role's candidate list, sortable by rating.
- **E02-REQ-27 — Move a stage:** WHEN the hiring manager moves an application to another stage, the hiring dashboard shall require a reason.
- **E02-REQ-28 — Stage shown:** The hiring dashboard shall show each application's current stage on the profile and on the role's candidate list.
- **E02-REQ-29 — Decline needs a reason:** WHEN the hiring manager declines an application, the hiring dashboard shall require a reason.
- **E02-REQ-30 — Decline outcome:** WHEN the hiring manager declines an application, the hiring dashboard shall set the application's outcome to Declined.
- **E02-REQ-31 — Withdrawal needs a reason:** WHEN the hiring manager records a withdrawal, the hiring dashboard shall require a reason.
- **E02-REQ-56 — Withdrawal outcome:** WHEN the hiring manager records a withdrawal, the hiring dashboard shall set the application's outcome to Withdrew.
- **E02-REQ-54 — Ended applications stay put:** IF the hiring manager moves an application with an outcome of Declined, Withdrew or Hired, THEN the hiring dashboard shall refuse the move.
- **E02-REQ-55 — Reopen by mistake:** WHEN the hiring manager reopens a Declined or Withdrew application with a reason, the hiring dashboard shall clear the outcome.
- **E02-REQ-48 — Record a hire:** WHEN the hiring manager records a hire with a reason, the hiring dashboard shall set the application's outcome to Hired.
- **E02-REQ-49 — Close out the role:** WHEN the hiring manager marks a role Filled or Closed, the hiring dashboard shall decline every open application with one entered reason.
- **E02-REQ-32 — History:** The hiring dashboard shall show, on each profile, every stage change, outcome change, document, note, note edit and rating change, with actor and time.
- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries any change other than writing or editing their own note, THEN the hiring dashboard shall refuse it and record the refusal.
- **E02-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **No note deletion:** The hiring dashboard shall offer no way to delete a note.
- **Permission rows:** The hiring dashboard shall check `application.move` for stage and outcome changes and `rating.set` for ratings, granted to hiring manager and admin only.
- **Own notes:** The hiring dashboard shall check `note.write_own` for writing notes, granted to interviewer, hiring manager and admin.
- **Audit names:** The data access layer shall record note.created, note.updated, application.rated, application.stage_changed, application.declined, application.withdrew, application.hired and application.reopened.
- **Audit details:** The data access layer shall record only ids, enum values and counts in audit event details.
- **Decision date:** WHEN the hiring manager sets an outcome, the hiring dashboard shall store the current time as the decision date.
- **Reopen clears date:** WHEN the hiring manager reopens an application, the hiring dashboard shall clear its decision date.
- **Clear rating:** The hiring dashboard shall let the hiring manager clear an application's rating and record the clearing in its history.
- **Reopen in a live role:** IF the role is not Open or On Hold, THEN the hiring dashboard shall refuse reopening its applications.
- **Domain refusals recorded:** IF an operation refuses an actor for a record-level rule, THEN the data access layer shall record the refusal.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: S1's role statuses and attachment count; this story adds declining open applications to Filled and Closed.
- Must not change: no works-with-minors hire gate; E06 adds it in front of E02-REQ-48.
- Must not change: no scoring against criteria or scorecards (parent PRD, Never).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-21, E02-REQ-22 | Test interviewer writes a note; hiring manager opens the profile | Hiring manager sees it; both can add notes | End-to-end test with captured email |
| Decision date, Reopen clears date | Decline an application; then reopen it | Decision date set at decline; cleared at reopen | Integration test |
| Clear rating | Set Maybe; then clear | No rating; history shows "cleared rating (was Maybe)" | Integration test |
| Reopen in a live role | Reopen a Declined application on a Filled role, then on an Open role | First refused; second allowed | Integration test |
| Audit details | Notes, reasons and ratings saved | No note text or reason in any audit event | Integration test |
| E02-REQ-23, E02-REQ-24 | Interviewer edits own note; then the hiring manager's note | Own edit saved and in history; other refused and logged | Integration test |
| E02-REQ-25, E02-REQ-26 | Rate Sam Top candidate; sort the role list by rating | Rating on profile and list; Top candidate first | End-to-end test |
| E02-REQ-43 | Interviewer sets a rating or moves a stage | Refused and logged | Negative test |
| E02-REQ-27, E02-REQ-28 | Move Sam with and without a reason | Without refused; with, new stage on profile and list | Integration test |
| E02-REQ-29, E02-REQ-30, E02-REQ-54 | Decline without, then with a reason; then try to move it | Without refused; with, outcome Declined; move refused | Integration test |
| E02-REQ-55 | Reopen a Declined and a Withdrew application with a reason | Both outcomes cleared; both can move again | Integration test |
| E02-REQ-31, E02-REQ-56 | Record a withdrawal without, then with the candidate's reason | Without refused; with, outcome Withdrew and reason kept | Integration test |
| E02-REQ-48 | Record a hire without, then with a reason | Without refused; with, outcome Hired and move refused | Integration test |
| E02-REQ-49 | Mark the role Filled with 3 open applications | All 3 Declined with the one entered reason | Integration test |
| E02-REQ-32 | Open the profile after the above | History lists each change, note, edit and rating with actor and time; if S2 is built, its uploads and removals too | End-to-end test |
| E02-REQ-50, E02-REQ-42 | Admin does each hiring manager action; every action above | Allowed; matching audit events | Automated test |

Verify: On the deployed preview, a test interviewer writes and edits a note but cannot edit the hiring manager's note or rate; the hiring manager rates, moves a stage, declines, reopens and records a hire with reasons, and the profile history lists each with who and when.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows (E02-UJ-4, E02-UJ-5), Rules, edge cases and failure modes
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md (AD-15, AD-20, AD-21)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md (#notes-rating-and-history, #moves-and-outcomes)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 adopted verbatim from the epic PRD's slice map (S3). Builds after S1, in either order with S2.
- Waits on story 1.2 because: notes, ratings and stage changes go through its permission table and audit events.
- Decision: 2026-12-14 rating sorts Top candidate, Strong, Maybe, Not a fit, then none (E02-UX-26).
- Decision: 2026-12-14 screens follow Sally's EXPERIENCE.md (notes, rating and history; moves and outcomes): one Move menu and one reason dialog for every move, clearing a rating allowed and logged, reopening only while the role is Open or On Hold (E02-UX-52..72; hiring manager).
- Decision: 2026-12-14 the profile history reads `application_history`, written in the same transaction as each change, not audit events (AD-15). If S2 is not yet built, document entries join the history when it is.
- Decision: 2026-12-14 note ownership refusals use AD-20: the domain throws `NotPermittedError` and the data access layer records it. Main (2185eb1) records only app-role refusals today, so this story adds that handling to story 1.2's layer.
- Decision: 2026-12-14 setting an outcome sets `application.decided_at` and reopening clears it; E06 reads it for retention (AD-21, Winston).
- Decision: 2026-12-14 the hiring manager approved this story's requirements and verification.
- Decision: 2026-12-14 the hiring manager confirmed the changes from Winston's and Sally's designs to this story.
- From 2.1: the close-out dialog (Mark filled / Close role, app/(staff)/roles/[roleId]/status-menu.tsx) asks only for the emailed-attachment count. Add the decline-remaining-candidates step and reason here, and extend the close-out summary in role-header.tsx with who and when (e.g. 'Dec 14 by Justin') alongside the decline summary; role.status_changed audit details currently carry from/to/attachmentCount only.
- From 2.1: the candidate profile right column (notes, history) is empty; application_history rows (kind 'added') are already written by addCandidateTx in src/hiring/candidates.ts and src/hiring/model.ts lists all 13 history kinds. Stage labels for old setup versions come from stageLabel() in src/hiring/setup-definition.ts.
