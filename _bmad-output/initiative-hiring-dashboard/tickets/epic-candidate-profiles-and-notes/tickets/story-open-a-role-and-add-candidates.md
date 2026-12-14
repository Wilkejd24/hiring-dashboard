---
id: 1
type: story
title: "Open a role and add candidates"
parent: epic-candidate-profiles-and-notes
covers: [E02-REQ-01, E02-REQ-02, E02-REQ-03, E02-REQ-04, E02-REQ-05, E02-REQ-06, E02-REQ-07, E02-REQ-08, E02-REQ-09, E02-REQ-10, E02-REQ-11, E02-REQ-12, E02-REQ-13, E02-REQ-14, E02-REQ-15, E02-REQ-40, E02-REQ-41, E02-REQ-46, E02-REQ-47, E02-REQ-51, E02-REQ-52, E02-REQ-42, E02-REQ-43, E02-REQ-50]
okrs: [OKR-3]
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html, docs/brand/DESIGN.md]
after: ['1.2']
refined: true
hitl: false
risk: high
---

# Open a role and add candidates

## Description

The hiring manager creates a role with flags and its own stages, opens it, adds candidates by hand into one profile, and closes the role out with the emailed-attachment count. This story sets the role, setup-version, applicant and application records every later Epic 2 story and E04 build on.

## Requirements

