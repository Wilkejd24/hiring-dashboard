---
type: epic
title: "Candidate profiles and notes"
parent: initiative-hiring-dashboard
covers: ["CAP-1", "CAP-2"]
okrs: ["OKR-3"]
invariants: ["INV-1", "INV-6", "INV-9", "INV-10"]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
companions:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md
  - docs/brand/DESIGN.md
after: [epic-accounts-and-permissions]
refined: true
risk: high
status: done
---

# Candidate profiles and notes

## Description

The hiring manager creates a role with its own stages, adds or imports candidates, and keeps each candidate's documents, notes, rating, stage and history in one profile that Chad can read and search. Scope, journeys and edge cases are in the [epic PRD](prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md); governing decisions are AD-4, AD-5 and AD-6 in the [architecture spine](../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md).

## Outcome

The hiring manager tracks a whole hire in the app without a spreadsheet, and every document for the hire lives in the candidate's profile (OKR-3).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-3 | Applicant documents emailed as attachments during a hire | All of them | 3 or fewer | 0 | 0 | Hiring manager's count entered when a role is Filled or Closed (E02-REQ-41); Good needs E03's share link. This epic's bar: every document for a hire lives in its profile, read from the document count (E02-REQ-61) | S1, S2 |

## Invariants

- **INV-1 — Shared by choice:** The hiring dashboard shall show applicant information only to signed-in users with permission and to holders of a valid share link.
- **INV-6 — Kept one year:** The hiring dashboard shall keep each applicant's records for at least 1 year after the hiring decision for the role.
- **INV-9 — Every access recorded:** The hiring dashboard shall record who viewed or changed each applicant record, and when.
- **INV-10 — Data protected:** The hiring dashboard shall encrypt applicant data in transit and at rest.

## Requirements

**Roles and stages**

- **E02-REQ-01 — Create a role:** WHEN the hiring manager creates a role with a title, the hiring dashboard shall save the role as Draft.
- **E02-REQ-02 — Role flags:** The hiring dashboard shall let the hiring manager mark each role as ministerial, works-with-minors, both, or neither.
- **E02-REQ-03 — Role statuses:** The hiring dashboard shall keep each role in one status: Draft, Open, On Hold, Filled or Closed.
- **E02-REQ-04 — Default stages:** WHEN the hiring manager creates a role, the hiring dashboard shall give the role the parent PRD's default stages.
- **E02-REQ-05 — Edit stages:** The hiring dashboard shall let the hiring manager add, remove, rename and reorder each role's stages.
- **E02-REQ-06 — Save a setup version:** WHEN the hiring manager changes a role from Draft to Open, the hiring dashboard shall save the role's stages as setup version 1.
- **E02-REQ-07 — Application keeps its version:** WHEN a candidate is added or imported, the hiring dashboard shall link the application to the role's current setup version.
- **E02-REQ-08 — New version on change:** WHEN the hiring manager changes the stages of a role past Draft, the hiring dashboard shall save a new setup version.
- **E02-REQ-09 — Stage still in use:** IF the hiring manager removes a stage that holds open applications on the current setup version, THEN the hiring dashboard shall refuse the removal.
- **E02-REQ-46 — Allowed status changes:** IF the hiring manager requests a role status change the role status diagram does not show, THEN the hiring dashboard shall refuse the change.
- **E02-REQ-47 — Where candidates go:** IF the hiring manager adds a candidate by hand to a Draft, Filled or Closed role, THEN the hiring dashboard shall refuse it.
- **E02-REQ-48 — Record a hire:** WHEN the hiring manager records a hire with a reason, the hiring dashboard shall set the application's outcome to Hired.
- **E02-REQ-49 — Close out the role:** WHEN the hiring manager marks a role Filled or Closed, the hiring dashboard shall decline every open application with one entered reason.

**Adding and editing candidates**

