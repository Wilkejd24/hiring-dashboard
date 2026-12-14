---
id: 4
type: story
title: "Bring in hires under way"
parent: epic-candidate-profiles-and-notes
covers: [E02-REQ-07, E02-REQ-33, E02-REQ-34, E02-REQ-35, E02-REQ-36, E02-REQ-57, E02-REQ-58, E02-REQ-42, E02-REQ-43, E02-REQ-50]
okrs: []
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [1, 3, '1.2']
refined: false
hitl: true
risk: medium
---

# Bring in hires under way

## Description

An exported search from Assist AI becomes profiles in a role after the hiring manager matches its stages and reviews a preview. The hiring manager supplies a real export file for the build and the check.

## Requirements

- **E02-REQ-33 — Import candidates:** The hiring dashboard shall let the hiring manager import a CSV file of candidates into one role past Draft.
- **E02-REQ-57 — Match stages:** WHEN an import file names stages, the hiring dashboard shall ask the hiring manager to match each file stage to a role stage.
- **E02-REQ-34 — Preview before saving:** WHEN the hiring manager uploads an import file, the hiring dashboard shall list the applications to be created before saving any.
- **E02-REQ-35 — Unreadable rows:** IF an import row lacks a name or names an unmatched stage, THEN the hiring dashboard shall list that row as skipped with the cause.
- **E02-REQ-58 — Import matching:** The hiring dashboard shall apply same-person linking (E02-REQ-13) and duplicate refusal (E02-REQ-40) to each imported row.
- **E02-REQ-36 — Marked as imported:** WHEN the hiring manager confirms an import, the hiring dashboard shall create each application with its stage and outcome, marked "Imported".
- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries any change other than writing or editing their own note, THEN the hiring dashboard shall refuse it and record the refusal.
- **E02-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **Nothing saved early:** IF the hiring manager cancels the preview, THEN the hiring dashboard shall save no application.
- **Permission rows:** The hiring dashboard shall check `candidate.import` for imports, granted to hiring manager and admin only.
- **Audit names:** The data access layer shall record import.confirmed and application.created for each imported application.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: S1's same-person linking and duplicate refusal; imports reuse them.
- Must not change: outcomes keep S3's rules; imported Declined, Withdrew or Hired applications cannot move.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-33 | Import the export into a Draft role; then an Open role | Draft refused; Open accepted | Integration test |
| E02-REQ-57 | File stages "Questionnaire sent" and "Video intro received" | Hiring manager matches each to a role stage | End-to-end test |
| E02-REQ-34, Nothing saved early | Upload; cancel at the preview | Preview lists rows; cancel saves nothing | Integration test |
| E02-REQ-35 | Rows with no name and an unmatched stage | Listed as skipped with the cause | Integration test |
| E02-REQ-58 | Row matching an existing applicant; row already in the role | First linked to the applicant; second skipped as duplicate | Integration test |
| E02-REQ-36 | Confirm | Each application created with stage and outcome, marked Imported | End-to-end test with the real export |
| E02-REQ-07 | Confirm an import into a role on setup version 2 | Each imported application on version 2 | Integration test |
| E02-REQ-43, E02-REQ-50, E02-REQ-42 | Interviewer imports; admin imports | Interviewer refused and logged; admin allowed; events recorded | Automated test |

Verify: The hiring manager imports a real Assist AI export into a test role: stages are matched, the preview lists rows to create and rows skipped with causes, and confirmed rows appear marked Imported with their stage and outcome; a repeat import skips them as duplicates.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows (E02-UJ-6), Open questions
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-5)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 adopted verbatim from the epic PRD's slice map (S4). Builds after S1 and S3, since imports set outcomes.
- Waits on story 1.2 because: imports write through its data access layer.
- Person step: the hiring manager exports one current search from Assist AI and supplies the file (with test or real data, per the launch check) before the build.
- Unknown: E02-OQ-3 which Assist AI export fields map to profile fields, and whether the Google Drive resumes come in with the import; hiring manager. If Drive files come in, this story also waits on S2.
- Unknown: E02-OQ-7 whether Assist AI's Advance, Maybe and Pass map to ratings (Strong, Maybe, Not a fit) on import; hiring manager.
- Unknown: E02-OQ-4 whether imported records count toward Kept one year (INV-6) from their original decision date; hiring manager with E06.
