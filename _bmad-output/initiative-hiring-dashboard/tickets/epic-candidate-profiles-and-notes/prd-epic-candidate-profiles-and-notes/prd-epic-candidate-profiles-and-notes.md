---
title: "Candidate profiles and notes"
template: prd-epic
version: 1.2.0
status: draft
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
- [Invariants](#invariants)
- [Journeys and flows](#journeys-and-flows) — role setup, adding candidates, documents, notes and ratings, stages, import, search
- [Requirements](#requirements) — E02-REQ-01 to E02-REQ-45
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes)
- [Instrumentation](#instrumentation)
- [Seams](#seams) — E01, E03, E04, E05, E06, file storage
- [Product specifics](#product-specifics)
- [Changes to the parent](#changes-to-the-parent)
- [Chunky story slice map](#chunky-story-slice-map) — five stories and the coverage matrix
- [Open questions](#open-questions)

## Context
<!-- open -->

**Parent:** [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), [Epic map, E02](../../../prd-hiring-dashboard/prd-hiring-dashboard.md#e02-candidate-profiles-and-notes).

**Objective:** The hiring manager creates a role, adds candidates by hand, and keeps each candidate's documents, notes, rating and stage in one profile.

**Owns:** **Role setup (CAP-1)** for roles, their flags and their stages (candidate steps go to E04); **Candidate record (CAP-2)**.

**Moves:** **No attachments (OKR-3)**. The OKR's Good band (0 documents emailed) needs the share link from E03. This epic's bar, set by the hiring manager: **every document for a hire lives in its profile.**

**Binding invariants:** **Shared by choice (INV-1)**, **Kept one year (INV-6)**, **Every access recorded (INV-9)**, **Data protected (INV-10)**.

**Out for this epic:** nothing. The hiring manager kept bulk upload, import of past hires, search inside documents and in-app document preview in scope.

**Reference product:** candidate handling mirrors BambooHR's applicant tracking (job statuses, candidates added by hand, one profile with notes and history, other applications listed). This epic differs where the hiring manager chose: stages per role, a reason on every stage move and decline, and a rating by label instead of stars.

## Invariants
<!-- settled out: this epic adds no local invariants; it inherits INV-1, INV-6, INV-9 and INV-10 from the parent. -->

## Journeys and flows
<!-- open -->

**E02-UJ-1 — The hiring manager opens a role with its own stages**

1. The hiring manager creates the role "Youth Pastor", marks the role ministerial and works-with-minors, and saves the role as Draft. (E02-REQ-01, E02-REQ-02, E02-REQ-03)
2. The role starts with the default stages. She renames "Interview" to "First interview" and adds "Reference check". (E02-REQ-04, E02-REQ-05)
3. She opens the role. The hiring dashboard saves the stage list as version 1 of the role's setup. (E02-REQ-06, E02-REQ-07)
4. Midway, she adds a stage. New applications use version 2; existing applications keep version 1. (E02-REQ-08)
5. She puts the role On Hold over the summer, then marks the role Filled after the consistory vote. (E02-REQ-03, E02-REQ-09)

**E02-UJ-2 — The hiring manager adds a candidate by hand**

1. A pastor forwards a resume. The hiring manager opens "Youth Pastor" and adds Sam Rivera with an email address and the source "Referral". (E02-REQ-10, E02-REQ-11)
2. The profile shows Sam as "Added", in the role's first stage. (E02-REQ-12)
3. Sam applied for "Worship Leader" last spring. The hiring dashboard links both applications to one person, and the profile lists the earlier application. (E02-REQ-13, E02-REQ-14)
4. A second candidate has no email address yet. The hiring manager saves the candidate without one, and the profile warns that the candidate cannot get messages. (E02-REQ-15)

**E02-UJ-3 — Every document for the hire lives in the profile**

1. The hiring manager drags Sam's resume, cover letter and reference letter onto the profile at once. (E02-REQ-16, E02-REQ-17)
2. She opens the resume and reads it in the app without downloading it. (E02-REQ-18)
3. Chad downloads the reference letter. The download link stops working after 5 minutes. (E02-REQ-19)
4. A 60 MB video file is refused with the size limit named, and nothing is saved. (E02-REQ-20)

**E02-UJ-4 — The hiring manager and Chad keep notes and mark the top candidates**

1. After the first interview, Chad writes a note on Sam's profile. The hiring manager reads Chad's note and adds her own. (E02-REQ-21, E02-REQ-22)
2. Chad corrects a typo in his note. The hiring manager cannot edit Chad's note. (E02-REQ-23, E02-REQ-24)
3. The hiring manager rates Sam "Top candidate". The role's candidate list shows the rating, and she sorts the list by rating. (E02-REQ-25, E02-REQ-26)

**E02-UJ-5 — The hiring manager moves candidates through stages and declines with a reason**

1. The hiring manager moves Sam from "First interview" to "Committee review" with the reason "Strong theology, ready for the committee". (E02-REQ-27, E02-REQ-28)
2. She declines another candidate at "First interview" with the reason "Needs more youth ministry experience". (E02-REQ-29, E02-REQ-30)
3. Sam withdraws. She records the withdrawal with the reason Sam gave. (E02-REQ-31)
4. Sam's history shows each stage change, document, note, rating and edit, with who and when. (E02-REQ-32)

**E02-UJ-6 — The hiring manager imports past hires**

1. The hiring manager uploads last year's hiring spreadsheet for the closed role "Office Manager". (E02-REQ-33)
2. The hiring dashboard shows each row it will create and each row it cannot read, before saving anything. (E02-REQ-34, E02-REQ-35)
3. She confirms. Each candidate appears with the stage and outcome from the spreadsheet, marked "Imported". (E02-REQ-36)

**E02-UJ-7 — The hiring manager finds a candidate by what a document says**

1. The hiring manager remembers a resume that mentioned "Spanish". She searches "Spanish" across all roles. (E02-REQ-37, E02-REQ-38)
2. The results list each candidate whose name, notes or document text match, with the matching document named. An interviewer gets the same search. (E02-REQ-39)

**Role and permission differences.** The hiring manager does all of the above. An interviewer (Chad) views every role's candidates and documents, writes and edits only their own notes, and searches. Admins have every hiring manager permission. Per-role access (choosing which interviewers see which role) is later work.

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
  F -->|consistory approves| I[Hired, role Filled]
```

## Requirements
<!-- open -->

**Roles and stages**

- **E02-REQ-01 — Create a role:** WHEN the hiring manager creates a role with a title, the hiring dashboard shall save the role as Draft.
- **E02-REQ-02 — Role flags:** The hiring dashboard shall let the hiring manager mark each role as ministerial, works-with-minors, both, or neither.
- **E02-REQ-03 — Role statuses:** The hiring dashboard shall keep each role in one status: Draft, Open, On Hold, Filled or Closed.
- **E02-REQ-04 — Default stages:** WHEN the hiring manager creates a role, the hiring dashboard shall give the role the parent PRD's default stages.
- **E02-REQ-05 — Edit stages:** The hiring dashboard shall let the hiring manager add, remove, rename and reorder each role's stages.
- **E02-REQ-06 — Save a setup version:** WHEN the hiring manager opens a role, the hiring dashboard shall save the role's stages as a numbered setup version.
- **E02-REQ-07 — Application keeps its version:** WHEN a candidate is added to a role, the hiring dashboard shall link the application to the role's current setup version.
- **E02-REQ-08 — New version on change:** WHEN the hiring manager changes an open role's stages, the hiring dashboard shall save a new setup version for new applications only.
- **E02-REQ-09 — Stage still in use:** IF the hiring manager removes a stage that holds applications, THEN the hiring dashboard shall refuse the removal and name the count.

**Adding candidates**

- **E02-REQ-10 — Add by hand:** WHEN the hiring manager adds a candidate with a name and a role, the hiring dashboard shall create an applicant and an application.
- **E02-REQ-11 — Optional fields:** The hiring dashboard shall accept email address, phone, resume and source as optional fields when the hiring manager adds a candidate.
- **E02-REQ-12 — Marked as added:** The hiring dashboard shall show "Added" on each application the hiring manager added by hand, and place the application in the role's first stage.
- **E02-REQ-13 — Same person:** WHEN the hiring manager adds a candidate whose email address matches an existing applicant, the hiring dashboard shall link the new application to that applicant.
- **E02-REQ-14 — Other applications:** The hiring dashboard shall list each applicant's other applications, with role and outcome, on the profile.
- **E02-REQ-15 — No email warning:** WHILE an applicant has no email address, the hiring dashboard shall show a warning that the applicant cannot get messages.
- **E02-REQ-40 — Duplicate in one role:** IF an added email address already has an application for that role, THEN the hiring dashboard shall refuse the addition and open the existing application.

**Documents**

- **E02-REQ-16 — Upload documents:** The hiring dashboard shall let the hiring manager attach documents to an application.
- **E02-REQ-17 — Several at once:** WHEN the hiring manager selects several files in one upload, the hiring dashboard shall attach each file as a separate document.
- **E02-REQ-18 — Preview in the app:** WHEN a user opens a PDF or image document, the hiring dashboard shall show the document in the page without a download.
- **E02-REQ-19 — Short-lived download:** WHEN a user downloads a document, the hiring dashboard shall give a download link that expires after 5 minutes.
- **E02-REQ-20 — Refused file:** IF a file exceeds 25 MB or is not PDF, Word, plain text, JPEG or PNG, THEN the hiring dashboard shall refuse the file.

**Notes and ratings**

- **E02-REQ-21 — Write a note:** The hiring dashboard shall let the hiring manager and interviewers write notes on an application.
- **E02-REQ-22 — Notes are shared:** The hiring dashboard shall show every note on an application to every user who may view the application.
- **E02-REQ-23 — Edit own note:** The hiring dashboard shall let a note's author edit the note at any time.
- **E02-REQ-24 — Others' notes are read-only:** IF a user tries to edit a note that another user wrote, THEN the hiring dashboard shall refuse the edit.
- **E02-REQ-25 — Rate a candidate:** The hiring dashboard shall let the hiring manager set one rating per application: Top candidate, Strong, Maybe or Not a fit.
- **E02-REQ-26 — Rating on the list:** The hiring dashboard shall show each application's rating on the role's candidate list, sortable by rating.

**Stages, declines and history**

- **E02-REQ-27 — Move a stage:** WHEN the hiring manager moves an application to another stage, the hiring dashboard shall require a reason.
- **E02-REQ-28 — Stage shown:** The hiring dashboard shall show each application's current stage on the profile and on the role's candidate list.
- **E02-REQ-29 — Decline:** WHEN the hiring manager declines an application, the hiring dashboard shall require a reason.
- **E02-REQ-30 — Declined is final for the role:** WHEN the hiring manager declines an application, the hiring dashboard shall set the application's outcome to Declined.
- **E02-REQ-31 — Withdrew:** WHEN the hiring manager records a withdrawal with a reason, the hiring dashboard shall set the application's outcome to Withdrew.
- **E02-REQ-32 — History:** The hiring dashboard shall show, on each profile, every stage change, document, note, note edit and rating change, with actor and time.

**Import of past hires**

- **E02-REQ-33 — Import a spreadsheet:** The hiring dashboard shall let the hiring manager import a CSV file of candidates into one role.
- **E02-REQ-34 — Preview before saving:** WHEN the hiring manager uploads an import file, the hiring dashboard shall list the applications to be created before saving any.
- **E02-REQ-35 — Unreadable rows:** IF an import row lacks a name or names an unknown stage, THEN the hiring dashboard shall list that row as skipped with the cause.
- **E02-REQ-36 — Marked as imported:** WHEN the hiring manager confirms an import, the hiring dashboard shall create each application with its stage and outcome, marked "Imported".

**Search**

- **E02-REQ-37 — Search candidates:** The hiring dashboard shall let the hiring manager and interviewers search candidates by name, email address, note text and document text.
- **E02-REQ-38 — Search scope:** The hiring dashboard shall search across all roles unless the user limits the search to one role.
- **E02-REQ-44 — Read scanned text:** WHEN a user uploads a PDF, the hiring dashboard shall extract the PDF's text, using OCR on scanned pages, for search.
- **E02-REQ-45 — Text not read:** IF text extraction fails for a document, THEN the hiring dashboard shall keep the document and mark the document "not searchable".
- **E02-REQ-39 — Match shown:** WHEN a search matches document text, the hiring dashboard shall name the matching document in the result.

**Measurement**

- **E02-REQ-41 (OKR-3) — Count at close:** WHEN the hiring manager marks a role Filled or Closed, the hiring dashboard shall record the count of documents emailed as attachments.

**Access**

- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries to change a role, stage, rating or another user's note, THEN the hiring dashboard shall refuse it and record the refusal.

## Rules, edge cases and failure modes
<!-- open -->

| Case | What the product does |
|---|---|
| Who reads notes | The hiring manager and interviewers each read every note on an application, their own and each other's (E02-REQ-22). |
| Editing notes | A note's author can edit it freely after saving; the history and audit log record the edit (E02-REQ-23, E02-REQ-32). |
| Someone else's note | Refused (E02-REQ-24). |
| Stage change | A reason is required with every move (E02-REQ-27). |
| Decline | A reason is required with every decline (E02-REQ-29). |
| History | Every stage change, document, note, note edit and rating change, with who and when (E02-REQ-32). |
| Role statuses | Draft, Open, On Hold, Filled or Closed. BambooHR's Canceled folds into Closed (E02-REQ-03). |
| Adding a candidate by hand | Name and role are required; email address, phone, resume and source are optional, as in BambooHR. Marked "Added" (E02-REQ-10 to E02-REQ-12). |
| No email address | Saved, with a warning that the candidate cannot get messages; no duplicate matching is possible (E02-REQ-15). |
| Same person, second role | The same email address links to the same applicant; the profile lists their other applications (E02-REQ-13, E02-REQ-14). |
| Same person, same role | Refused; the existing application opens (E02-REQ-40). |
| Removing a stage in use | Refused, with the count of applications in the stage (E02-REQ-09). |
| Changing stages on an open role | A new setup version for new applications; existing applications keep theirs (E02-REQ-08). |
| Large or wrong file type | Refused, with the 25 MB limit and allowed types (PDF, Word, plain text, JPEG, PNG) shown; nothing saved (E02-REQ-20). |
| File storage unavailable | The upload fails with an error; no document record is saved. [ASSUMPTION] |
| Word documents | Downloaded, not previewed (E02-REQ-18 covers PDF and images). |
| Candidate rating | One shared label per application: Top candidate, Strong, Maybe or Not a fit. It records the team's judgment, not a score (E02-REQ-25). |
| Who sees candidates | Interviewers see every role's candidates (E01 permission table); per-role access is later work. |
| Import errors | Unreadable rows are skipped and listed; nothing saves until the hiring manager confirms (E02-REQ-34, E02-REQ-35). |
| Scanned PDFs | The hiring dashboard reads the text of every uploaded PDF, scanned or not, so document search finds it (E02-REQ-44). |
| Text reading fails | The document is still saved; the profile marks it "not searchable" (E02-REQ-45). |

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Open
  Open --> OnHold
  OnHold --> Open
  Open --> Filled
  Open --> Closed
  OnHold --> Closed
  Filled --> [*]
  Closed --> [*]
```

## Instrumentation
<!-- open -->

| Measure | Event or record | Read where, by whom |
|---|---|---|
| **No attachments (OKR-3)** | The count the hiring manager enters when a role is Filled or Closed (E02-REQ-41) | The role page, by the hiring manager at each hire's close |
| This epic's bar: every document lives in the profile | Documents per application, shown on the role's candidate list | The role page, by the hiring manager |
| Every access recorded (INV-9) | Audit events from the data access layer, such as `role.created`, `application.viewed`, `document.downloaded`, `note.updated`, `application.stage_changed` | The access log, by the admin |

## Seams
<!-- open -->

| Other side | What this epic needs or offers | Owner | When unavailable |
|---|---|---|---|
| E01 data access layer and permission table | Needs the permission check and audit; adds rows for roles, candidates, documents, notes, ratings, import and search | E01 (story 1.2, being built) | This epic cannot start building before story 1.2 merges |
| E03 committee review | Offers the profile, documents, notes, rating and stages for the writeup and share link | E03 | — |
| E04 application and steps | Offers the role, its setup versions and the "Applied" path; E04 adds candidate steps and form questions to the setup version | E04 | — |
| E05 candidate messages | Offers applicants with email addresses; applicants without one get no messages | E05 | — |
| E06 records and safeguards | Offers every record here, including document text kept for search, for retention, purge and export | E06 | — |
| Private file storage | Stores documents (AD-6) | Platform adapter (AD-11) | Upload refused with an error |
| OCR service | Reads text from scanned PDF pages | Chosen by Winston (E02-OQ-6) | Document saved, marked "not searchable" (E02-REQ-45) |

## Product specifics
<!-- settled out: no model, consumer brand, developer audience or hardware is involved. -->

## Changes to the parent
<!-- open -->

Applied to the parent PRD on 2026-12-14 with the hiring manager's confirmation. Sofia syncs the initiative ticket when she refines this epic.

- **Scope and non-goals, Never:** replace "Numeric interview scoring. The church does not score candidates." with "Scoring candidates against criteria or interview scorecards. A general rating that records the team's judgment is allowed."
- **Shared nouns, Role:** states become Draft, Open, On Hold, Filled, Closed.
- **Capabilities Matrix, CAP-2:** "Profile, documents, notes, rating, stages, decline with reason, history, import of past hires, search".
- **Scope and non-goals, Later:** add "Per-role access: choosing which interviewers see which role."
- **Architecture:** no AD changes yet. Document text kept for search is applicant data under AD-4, AD-6 and AD-8. OCR adds an outside service; Winston decides it (E02-OQ-6) and may add an adapter under AD-11.

## Chunky story slice map
<!-- open -->

| Story | Outcome | Journeys |
|---|---|---|
| **S1 — Open a role and add candidates** | The hiring manager creates a role with flags and its own stages, opens it, and adds candidates by hand into one profile | E02-UJ-1, E02-UJ-2 |
| **S2 — Every document in the profile** | Documents upload one or many at a time, preview in the app, and download by short-lived link | E02-UJ-3 |
| **S3 — Notes, ratings, stages and history** | The hiring manager and Chad keep shared notes, rate candidates, move and decline with reasons, and read the full history | E02-UJ-4, E02-UJ-5 |
| **S4 — Import past hires** | A spreadsheet of past candidates becomes profiles in a role after a preview | E02-UJ-6 |
| **S5 — Find a candidate** | Search across roles by name, notes and document text, including scanned PDFs read by OCR | E02-UJ-7 |

Build order: S1, then S2 and S3 (either order), then S4 and S5. S5 needs S2's documents and S3's notes.

**100% REQ coverage matrix**

| Item | Story | Item | Story | Item | Story |
|---|---|---|---|---|---|
| E02-REQ-01 | S1 | E02-REQ-16 | S2 | E02-REQ-31 | S3 |
| E02-REQ-02 | S1 | E02-REQ-17 | S2 | E02-REQ-32 | S3 |
| E02-REQ-03 | S1 | E02-REQ-18 | S2 | E02-REQ-33 | S4 |
| E02-REQ-04 | S1 | E02-REQ-19 | S2 | E02-REQ-34 | S4 |
| E02-REQ-05 | S1 | E02-REQ-20 | S2 | E02-REQ-35 | S4 |
| E02-REQ-06 | S1 | E02-REQ-21 | S3 | E02-REQ-36 | S4 |
| E02-REQ-07 | S1 | E02-REQ-22 | S3 | E02-REQ-37 | S5 |
| E02-REQ-08 | S1 | E02-REQ-23 | S3 | E02-REQ-38 | S5 |
| E02-REQ-09 | S1 | E02-REQ-24 | S3 | E02-REQ-39 | S5 |
| E02-REQ-10 | S1 | E02-REQ-25 | S3 | E02-REQ-40 | S1 |
| E02-REQ-11 | S1 | E02-REQ-26 | S3 | E02-REQ-41 (OKR-3) | S1 |
| E02-REQ-12 | S1 | E02-REQ-27 | S3 | E02-REQ-42 | S1–S5 |
| E02-REQ-13 | S1 | E02-REQ-28 | S3 | E02-REQ-43 | S1, S3 |
| E02-REQ-14 | S1 | E02-REQ-29 | S3 | INV-1, INV-9 | S1–S5 (through E02-REQ-42) |
| E02-REQ-15 | S1 | E02-REQ-30 | S3 | INV-6, INV-10 | S2 (documents stored privately); retention itself is E06 |
| E02-REQ-44 | S5 | E02-REQ-45 | S5 | | |

Uncovered items: none.

## Open questions
<!-- open -->

| ID | Question | Owner | Needed by | Blocks |
|---|---|---|---|---|
| **E02-OQ-3 — Import source** | Past hires live in the hiring manager's Assist AI database, not a spreadsheet. What does its export hold (fields, documents), and is the import a CSV or a direct read? | Hiring manager | Before S4 | E02-REQ-33 to E02-REQ-36 |
| **E02-OQ-4 — Old records and retention** | Do imported past hires count toward Kept one year (INV-6) from their original decision date? | Hiring manager with E06 | Before S4 | E02-REQ-36 |
| **E02-OQ-6 — OCR service** | Which OCR service runs on the current hosting (AD-9, AD-11), at what cost, and does the service keep applicant data? | Winston (architect) | Before S5 | E02-REQ-44 |
| **E03 — Rating on the share link** | Should the committee see the rating on shared candidates? | Hiring manager | Before E03 | — |
| **E05 — Candidates without email** | How does the closed-loop target (OKR-2) count candidates with no email address? | Hiring manager | Before E05 | — |
| **Later — Per-role access** | Choosing which interviewers see which role | Hiring manager | When a second interviewer joins | — |