- **E02-REQ-10 — Add by hand:** WHEN the hiring manager adds a candidate with a name and a role, the hiring dashboard shall create an applicant and an application.
- **E02-REQ-11 — Optional fields:** The hiring dashboard shall accept email address, phone, resume and source as optional fields when the hiring manager adds a candidate.
- **E02-REQ-12 — Marked as added:** WHEN the hiring manager adds a candidate by hand, the hiring dashboard shall mark the application "Added" in the role's first stage.
- **E02-REQ-13 — Same person:** WHEN the hiring manager adds a candidate whose email address matches an existing applicant, the hiring dashboard shall link the new application to that applicant.
- **E02-REQ-14 — Other applications:** The hiring dashboard shall list each applicant's other applications, with role and outcome, on the profile.
- **E02-REQ-15 — No email warning:** WHILE an applicant has no email address, the hiring dashboard shall show a warning that the applicant cannot get messages.
- **E02-REQ-40 — Duplicate in one role:** IF an added email address already has an application for that role, THEN the hiring dashboard shall refuse the addition and open the existing application.
- **E02-REQ-51 — Edit candidate details:** The hiring dashboard shall let the hiring manager edit an applicant's name, email address, phone and source.
- **E02-REQ-52 — Email belongs to someone else:** IF an edited email address matches another applicant, THEN the hiring dashboard shall refuse the edit and name the other applicant.

**Documents**

- **E02-REQ-16 — Upload documents:** The hiring dashboard shall let the hiring manager attach documents to an application.
- **E02-REQ-17 — Several at once:** WHEN the hiring manager selects several files in one upload, the hiring dashboard shall attach each file as a separate document.
- **E02-REQ-18 — Preview in the app:** WHEN a user opens a PDF or image document, the hiring dashboard shall show the document in the page without a download.
- **E02-REQ-19 — Short-lived download:** WHEN a user downloads a document, the hiring dashboard shall give a download link that expires after 5 minutes.
- **E02-REQ-20 — Refused file:** IF a file exceeds 25 MB or is not PDF, Word, OpenDocument text, plain text, JPEG or PNG, THEN the hiring dashboard shall refuse it.
- **E02-REQ-68 — OpenDocument text:** The hiring dashboard shall keep .odt documents for download only, without preview, and mark them "not searchable".
- **E02-REQ-59 — Storage refuses upload:** IF file storage refuses an upload, THEN the hiring dashboard shall show an error and save no document record.
- **E02-REQ-60 — One file refused:** IF one file in a multi-file upload is refused, THEN the hiring dashboard shall attach the other files and name the refused file.
- **E02-REQ-53 — Remove a document:** WHEN the hiring manager removes a document, the hiring dashboard shall hide the document from the profile and keep it for E06 retention.
- **E02-REQ-61 — Document count:** The hiring dashboard shall show each application's document count on the role's candidate list.

**Notes and ratings**

- **E02-REQ-21 — Write a note:** The hiring dashboard shall let the hiring manager and interviewers write notes on an application.
- **E02-REQ-22 — Notes are shared:** The hiring dashboard shall show every note on an application to every user who may view the application.
- **E02-REQ-23 — Edit own note:** The hiring dashboard shall let a note's author edit the note at any time.
- **E02-REQ-24 — Others' notes are read-only:** IF a user tries to edit a note that another user wrote, THEN the hiring dashboard shall refuse the edit.
- **E02-REQ-25 — Rate a candidate:** The hiring dashboard shall let the hiring manager set one rating per application: Top candidate, Strong, Maybe or Not a fit.
- **E02-REQ-26 — Rating on the list:** The hiring dashboard shall show each application's rating on the role's candidate list, sortable by rating.

**Stages, outcomes and history**