- **E02-REQ-01 — Create a role:** WHEN the hiring manager creates a role with a title, the hiring dashboard shall save the role as Draft.
- **E02-REQ-02 — Role flags:** The hiring dashboard shall let the hiring manager mark each role as ministerial, works-with-minors, both, or neither.
- **E02-REQ-03 — Role statuses:** The hiring dashboard shall keep each role in one status: Draft, Open, On Hold, Filled or Closed.
- **E02-REQ-46 — Allowed status changes:** IF the hiring manager requests a role status change the role status diagram does not show, THEN the hiring dashboard shall refuse the change.
- **E02-REQ-04 — Default stages:** WHEN the hiring manager creates a role, the hiring dashboard shall give the role the parent PRD's default stages.
- **E02-REQ-05 — Edit stages:** The hiring dashboard shall let the hiring manager add, remove, rename and reorder each role's stages.
- **E02-REQ-06 — Save a setup version:** WHEN the hiring manager changes a role from Draft to Open, the hiring dashboard shall save the role's stages as setup version 1.
- **E02-REQ-08 — New version on change:** WHEN the hiring manager changes the stages of a role past Draft, the hiring dashboard shall save a new setup version.
- **E02-REQ-09 — Stage still in use:** IF the hiring manager removes a stage that holds open applications on the current setup version, THEN the hiring dashboard shall refuse the removal.
- **E02-REQ-07 — Application keeps its version:** WHEN a candidate is added or imported, the hiring dashboard shall link the application to the role's current setup version.
- **E02-REQ-47 — Where candidates go:** IF the hiring manager adds a candidate by hand to a Draft, Filled or Closed role, THEN the hiring dashboard shall refuse it.
- **E02-REQ-10 — Add by hand:** WHEN the hiring manager adds a candidate with a name and a role, the hiring dashboard shall create an applicant and an application.
- **E02-REQ-11 — Optional fields:** The hiring dashboard shall accept email address, phone, resume and source as optional fields when the hiring manager adds a candidate.
- **E02-REQ-12 — Marked as added:** WHEN the hiring manager adds a candidate by hand, the hiring dashboard shall mark the application "Added" in the role's first stage.
- **E02-REQ-13 — Same person:** WHEN the hiring manager adds a candidate whose email address matches an existing applicant, the hiring dashboard shall link the new application to that applicant.
- **E02-REQ-40 — Duplicate in one role:** IF an added email address already has an application for that role, THEN the hiring dashboard shall refuse the addition and open the existing application.
- **E02-REQ-14 — Other applications:** The hiring dashboard shall list each applicant's other applications, with role and outcome, on the profile.
- **E02-REQ-15 — No email warning:** WHILE an applicant has no email address, the hiring dashboard shall show a warning that the applicant cannot get messages.
- **E02-REQ-51 — Edit candidate details:** The hiring dashboard shall let the hiring manager edit an applicant's name, email address, phone and source.
- **E02-REQ-52 — Email belongs to someone else:** IF an edited email address matches another applicant, THEN the hiring dashboard shall refuse the edit and name the other applicant.
- **E02-REQ-41 (OKR-3) — Count at close:** WHEN the hiring manager marks a role Filled or Closed, the hiring dashboard shall require the hiring manager to enter the emailed-attachment count.
- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries any change other than writing or editing their own note, THEN the hiring dashboard shall refuse it and record the refusal.
- **E02-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **Count shown (OKR-3):** WHEN a role is Filled or Closed, the hiring dashboard shall show the entered emailed-attachment count on the role page.
- **Permission rows:** The hiring dashboard shall check `role.manage` and `candidate.manage` for role and candidate changes, granted to hiring manager and admin only.
- **Interviewers view:** The hiring dashboard shall let interviewers view roles, candidate lists and profiles through `candidate.view`.
- **Audit names:** The data access layer shall record role.created, role.updated, role.stages_changed, role.status_changed, role.listed, role.viewed, application.created, application.viewed and applicant.updated.
- **Audit details:** The data access layer shall record only ids, enum values and counts in audit event details.
- **Role details:** The hiring dashboard shall let the hiring manager edit a role's title and flags, except on Filled roles, without a new setup version.
- **Reopen a Closed role:** WHEN the hiring manager reopens a Closed role, the hiring dashboard shall leave its close-out declines Declined.
- **Roles home:** The hiring dashboard shall open on the roles home for staff, with a Roles link in the header.
- **Newest stage name:** The hiring dashboard shall show each application's stage by its name in the role's current setup version.
- **Removed stage name:** IF an application's stage is gone from the current version, THEN the hiring dashboard shall show its own version's name with a version tag.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: story 1.2's existing permission rows and audit behavior; this story only uses them.
- Must not change: no resume upload (S2 adds it to the add form), no documents, notes, ratings, stage moves or outcomes; S2 and S3 add them. Marking a role Filled or Closed here sets the status and count only; S3 adds declining the open applications (E02-REQ-49).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-01, E02-REQ-02 | Create "Youth Pastor", ministerial and works-with-minors | Role saved as Draft with both flags; role.created logged | Integration test |
| E02-REQ-04, E02-REQ-05 | New role; rename, add, remove and reorder stages | Starts with the six default stages; edits saved in order | Integration test |
| E02-REQ-06, E02-REQ-08 | Open the role; later add a stage | Setup version 1 saved at Open; version 2 after the change | Integration test |
| E02-REQ-07 | Add a candidate before and after the change | First application on version 1, second on version 2 | Integration test |
| E02-REQ-09 | Remove a stage holding an open current-version application; then one holding only declined applications | First refused, stage kept; second allowed | Negative test |
| Newest stage name, Removed stage name | Rename "Interview" to "First interview" in version 2; remove "Committee interview"; open version 1 applications in each | First shows "First interview"; second shows "Committee interview v1" | Integration test |
| Role details | Edit title and flags on an Open role; try on a Filled role | Saved with no new setup version and role.updated logged; Filled refused | Integration test |
| Reopen a Closed role | Close a role with 2 open applications; reopen it | Role Open; both applications still Declined | Integration test |
| Audit details | Each audit event above | Details hold ids, enum values and counts only; no names, emails or reasons | Integration test |
| E02-REQ-03, E02-REQ-46 | Each status change in and out of the role status diagram | Allowed ones apply; Filled to Open and Draft to Filled refused | Table-driven test |
| E02-REQ-47 | Add by hand to a Draft, Filled or Closed role | Refused; nothing created | Negative test |
| E02-REQ-10, E02-REQ-11, E02-REQ-12 | Add Sam Rivera with email and source Referral | Applicant and application created, marked Added, in the first stage | End-to-end test |
| E02-REQ-13, E02-REQ-14 | Add the same email to a second role | One applicant; profile lists the other application with role and outcome | Integration test |
| E02-REQ-40 | Add the same email to the same role | Refused; existing application opens | End-to-end test |
| E02-REQ-15 | Add a candidate with no email; then add one | Warning shown; warning gone after the edit | End-to-end test |
| E02-REQ-51, E02-REQ-52 | Edit name and phone; edit email to another applicant's | Edit saved; email edit refused naming the other applicant | Integration test |
| E02-REQ-41, Count shown | Mark the role Filled without a count; then with 2 | Refused without; with 2, Filled and 2 shown on the role page | End-to-end test |
| E02-REQ-43, Permission rows | Test interviewer creates a role, adds or edits a candidate | Each refused and logged; profile still readable | End-to-end test with captured email |
| E02-REQ-50 | Admin does each hiring manager action | All allowed | Automated test over the permission table |
| E02-REQ-42, Audit names | Each action above | Matching audit event with actor and time; no direct database read in pages | Integration test; lint rule from story 1.2 |

