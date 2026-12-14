---
id: 4
type: story
title: "Bring in hires under way"
parent: epic-candidate-profiles-and-notes
covers: [E02-REQ-07, E02-REQ-33, E02-REQ-34, E02-REQ-35, E02-REQ-36, E02-REQ-57, E02-REQ-58, E02-REQ-62, E02-REQ-63, E02-REQ-64, E02-REQ-65, E02-REQ-42, E02-REQ-43, E02-REQ-50]
okrs: []
invariants: [INV-1, INV-6, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html, docs/brand/DESIGN.md]
after: [1, 2, 3, '1.2']
refined: true
hitl: true
risk: medium
---

# Bring in hires under way

## Description

An exported search from Assist AI, with its Google Drive folder as a ZIP, becomes rated profiles with their documents in a role after the hiring manager matches its stages and reviews a preview. The hiring manager supplies a real export and ZIP, shaped to the dashboard's import columns, for the build and the check.

## Requirements

- **E02-REQ-33 — Import candidates:** The hiring dashboard shall let the hiring manager import a CSV file of candidates into one role past Draft.
- **E02-REQ-57 — Match stages:** WHEN an import file names stages, the hiring dashboard shall ask the hiring manager to match each file stage to a role stage.
- **E02-REQ-34 — Preview before saving:** WHEN the hiring manager uploads an import file, the hiring dashboard shall list the applications to be created before saving any.
- **E02-REQ-35 — Unreadable rows:** IF an import row lacks a name or names an unmatched stage, THEN the hiring dashboard shall list that row as skipped with the cause.
- **E02-REQ-58 — Import matching:** The hiring dashboard shall apply same-person linking (E02-REQ-13) and duplicate refusal (E02-REQ-40) to each imported row.
- **E02-REQ-36 — Marked as imported:** WHEN the hiring manager confirms an import, the hiring dashboard shall create each application with its stage and outcome, marked "Imported".
- **E02-REQ-62 — Imported ratings:** WHEN an import row has a screening sort, the hiring dashboard shall rate Advance as Strong, Maybe as Maybe, and Pass as Not a fit.
- **E02-REQ-63 — Import documents:** WHERE an import includes a ZIP file, the hiring dashboard shall attach each file to the candidate whose name begins the file name.
- **E02-REQ-64 — Unmatched files:** IF an import ZIP file matches no candidate or has a refused type, THEN the hiring dashboard shall list the file as skipped.
- **E02-REQ-65 — Original decision date:** WHEN an import row has an outcome and a decision date, the hiring dashboard shall keep that date as the application's decision date.
- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries any change other than writing or editing their own note, THEN the hiring dashboard shall refuse it and record the refusal.
- **E02-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **ZIP file match:** The hiring dashboard shall match a ZIP file to a candidate when the file name, normalized, begins with that candidate's name.
- **Ambiguous files:** IF a ZIP file name matches two or more candidates, THEN the hiring dashboard shall list the file as skipped.
- **New applications only:** The hiring dashboard shall attach ZIP files only to applications that the same import creates.
- **ZIP limits:** IF an import ZIP exceeds 100 MB or 200 files, THEN the hiring dashboard shall refuse the ZIP.
- **One file fails:** IF storing one ZIP file fails, THEN the hiring dashboard shall list that file as skipped and keep the created applications.
- **No decision date:** IF an imported outcome has no decision date, THEN the hiring dashboard shall use the import time.
- **Match outcomes:** WHEN an import file has outcome values, the hiring dashboard shall ask the hiring manager to match each to an outcome or none.
- **Preview shows ratings and dates:** The hiring dashboard shall show each row's rating from the screening sort and its decision date in the import preview.
- **Preview shows files:** The hiring dashboard shall list in the import preview each ZIP file with its candidate, and each skipped file with its cause.
- **Import columns:** The hiring dashboard shall publish its import columns: name, email address, phone, source, stage, outcome, decision date and screening sort.
- **Nothing saved early:** IF the hiring manager cancels the preview, THEN the hiring dashboard shall save no application.
- **Permission rows:** The hiring dashboard shall check `candidate.import` for imports, granted to hiring manager and admin only.
- **Audit names:** The data access layer shall record one candidate.imported event listing the created application ids.
- **Audit details:** The data access layer shall record only ids, enum values and counts in audit event details.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-6` (Kept one year), `INV-9` (Every access recorded)
- Must not change: S1's same-person linking and duplicate refusal; imports reuse them.
- Must not change: S3's rating labels; imports set only Strong, Maybe or Not a fit.
- Must not change: S2's file types, size limit and private storage; ZIP files attach through them.
- Must not change: no Google Drive connection; documents come only from the ZIP.
- Must not change: outcomes keep S3's rules; imported Declined, Withdrew or Hired applications cannot move.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-33 | Import the export into a Draft role; then an Open role | Draft refused; Open accepted | Integration test |
| E02-REQ-57 | File stages "Questionnaire sent" and "Video intro received" | Hiring manager matches each to a role stage | End-to-end test |
| E02-REQ-34, Nothing saved early | Upload; cancel at the preview | Preview lists rows; cancel saves nothing | Integration test |
| E02-REQ-35 | Rows with no name and an unmatched stage | Listed as skipped with the cause | Integration test |
| E02-REQ-58 | Row matching an existing applicant; row already in the role | First linked to the applicant; second skipped as duplicate | Integration test |
| E02-REQ-36 | Confirm | Each application created with stage and outcome, marked Imported | End-to-end test with the real export and ZIP |
| E02-REQ-07 | Confirm an import into a role on setup version 2 | Each imported application on version 2 | Integration test |
| E02-REQ-62 | Confirm rows with Advance, Maybe, Pass and no sort | Strong, Maybe, Not a fit, and unrated; none Top candidate | Integration test |
| E02-REQ-63 | ZIP with "Sam Rivera resume.pdf" and "Sam Rivera cover.docx" | Both attach to Sam's imported application | Integration test |
| E02-REQ-64 | ZIP with a file matching no one and an Indeed .html file | Both listed as skipped in the preview; neither attached | Integration test |
| E02-REQ-65 | Row with outcome Declined and decision date 2025-05-01 | Application's decision date is 2025-05-01 | Integration test |
| ZIP file match, Ambiguous files | Files "sam_rivera-resume.pdf", "Sam Riverado.pdf", and a file matching two candidates | First attaches to Sam Rivera; other two skipped | Integration test |
| New applications only | ZIP file for a row skipped as a duplicate | File skipped, nothing attached to the existing application | Integration test |
| ZIP limits | 101 MB ZIP; ZIP with 201 files | Both refused before preview | Integration test |
| One file fails | File store fails on one file | That file skipped; applications and other files kept | Integration test with a failing adapter |
| No decision date | Declined row with no date | Decision date is the import time | Integration test |
| Match outcomes | File outcomes "Not selected" and "Hired" | Matched to Declined and Hired before review | End-to-end test |
| Preview shows ratings and dates, Preview shows files | Upload a CSV and ZIP | Review lists rating, decision date and files per row, plus skipped files with causes | End-to-end test |
| Import columns | Open the import page | Column list shown and downloadable as a CSV header | End-to-end test |
| E02-REQ-43, E02-REQ-50, E02-REQ-42 | Interviewer imports; admin imports | Interviewer refused and logged; admin allowed; events recorded | Automated test |

Verify: The hiring manager imports a real Assist AI export and its Drive folder ZIP into a test role: stages are matched, the preview lists rows and files to create and those skipped with causes, and confirmed candidates appear marked Imported with their stage, rating from the screening sort, outcome, decision date and resumes; a repeat import skips them as duplicates.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows (E02-UJ-6), Open questions
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-5)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md (AD-13, AD-14, AD-15, AD-16, AD-21, AD-22)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md (#import)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 adopted verbatim from the epic PRD's slice map (S4). Builds after S1, S2 and S3: imports set outcomes and attach documents.
- Waits on story 1.2 because: imports write through its data access layer.
- Person step: the hiring manager exports one current search from Assist AI in the dashboard's import columns, downloads its Drive folder as a ZIP, and supplies both (test or real data, per the launch check) before the build.
- Decision: 2026-12-14 imported candidates take a rating from their screening sort, Advance to Strong, Maybe to Maybe, Pass to Not a fit; none set Top candidate; no sort stays unrated (E02-OQ-7, corrected in commit e2888d8). They keep their original decision date for retention (E02-OQ-4); hiring manager, recorded in the epic PRD.
- Decision: 2026-12-14 the Drive folder comes in as a ZIP matched by the candidate name at the start of each file name, and the dashboard publishes its own import columns; no Google Drive connection (E02-OQ-3). Settled by BMad HQ on the hiring manager's behalf; confirmed by the hiring manager with this story's approval.
- Decision: 2026-12-14 the decision date is stored on the application (`decided_at`), set from the row's date; the import writes no backdated history entry, and E06 reads the column (AD-21, Winston).
- Decision: 2026-12-14 ZIP matching, limits and the rating map follow AD-22: normalized names, ambiguous or refused files skipped, files only for applications this import creates, one ZIP of at most 100 MB and 200 files, and a failed file leaves the applications in place (Winston).
- Builder check: the 100 MB limit comes from Cloudflare's request size limit as Winston recalled it; confirm it before building.
- Decision: 2026-12-14 screens follow Sally\'s EXPERIENCE.md#import (E02-UX-79..88): four steps, nothing saved before "Import n candidates", Import on every role past Draft, and outcome matching (E02-UX-82a). The published import columns remove the "Match columns" step (E02-UX-89). Step 1 also accepts the optional ZIP.
- Note: Sally worked from E02-REQ-01..61; the three preview lines above give E02-REQ-62..65 their home in steps 1 and 3. Her mockup does not show them yet; offered back to her, not blocking.
- Assumption: a file with no stage column puts every row in the role\'s first stage (E02-UX-83).
- Open question: E02-OQ-8 Winston's lean is to keep skipping Indeed .html files, or save each as a plain-text document of its visible text; converting to PDF would tie the step to Cloudflare. Hiring manager; before this story is built.
- Decision: 2026-12-14 the hiring manager approved this story's requirements and verification, including the rating mapping, the ZIP import, the import columns and skipping ambiguous file names.
- Decision: 2026-12-14 the hiring manager confirmed the changes from Winston's and Sally's designs to this story.