- **E02-REQ-27 — Move a stage:** WHEN the hiring manager moves an application to another stage, the hiring dashboard shall require a reason.
- **E02-REQ-28 — Stage shown:** The hiring dashboard shall show each application's current stage on the profile and on the role's candidate list.
- **E02-REQ-29 — Decline needs a reason:** WHEN the hiring manager declines an application, the hiring dashboard shall require a reason.
- **E02-REQ-30 — Decline outcome:** WHEN the hiring manager declines an application, the hiring dashboard shall set the application's outcome to Declined.
- **E02-REQ-31 — Withdrawal needs a reason:** WHEN the hiring manager records a withdrawal, the hiring dashboard shall require a reason.
- **E02-REQ-56 — Withdrawal outcome:** WHEN the hiring manager records a withdrawal, the hiring dashboard shall set the application's outcome to Withdrew.
- **E02-REQ-54 — Ended applications stay put:** IF the hiring manager moves an application with an outcome of Declined, Withdrew or Hired, THEN the hiring dashboard shall refuse the move.
- **E02-REQ-55 — Reopen by mistake:** WHEN the hiring manager reopens a Declined or Withdrew application with a reason, the hiring dashboard shall clear the outcome.
- **E02-REQ-32 — History:** The hiring dashboard shall show, on each profile, every stage change, outcome change, document, note, note edit and rating change, with actor and time.

**Import of hires from earlier tools**

- **E02-REQ-33 — Import candidates:** The hiring dashboard shall let the hiring manager import a CSV file of candidates into one role past Draft.
- **E02-REQ-57 — Match stages:** WHEN an import file names stages, the hiring dashboard shall ask the hiring manager to match each file stage to a role stage.
- **E02-REQ-34 — Preview before saving:** WHEN the hiring manager uploads an import file, the hiring dashboard shall list the applications to be created before saving any.
- **E02-REQ-35 — Unreadable rows:** IF an import row lacks a name or names an unmatched stage, THEN the hiring dashboard shall list that row as skipped with the cause.
- **E02-REQ-58 — Import matching:** The hiring dashboard shall apply same-person linking (E02-REQ-13) and duplicate refusal (E02-REQ-40) to each imported row.
- **E02-REQ-36 — Marked as imported:** WHEN the hiring manager confirms an import, the hiring dashboard shall create each application with its stage and outcome, marked "Imported".
- **E02-REQ-62 — Imported ratings:** WHEN an import row has a screening sort, the hiring dashboard shall rate Advance as Strong, Maybe as Maybe, and Pass as Not a fit.
- **E02-REQ-63 — Import documents:** WHERE an import includes a ZIP file, the hiring dashboard shall attach each file whose name begins with exactly one candidate's name, in either order.
- **E02-REQ-64 — Unmatched files:** IF an import ZIP file matches no candidate, THEN the hiring dashboard shall list it in the preview to assign or leave out.
- **E02-REQ-69 — Files matching several:** IF an import ZIP file matches two or more candidates, THEN the hiring dashboard shall list it in the preview to assign or leave out.
- **E02-REQ-66 — Refused ZIP files:** IF an import ZIP file has a refused type or size, THEN the hiring dashboard shall list the file as skipped with the cause.
- **E02-REQ-67 — Indeed application pages:** WHEN an import ZIP holds an .html or .htm file, the hiring dashboard shall save its visible text as "<file name> (Indeed application).txt".
- **E02-REQ-65 — Original decision date:** WHEN an import row has an outcome and a decision date, the hiring dashboard shall keep that date as the application's decision date.

**Search**

- **E02-REQ-37 — Search candidates:** The hiring dashboard shall let the hiring manager and interviewers search candidates by name, email address, note text and document text.
- **E02-REQ-38 — Search scope:** The hiring dashboard shall search across all roles unless the user limits the search to one role.
- **E02-REQ-39 — Match shown:** WHEN a search matches document text, the hiring dashboard shall name the matching document in the result.
- **E02-REQ-44 — Read document text:** WHEN a user uploads a PDF, Word or plain-text document, the hiring dashboard shall extract its text, using OCR on scanned PDF pages.
- **E02-REQ-45 — Text not read:** IF text extraction fails or the document is an image, THEN the hiring dashboard shall mark the document "not searchable".

**Measurement**

- **E02-REQ-41 (OKR-3) — Count at close:** WHEN the hiring manager marks a role Filled or Closed, the hiring dashboard shall require the hiring manager to enter the emailed-attachment count.