Verify: On the deployed preview, the hiring manager creates and opens "Youth Pastor", renames a stage, adds Sam Rivera and a candidate without email, is refused a duplicate, marks the role Filled with an attachment count, and sees each step in the access log.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows (E02-UJ-1, E02-UJ-2), Rules, edge cases and failure modes
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, section Shared nouns and seams (default stages)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-5)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md (AD-13, AD-14, AD-15)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md (#roles-home, #role-page-and-stage-editor, #role-candidate-list, #candidate-profile, #add-candidate)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 adopted verbatim from the epic PRD's slice map (S1). Default stages are the parent PRD's: Applied, Interview, Committee review, Committee interview, Committee vote, Consistory vote; Hired, Declined and Withdrew are outcomes, not stages.
- Waits on story 1.2 because: it builds the data access layer, permission table and audit events this story uses.
- Decision: 2026-12-14 "Added", "Imported" and E04's "Applied" are the application's origin; source is the optional free-text field, such as Referral (AD-14).
- Decision: 2026-12-14 the setup version is one definition value E04 extends; version 1 locks when the role leaves Draft, and a stage keeps its id across versions (AD-13).
- Decision: 2026-12-14 screens follow Sally\'s EXPERIENCE.md (roles home, role page and stage editor, candidate list, profile, add candidate): data pages widen to `max-w-6xl`, the header gains a Roles link, the list opens on Active, and rating sorts Top candidate, Strong, Maybe, Not a fit, then none (E02-UX-01..37, 73..78).
- Note: AD-13\'s stable stage ids give Sally\'s "stable stage identity" (E02-UX-19); no schema change is needed.
- Decision: 2026-12-14 the hiring manager chose the newest stage name for applications on older setup versions (E02-UX-19), over the own-version name in AD-13; AD-13's stable stage ids make it possible, so the E02-UX-19a fallback is not built. The Move menu still lists only the application's own version's stages (E02-UX-65).
- Note: E02-UX-13\'s message counts candidates in the stage; with E02-REQ-09 narrowed, it counts open applications only.
- Decision: 2026-12-14 stage removal is refused only while open applications on the current version sit in the stage; ended applications do not block it. E02-REQ-09 now says open applications (hiring manager; epic PRD b4988a7).
- Decision: 2026-12-14 this story creates the person, role, setup-version, application and history tables, with the whole history kind list so S2 and S3 can build in parallel (AD-14, AD-15), and adds `src/hiring` to the module-direction lint rule. The application table includes `decided_at` for S3 and S4 (AD-21).
- Re-check against main 2185eb1 (story 1.2 merged): permission names and the `withAccess` and `assertAccess` shapes match the arch-epic; the lint rule does not cover `src/hiring` yet (this story adds it); the last migration is 0002, so Epic 2 migrations start at 0003.
- High risk check: before S2 and S3 start, a reviewer confirms the role, setup-version and application records against AD-5 and E04's Epic map entry.
- Decision: 2026-12-14 the hiring manager approved this story's requirements and verification.
- Decision: 2026-12-14 the hiring manager confirmed the changes from Winston's and Sally's designs to this story.
