---
title: "Candidate profiles and notes"
template: prd-epic
version: 1.3.0
status: final
created: "2026-12-14"
updated: "2026-12-14"
sources:
  - ../epic-candidate-profiles-and-notes.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-accounts-and-permissions/tickets/story-admin-manages-users-and-app-roles-and-every-access-is-record.md
  - ../../../../../docs/brand/DESIGN.md
  - BambooHR applicant tracking help pages, read through search summaries on 2026-12-14
---

# Candidate profiles and notes

## Table of Contents

- [Context](#context) — objective, OKR bar, scope, BambooHR as reference
- [Journeys and flows](#journeys-and-flows) — role setup, adding candidates, documents, notes and ratings, stages, import from Assist AI, search
- [Requirements](#requirements) — E02-REQ-01 to E02-REQ-69
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes)
- [Instrumentation](#instrumentation)
- [Seams](#seams) — E01, E03, E04, E05, E06, file storage
- [Changes to the parent](#changes-to-the-parent)
- [Chunky story slice map](#chunky-story-slice-map) — five stories and the coverage matrix
- [Open questions](#open-questions)

## Context

**Parent:** [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), [Epic map, E02](../../../prd-hiring-dashboard/prd-hiring-dashboard.md#e02-candidate-profiles-and-notes).

**Objective:** The hiring manager creates a role, adds candidates by hand, and keeps each candidate's documents, notes, rating and stage in one profile.

**Owns:** **Role setup (CAP-1)** for roles, their flags and their stages (candidate steps go to E04); **Candidate record (CAP-2)**.

**Moves:** **No attachments (OKR-3)**. The OKR's Good band (0 documents emailed) needs the share link from E03. This epic's bar, set by the hiring manager: **every document for a hire lives in its profile.**

**Binding invariants:** **Shared by choice (INV-1)**, **Kept one year (INV-6)**, **Every access recorded (INV-9)**, **Data protected (INV-10)**.

**Out for this epic:** nothing. The hiring manager kept bulk upload, import of hires from earlier tools, search inside documents and in-app document preview in scope.

**Reference product:** candidate handling mirrors BambooHR's applicant tracking (job statuses, candidates added by hand, one profile with notes and history, other applications listed). This epic differs where the hiring manager chose: stages per role, a reason on every stage move and decline, and a rating by label instead of stars.

## Journeys and flows

**E02-UJ-1 — The hiring manager opens a role with its own stages**

1. The hiring manager creates the role "Youth Pastor", marks the role ministerial and works-with-minors, and saves the role as Draft. (E02-REQ-01, E02-REQ-02, E02-REQ-03)
2. The role starts with the default stages. The hiring manager renames "Interview" to "First interview" and adds "Reference check". (E02-REQ-04, E02-REQ-05)
3. The hiring manager moves the role from Draft to Open. The hiring dashboard saves the stage list as setup version 1. (E02-REQ-06, E02-REQ-46)
4. Midway, the hiring manager adds a stage. New applications use version 2; existing applications keep version 1. (E02-REQ-08, E02-REQ-09)
5. The hiring manager puts the role On Hold over the summer and reopens it in the fall. (E02-REQ-46)
6. After the consistory vote, the hiring manager records the hire, declines the remaining candidates with one reason, marks the role Filled, and enters how many documents were emailed during the hire. (E02-REQ-48, E02-REQ-49, E02-REQ-41)

**E02-UJ-2 — The hiring manager adds a candidate by hand**

1. A pastor forwards a resume. The hiring manager opens "Youth Pastor" and adds Sam Rivera with an email address and the source "Referral". (E02-REQ-10, E02-REQ-11, E02-REQ-47)
2. The profile shows Sam as "Added", in the role's first stage. (E02-REQ-12, E02-REQ-07)
3. Sam applied for "Worship Leader" last spring. The hiring dashboard links both applications to one person, and the profile lists the earlier application. (E02-REQ-13, E02-REQ-14)
4. The hiring manager tries to add Sam to "Youth Pastor" a second time. The hiring dashboard refuses and opens the existing application. (E02-REQ-40)
5. A second candidate has no email address yet. The hiring manager saves the candidate without one, and the profile warns that the candidate cannot get messages. Later the hiring manager adds the email address. (E02-REQ-15, E02-REQ-51, E02-REQ-52)

**E02-UJ-3 — Every document for the hire lives in the profile**

1. The hiring manager drags Sam's resume, cover letter and reference letter onto the profile at once. (E02-REQ-16, E02-REQ-17)
2. The hiring manager opens the resume and reads it in the app without downloading it. (E02-REQ-18)
3. Chad downloads the reference letter. The download link stops working after 5 minutes. (E02-REQ-19)
4. A 60 MB video file in the same upload is refused with the limit named; the other files attach. If file storage is down, the upload fails with an error and saves nothing. (E02-REQ-20, E02-REQ-60, E02-REQ-59)
5. The hiring manager removes a duplicate copy of the resume. The role's candidate list shows Sam's document count. (E02-REQ-53, E02-REQ-61)

**E02-UJ-4 — The hiring manager and Chad keep notes and mark the top candidates**

1. After the first interview, Chad writes a note on Sam's profile. The hiring manager reads Chad's note and adds their own. (E02-REQ-21, E02-REQ-22)
2. Chad corrects a typo in his note. The hiring manager cannot edit Chad's note. (E02-REQ-23, E02-REQ-24)
3. The hiring manager rates Sam "Top candidate". The role's candidate list shows the rating, sortable by rating. Chad cannot change the rating. (E02-REQ-25, E02-REQ-26, E02-REQ-43)

**E02-UJ-5 — The hiring manager moves candidates through stages and declines with a reason**

1. The hiring manager moves Sam from "First interview" to "Committee review" with the reason "Strong theology, ready for the committee". (E02-REQ-27, E02-REQ-28)
2. The hiring manager declines another candidate at "First interview" with the reason "Needs more youth ministry experience". That application can no longer move stages. (E02-REQ-29, E02-REQ-30, E02-REQ-54)
3. The decline was a mistake. The hiring manager reopens the application with a reason. (E02-REQ-55)
4. A third candidate withdraws. The hiring manager records the withdrawal with the reason the candidate gave. (E02-REQ-31, E02-REQ-56)
5. Each profile's history shows every stage change, outcome change, document, note, note edit and rating change, with who and when. (E02-REQ-32)

**E02-UJ-6 — The hiring manager brings in hires already under way**

1. The hiring manager's current searches (Worship Director, Engagement & Resources Director) live in Assist AI, with resumes in Google Drive. The hiring manager exports one search and imports the file into its role. (E02-REQ-33)
2. The hiring dashboard asks the hiring manager to match each stage in the file ("Questionnaire sent", "Video intro received") to a stage of the role. (E02-REQ-57)
3. The hiring dashboard shows each row it will create and each row it cannot read, before saving anything. (E02-REQ-34, E02-REQ-35)
4. The hiring manager confirms. Each candidate appears with the stage and outcome from the export, marked "Imported", including candidates still mid-hire. A candidate already in the role is skipped as a duplicate. Each imported candidate's Assist AI screening sort becomes a rating, and a declined candidate keeps the original decision date. (E02-REQ-36, E02-REQ-58, E02-REQ-62, E02-REQ-65)
5. With the export, the hiring manager adds the search's shared Google Drive folder, downloaded as a ZIP file. Each file attaches to the candidate its file name matches, as "Last, First" or first-last. Each Indeed application page comes in as a plain-text document. A file that matches no one or several candidates is listed in the preview, and the hiring manager assigns it to one candidate or leaves it out; a file of a refused type or size is listed as skipped with the cause. (E02-REQ-63, E02-REQ-64, E02-REQ-66, E02-REQ-67, E02-REQ-69)

**E02-UJ-7 — The hiring manager finds a candidate by what a document says**

1. The hiring manager uploads a scanned reference letter. The hiring dashboard reads its text. A photo of a certificate is marked "not searchable". (E02-REQ-44, E02-REQ-45)
2. The hiring manager remembers a resume that mentioned "Spanish" and searches "Spanish" across all roles. (E02-REQ-37, E02-REQ-38)
3. The results list each candidate whose name, notes or document text match, with the matching document named. An interviewer gets the same search. (E02-REQ-39)

**Role and permission differences.** The hiring manager does all of the above. An interviewer (Chad) views every role's candidates and documents, writes and edits only their own notes, and searches (E02-REQ-43). Admins have every hiring manager permission (E02-REQ-50). Every read and change goes through E01's data access layer and is recorded (E02-REQ-42). Per-role access is later work.

```mermaid
flowchart LR
  A[Create role, flags, stages] --> B[Open role: setup version saved]
  B --> C[Add candidate by hand or import]
  C --> D[Upload documents]
  D --> E[Notes and rating]
  E --> F{Move stage with reason}
  F -->|next stage| E
  F -->|decline with reason| G[Declined]
  F -->|withdrew| H[Withdrew]
  G -->|reopen with reason| E
  H -->|reopen with reason| E
  F -->|hire recorded| I[Hired, role Filled]
```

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

## Rules, edge cases and failure modes

Each rule below is owned by the requirement it cites; this table adds only the cases the requirements leave to judgment.

| Case | What the product does |
|---|---|
| Editing notes | The history and audit log record each edit; the profile shows the latest text (E02-REQ-23, E02-REQ-32). |
| Deleting a note | Not offered; an author edits the note instead. |
| Role statuses | BambooHR's Canceled folds into Closed. A Closed role can reopen; a Filled role cannot (diagram below). |
| Adding a candidate by hand | As in BambooHR, only name and role are required (E02-REQ-10, E02-REQ-11). |
| No email address | Same-person linking and duplicate refusal cannot run until an email address is added (E02-REQ-15). |
| Changing stages past Draft | Applications keep their setup version; removing a stage blocks only while open applications on the current version sit in it; ended applications keep the stage name from their own version (E02-REQ-08, E02-REQ-09). |
| Removed documents | Hidden from the profile, kept until E06 retention ends, and listed in the history (E02-REQ-53). |
| Word documents | Downloaded, not previewed; their text is still searchable (E02-REQ-18, E02-REQ-44). |
| Candidate rating | Records the team's judgment, not a score. Only the hiring manager and admins set it. |
| Who sees candidates | Interviewers see every role's candidates; per-role access is later work. |
| Import format | The hiring dashboard publishes its import columns (name, email address, phone, source, stage, outcome, decision date, screening sort); the Assist AI export is shaped to match. Decided 2026-12-14. |
| Import ratings | Assist AI's screening sort carries over: Advance becomes Strong, Maybe stays Maybe, Pass becomes Not a fit. No import sets Top candidate; the team sets that. A row with no sort comes in unrated (E02-REQ-62). Decided by the hiring manager 2026-12-14. |
| Import documents | The hiring manager downloads the search's shared Drive folder as a ZIP by hand and uploads it with the export, so every document for a hire lives in the profile. No Google Drive connection is built; reading the shared Drive directly with Google sign-in is Later (E02-REQ-63). Decided by the hiring manager 2026-12-14. |
| ZIP file names | A file matches when its normalized name begins with the candidate's name in either order, as in `Perri-Buechner, Victoria - Resume.pdf` and `victoria-buechner-original-application.HTML`. A surname that differs between files lands in the hand-match list; a file matching no one or several candidates is never skipped silently (E02-REQ-63, E02-REQ-64, E02-REQ-69). Decided by the hiring manager 2026-12-14. |
| Indeed application pages | Saved as text only, with scripts, styles and markup stripped; no PDF conversion. Searchable once S5 runs (E02-REQ-67). E02-OQ-8 closed by the hiring manager 2026-12-14. |
| OpenDocument text | Treated like .doc: downloaded, not previewed, not searchable, for upload and import alike (E02-REQ-20, E02-REQ-68). Decided by the hiring manager 2026-12-14. |
| Imported retention | Imported records count toward Kept one year (INV-6) from their original decision date (E02-REQ-65). Decided by the hiring manager 2026-12-14. |
| Hire and the minors checklist | E06 adds a gate: a works-with-minors role cannot record a hire until its checklist is complete. |

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Open
  Open --> OnHold
  OnHold --> Open
  Open --> Filled
  Open --> Closed
  OnHold --> Closed
  Closed --> Open
  Filled --> [*]
```

## Instrumentation

| Measure | Event or record | Read where, by whom |
|---|---|---|
| **No attachments (OKR-3)** | The count the hiring manager enters when a role is Filled or Closed (E02-REQ-41) | The role page, by the hiring manager at each hire's close |
| This epic's bar: every document lives in the profile | Document count per application on the role's candidate list (E02-REQ-61) | The role page, by the hiring manager |
| Every access recorded (INV-9) | Audit events from the data access layer, such as `role.created`, `application.viewed`, `document.downloaded`, `note.updated`, `application.stage_changed` | The access log, by the admin |

## Seams

| Other side | What this epic needs or offers | Owner | When unavailable |
|---|---|---|---|
| E01 data access layer and permission table | Needs the permission check and audit. Adds permission rows: manage roles, add and edit candidates, manage documents, move stages and record outcomes, rate, import (hiring manager, admin); view candidates and documents, write own notes, search (also interviewer) | E01 (story 1.2, being built) | This epic cannot start building before story 1.2 merges |
| E03 committee review | Offers the profile, documents, notes, rating and stages for the writeup and share link. E03's votes lead to the hire the hiring manager records here (E02-REQ-48) | E03 | — |
| E04 application and steps | Offers the role, its setup versions and the "Applied" path; E04 adds candidate steps and form questions to the setup version | E04 | — |
| E05 candidate messages | Offers applicants with email addresses; applicants without one get no messages | E05 | — |
| E06 records and safeguards | Offers every record here, including removed documents and document text kept for search, for retention, purge and export. E06 gates E02-REQ-48 for works-with-minors roles | E06 | — |
| Private file storage | Stores documents (AD-6) | Platform adapter (AD-11) | Upload refused with an error |
| OCR service | Reads text from scanned PDF pages | Chosen by Winston (E02-OQ-6) | Document saved, marked "not searchable" (E02-REQ-45) |

## Changes to the parent

Applied to the parent PRD on 2026-12-14 with the hiring manager's confirmation. Sofia syncs the initiative ticket when refining this epic.

- **Scope and non-goals, Never:** replace "Numeric interview scoring. The church does not score candidates." with "Scoring candidates against criteria or interview scorecards. A general rating that records the team's judgment is allowed."
- **Shared nouns, Role:** states become Draft, Open, On Hold, Filled, Closed.
- **Capabilities Matrix, CAP-2:** "Profile, documents, notes, rating, stages, decline with reason, history, import of hires from earlier tools, search".
- **Scope and non-goals, Later:** add "Per-role access: choosing which interviewers see which role."
- **Architecture:** no AD changes yet. Document text kept for search is applicant data under AD-4, AD-6 and AD-8. OCR adds an outside service; Winston decides it (E02-OQ-6) and may add an adapter under AD-11.

## Chunky story slice map

| Story | Outcome | Journeys |
|---|---|---|
| **S1 — Open a role and add candidates** | The hiring manager creates a role with flags and its own stages, opens it, and adds candidates by hand into one profile | E02-UJ-1, E02-UJ-2 |
| **S2 — Every document in the profile** | Documents upload one or many at a time, preview in the app, and download by short-lived link | E02-UJ-3 |
| **S3 — Notes, ratings, stages and history** | The hiring manager and Chad keep shared notes; the hiring manager rates candidates, moves, declines, reopens and records the hire with reasons; everyone reads the full history | E02-UJ-4, E02-UJ-5 |
| **S4 — Bring in hires under way** | An export of a current or past search becomes profiles in a role after a preview | E02-UJ-6 |
| **S5 — Find a candidate** | Search across roles by name, notes and document text, including scanned PDFs read by OCR | E02-UJ-7 |

Build order: S1, then S2 and S3 (either order), then S4 and S5. S5 needs S2's documents and S3's notes.

**100% REQ coverage matrix**

| Story | Items |
|---|---|
| S1 | E02-REQ-01, E02-REQ-02, E02-REQ-03, E02-REQ-04, E02-REQ-05, E02-REQ-06, E02-REQ-07, E02-REQ-08, E02-REQ-09, E02-REQ-10, E02-REQ-11, E02-REQ-12, E02-REQ-13, E02-REQ-14, E02-REQ-15, E02-REQ-40, E02-REQ-41 (OKR-3), E02-REQ-46, E02-REQ-47, E02-REQ-51, E02-REQ-52 |
| S2 | E02-REQ-16, E02-REQ-17, E02-REQ-18, E02-REQ-19, E02-REQ-20, E02-REQ-53, E02-REQ-59, E02-REQ-60, E02-REQ-61 |
| S3 | E02-REQ-21, E02-REQ-22, E02-REQ-23, E02-REQ-24, E02-REQ-25, E02-REQ-26, E02-REQ-27, E02-REQ-28, E02-REQ-29, E02-REQ-30, E02-REQ-31, E02-REQ-32, E02-REQ-48, E02-REQ-49, E02-REQ-54, E02-REQ-55, E02-REQ-56 |
| S4 | E02-REQ-20 (OpenDocument text only), E02-REQ-33, E02-REQ-34, E02-REQ-35, E02-REQ-36, E02-REQ-57, E02-REQ-58, E02-REQ-62, E02-REQ-63, E02-REQ-64, E02-REQ-65, E02-REQ-66, E02-REQ-67, E02-REQ-68, E02-REQ-69 |
| S5 | E02-REQ-37, E02-REQ-38, E02-REQ-39, E02-REQ-44, E02-REQ-45 |
| S1–S5 | E02-REQ-42, E02-REQ-43, E02-REQ-50 (each story adds its permission rows and audit events) |
| S1–S5 | Shared by choice (INV-1) and Every access recorded (INV-9), through E02-REQ-42 |
| S2 | Data protected (INV-10): documents in private storage. Kept one year (INV-6): removed documents kept (E02-REQ-53); retention itself is E06 |

All 69 requirements, the OKR-3 measurement and the four binding invariants are owned. Uncovered items: none.

## Open questions

| ID | Question | Owner | Needed by | Blocks |
|---|---|---|---|---|
| **E02-OQ-6 — OCR service** | Which OCR service runs on the current hosting (AD-9, AD-11), at what cost, and does the service keep applicant data? | Winston (architect) | Before S5 | E02-REQ-44 |
| **E03 — Rating on the share link** | Should the committee see the rating on shared candidates? | Hiring manager | Before E03 | — |
| **E05 — Candidates without email** | How does the closed-loop target (OKR-2) count candidates with no email address? | Hiring manager | Before E05 | — |
| **Later — Per-role access** | Choosing which interviewers see which role | Hiring manager | When a second interviewer joins | — |
| **Later — Read the shared Drive directly** | Import from the shared Google Drive folder with Google sign-in instead of a downloaded ZIP | Hiring manager | Later | — |

Closed: E02-OQ-8 — Indeed HTML exports: closed 2026-12-14 by the hiring manager: saved as plain text (E02-REQ-67).