**Access**

- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries any change other than writing or editing their own note, THEN the hiring dashboard shall refuse it and record the refusal.
- **E02-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Open a role and add candidates: role with flags and its own stages, opened with setup version 1, candidates added by hand into one profile, closed out with the emailed-attachment count | E02-REQ-01, E02-REQ-02, E02-REQ-03, E02-REQ-04, E02-REQ-05, E02-REQ-06, E02-REQ-07, E02-REQ-08, E02-REQ-09, E02-REQ-10, E02-REQ-11, E02-REQ-12, E02-REQ-13, E02-REQ-14, E02-REQ-15, E02-REQ-40, E02-REQ-41, E02-REQ-46, E02-REQ-47, E02-REQ-51, E02-REQ-52; plus E02-REQ-42, E02-REQ-43, E02-REQ-50 for its rows | INV-1, INV-9 | OKR-3 (count at close) |
| **S2** | Every document in the profile: upload one or many, preview in the app, download by 5-minute link, remove, count on the list | E02-REQ-11 (resume field), E02-REQ-16, E02-REQ-17, E02-REQ-18, E02-REQ-19, E02-REQ-20, E02-REQ-53, E02-REQ-59, E02-REQ-60, E02-REQ-61; plus E02-REQ-42, E02-REQ-43, E02-REQ-50 for its rows | INV-1, INV-6, INV-9, INV-10 | OKR-3 (epic bar) |
| **S3** | Notes, ratings, stages and history: shared notes, rating, stage moves, decline, withdrawal, reopen and hire with reasons, full history | E02-REQ-21, E02-REQ-22, E02-REQ-23, E02-REQ-24, E02-REQ-25, E02-REQ-26, E02-REQ-27, E02-REQ-28, E02-REQ-29, E02-REQ-30, E02-REQ-31, E02-REQ-32, E02-REQ-48, E02-REQ-49, E02-REQ-54, E02-REQ-55, E02-REQ-56; plus E02-REQ-42, E02-REQ-43, E02-REQ-50 for its rows | INV-1, INV-9 | — |
| **S4** | Bring in hires under way: an exported search and its documents ZIP become rated profiles in a role after a preview; Indeed pages come in as text, unmatched files are assigned by hand, and .odt joins the document types | E02-REQ-07 (imports), E02-REQ-20 (OpenDocument text), E02-REQ-33, E02-REQ-34, E02-REQ-35, E02-REQ-36, E02-REQ-57, E02-REQ-58, E02-REQ-62, E02-REQ-63, E02-REQ-64, E02-REQ-65, E02-REQ-66, E02-REQ-67, E02-REQ-68, E02-REQ-69; plus E02-REQ-42, E02-REQ-43, E02-REQ-50 for its rows | INV-1, INV-6, INV-9 | — |
| **S5** | Find a candidate: search across roles by name, email, notes and document text, scanned PDFs included | E02-REQ-37, E02-REQ-38, E02-REQ-39, E02-REQ-44, E02-REQ-45; plus E02-REQ-42, E02-REQ-43, E02-REQ-50 for its rows | INV-1, INV-9, INV-10 | — |
| **S6** | Readable type in the staff app: system sans only, sentence case, no italic, minimum size and weight, added mid-epic from the hiring manager's Safari reading (DESIGN.md "App typography") | Story-local REQ-01 to REQ-10 (no E02 requirement) | — | — |

All 69 requirements, the OKR-3 measurement and the four binding invariants are owned. Retention itself (INV-6) is E06; S2 keeps removed documents for it.

## Done when

- On the deployed preview, the hiring manager opens a test role, adds a candidate, uploads documents, writes a note, rates, moves stages with reasons and records the hire, with no spreadsheet.
- Every document for that test hire is in its profile, and the role's candidate list shows each application's document count (OKR-3 epic bar, E02-REQ-61).
- Marking a role Filled or Closed requires the emailed-attachment count and shows it on the role page (OKR-3, E02-REQ-41).
- Automated tests show a test interviewer reading candidates and documents, writing and editing only their own notes and searching, refused every other change, with each refusal in the access log (INV-1, INV-9, E02-REQ-43).
- Documents sit in private storage and download only through a 5-minute link given after the permission check (INV-10, AD-6, E02-REQ-19).
- An exported search imports into a role after a preview, and a search for a word in a scanned PDF finds its candidate (E02-REQ-34, E02-REQ-44).

## Boundaries

- Non-goal: candidate steps, form questions and the public "Applied" path; E04 adds them to the setup version.
- Non-goal: candidate writeup, share link and votes; owned by E03.
- Non-goal: messages to applicants; owned by E05.
- Non-goal: retention, purge, legal hold, export and the works-with-minors hire gate; owned by E06.
- Non-goal: per-role access (Later) and scoring candidates against criteria or scorecards (Never), per the parent PRD.
- Touch point: the data access layer, permission table and audit events — every story reads and writes through them; owner: epic-accounts-and-permissions (story 1.2).
- Touch point: the private file storage adapter (AD-6, AD-11) — first built here in S2; owner: epic-candidate-profiles-and-notes.
- Touch point: the OCR service adapter (AD-11, AD-19, Google Cloud Vision) — built in S5; owner: epic-candidate-profiles-and-notes.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, section Capabilities
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, section Epic map (E02)
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows, Rules, edge cases and failure modes, Seams, Chunky story slice map
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, sections AD-4, AD-5, AD-6, AD-11, Capability map
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, sections Story seam contracts, Data schema and migrations, AD-13 to AD-23
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 epic refined by adopting the final epic PRD verbatim: 61 requirements (65 after the 2026-12-14 import answers, 69 after the Drive folder decisions), five stories from its Chunky story slice map in its build order (S1; S2 and S3; S4 and S5).
- Waits on story 1.2 because: every story reads and changes data through its data access layer, permission table and audit events (E02-REQ-42). Story 1.2 merged to main 2026-12-14 (2185eb1).
- Decision: 2026-12-14 permission rows this epic adds to story 1.2's table, per the epic PRD's Seams. Already in the table and reused: `role.manage`, `candidate.manage` (add and edit candidates), `candidate.view` (view candidates and documents), `note.write_own`. New: `document.manage` (S2), `application.move` for stages and outcomes (S3), `rating.set` (S3), `candidate.import` (S4), `candidate.search` (S5, interviewer too). New rows go to hiring manager and admin unless marked.
- Assumption: the new permission names follow story 1.2's noun.verb style; the builder may rename them, but not change who holds them. Story 1.2's rebuilt table (commit 3913386) keeps the reused names.
- Decision: 2026-12-14 S2 and S3 both touch the permission table, the candidate list and the profile with no order between them; accepted, and whichever is built second checks that document entries reach the profile history (E02-REQ-32).
- Decision: 2026-12-14 the resume field on the add-candidate form (E02-REQ-11) is built in S2 with file storage; S1 builds the other optional fields. S4 also checks that imports take the current setup version (E02-REQ-07).
- Decision: 2026-12-14 import questions settled in the epic PRD (commit 5fcbc33): imported candidates take a rating from their Assist AI screening sort: Advance to Strong, Maybe to Maybe, Pass to Not a fit, none set Top candidate, no sort stays unrated (E02-OQ-7, E02-REQ-62, hiring manager, commit e2888d8); retention counts from the original decision date (E02-OQ-4, E02-REQ-65, hiring manager); the Drive folder comes in as a ZIP matched by file name, and the dashboard publishes its own import columns (E02-OQ-3, E02-REQ-63, E02-REQ-64; settled by BMad HQ, confirmed by the hiring manager with story 2.4's approval).
- Decision: 2026-12-14 E02-OQ-8 closed (hiring manager): the import saves each Indeed .html/.htm page as a plain-text document of its visible text, "<file name> (Indeed application).txt", searchable once story 5 runs; no PDF conversion and no Browser Rendering (E02-REQ-67; Winston's AD-23).
- Decision: 2026-12-14 .odt is a document type everywhere, on upload and import: stored and downloadable, not previewed, not searchable, like .doc (hiring manager). E02-REQ-20 gains OpenDocument text and E02-REQ-68 is added; story 4 builds the change to story 2's type rules.
- Decision: 2026-12-14 a ZIP file matches a candidate whose name begins its normalized name, first-last or "Last, First"; a file matching no one or several is listed in the preview for the hiring manager to assign by hand or leave out, replacing "ambiguous files skipped"; refused types are still skipped with the cause (hiring manager; E02-REQ-63, E02-REQ-64, E02-REQ-66, E02-REQ-69). The real source is the shared Drive folder "Applications" (64 files, two naming styles, surnames that can differ).
- Decision: 2026-12-14 the hiring manager downloads the Drive folder as a ZIP and uploads it with the export (hiring manager).
- Parked: reading the shared Google Drive folder directly with Google sign-in, instead of a downloaded ZIP; hiring manager; Later (decided 2026-12-14).
- Decision: 2026-12-14 E02-OQ-6 answered: Google Cloud Vision for scanned PDF pages only, $0 at this volume, no storage or training on input; Workers Paid before S5 (AD-19; hiring manager chose it).
- Decision: 2026-12-14 Sally's ux-epic is final (EXPERIENCE.md, E02-UX-01..105, clickable mockups; 15 hiring manager decisions) and is wired into every story.
- Decision: 2026-12-14 the hiring manager chose the newest stage name for older-version applications (E02-UX-19), overriding the own-version rule in AD-13; Winston to update AD-13. The hiring manager confirmed every design-driven change to stories 1 to 4 and approved story 5; all five stories are refined.
- Decision: 2026-12-14 Winston's arch-epic is final (AD-13 to AD-22) and its story-ticket changes are applied to stories 1, 2, 3 and 5, with audit names aligned on story 4. Stage removal is refused only while open applications sit in the stage; E02-REQ-09 now says open applications (hiring manager; epic PRD b4988a7).
- Decision: 2026-12-14 story 1.2 merged to main (2185eb1): reused permission names and `withAccess` match; S1 adds `src/hiring` to the lint rule and starts migrations at 0003; S3 adds domain-refusal recording (AD-20); S5 adds the system actor (AD-17).
- Decision: 2026-12-14 Winston added AD-21 (application decision date, set by S3 and S4, read by E06) and AD-22 (import rating map, ZIP matching and limits); applied to stories 3 and 4.
- Parked: E03 rating on the share link, E05 candidates without email (OKR-2), and per-role access (Later) stay with their owners per the epic PRD's Open questions.
- Decision: 2026-12-14 story 2.6 "Readable type in the staff app" joined the epic mid-way, after the hiring manager read the deployed app in Safari and chose option A (sans only); Sally wrote DESIGN.md "App typography". Its requirements are story-local (REQ-01 to REQ-10), so `tickets.py trace` does not cover them. Recorded at close from the retrospective (F-S1, A7).
- Decision: 2026-12-14 the retrospective's verdict, accepted-with-open-items, was confirmed by the hiring manager (relayed by BMad HQ); no decision records written. See [the retrospective](epic-candidate-profiles-and-notes-retrospective.md).
- Decision: 2026-12-14 the retrospective's follow-ups go to Epic 6, so this epic closes cleanly: 6.2 Migrations run in CI before each preview deploy (before the next migration), 6.3 Launch check before the first real applicant, 6.4 Import and text-search hardening (before the next import). The stage-number colour (deferred-work) goes to Sally's next UX session and is applied with the first Epic 3 UI story.
- Decision: 2026-12-14 epic closed (done) by Sofia on the hiring manager's acceptance of the retrospective. The closure check against Done when, requirements, invariants and OKR-3 is the retrospective's Acceptance verdict section.
