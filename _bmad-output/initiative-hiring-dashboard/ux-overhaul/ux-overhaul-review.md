---
title: "Hiring dashboard: UX review and overhaul proposal"
author: Sally (UX)
status: approved (D0–D7 decided by the hiring manager, 2026-12-15)
created: "2026-12-15"
updated: "2026-12-15 (addendum §11: Epic 6 retro items and story 6.11)"
inputs:
  - ../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../docs/brand/DESIGN.md
  - screenshots/ (54 captures, laptop 1440×900 and iPhone 13 profile, made-up seed data)
  - wireframes.html (before/after for five key screens; PNG renders in wireframes/)
---

# Hiring dashboard: UX review and overhaul proposal

## What I did

- Ran the app locally on the e2e Postgres. I seeded made-up data:
  - 4 roles: Youth Pastor (Open, 12 candidates at every stage), Worship Director (Open, 5), Office Administrator (Filled, 4, one hired) and Children's Ministry Coordinator (Draft).
  - Notes, ratings, writeups, committee feedback, votes, messages, logged contacts, steps, a background check and two share links.
- Walked every staff screen as the hiring manager, the admin and an interviewer. Walked the committee share link as a link holder. Applied as an applicant on a phone and opened the applicant page.
- All captures are in [`screenshots/`](screenshots/). Names are `<who>-<nn>-<screen>-<laptop|phone>.jpg`.
- **Caveat about the seed.** Messages sent by the seed script show "Sending… Not confirmed" because the script ran outside the server. That state is not a finding.

## The short version

The app does everything the PRD asks. It has become hard to use for three reasons:

- **It is organised by epic.** Each epic added a card or a page.
- **It shows everything all the time.** The page looks the same for an applicant who arrived an hour ago and for a finalist.
- **It never says what to do next.**

A candidate profile has **12 cards and 32 buttons**. It is **3,900 px tall on a laptop**, which is 4.3 screens. On an iPhone it is **5,700 px**, about 6.7 screens. The note box, the one thing Chad uses, is the second card from the bottom. Nothing on the home page or the role page answers the hiring manager's real question: *who needs me today?*

The fix is not new features:

- **One "Needs you" view.**
- **A profile with three sections and one timeline.**
- **Stage-aware disclosure.** Committee and vote tools appear when the candidate reaches that stage.
- **One Settings area.**
- **Phone-first lists.**

Every proposed slice is front-end or copy only. **None needs a migration**, and none touches the access log, append-only votes or legal holds.

---

## 1. Inventory

### 1.1 Pages

| # | Page | Path | Who sees it | Screenshot |
|---|---|---|---|---|
| 1 | Roles home | `/` | all staff | `hm-01-home-*` |
| 2 | Role: Candidates tab | `/roles/:id` | all staff | `hm-02-role-candidates-*`, `interviewer-02-role-*` |
| 3 | Role: Setup tab | `/roles/:id/setup` | HM, admin (interviewer read-only) | `hm-03-role-setup-*` |
| 4 | Candidate profile | `/roles/:id/applications/:id` | all staff | `hm-04…07-*`, `interviewer-03-profile-*` |
| 5 | Send decision messages | `/roles/:id/decisions` | HM, admin | `hm-09-decisions-*` |
| 6 | Import candidates (4-step wizard) | `/roles/:id/import` | HM, admin | `hm-10-import-*` |
| 7 | Search results | `/search?q=` | all staff | `hm-11-search-*` |
| 8 | Templates | `/templates` | HM, admin | `hm-12-templates-*` |
| 9 | Records | `/records` | HM, admin | `hm-13-records-*` |
| 10 | Users, user detail | `/users`, `/users/:id` | admin | `admin-01-users-*` |
| 11 | Access log | `/access-log` | admin | `admin-02-access-log-*` |
| 12 | Sign-in | `/sign-in` | everyone | — |
| 13 | Share link: name gate, list, candidate | `/r#…`, `/review/:link`, `/review/:link/:app` | committee, consistory | `review-01…03-*` |
| 14 | Jobs list, job + apply form, confirmation | `/jobs`, `/jobs/:id` | public | `applicant-01…03-*` |
| 15 | Applicant page (steps), expired link | `/my`, `/my/expired` | applicant | `applicant-04…05-*` |

### 1.2 Global chrome (every staff page)

- **Test-data banner.** It stays until the launch check.
- **Header:**
  - the wordmark "Hiring dashboard"
  - nav: Roles · Templates · Records · Users · Access log, filtered by permission
  - the search box
  - name and role
  - Sign out
- **On a phone the header uses 4 rows (about 210 px)** before any content.
- **Page eyebrows differ on every page:** "Staff home", "Hiring manager" on Records, "Messages" on Templates, "Search", and breadcrumbs elsewhere.

### 1.3 Role page: Candidates tab

- **Header:** title, status badge, flag badges (Ministerial, Works with minors), Role status ▾ menu, and two tabs (Candidates, Setup).
- **Ended roles only:**
  - a close-out line ("Filled Dec 15 by … · Emailed attachments during this hire: 1 · 3 open applications declined: …")
  - a decision readout ("Decision messages: 0 of 4 told · 0 within 5 business days") with **Send decision messages**
- **Filter chips:** Active · one chip per stage (6) · Ended · All, plus **Archived** when the role has archived candidates (story 6.11). That is **9–10 chips**, 4 rows on a phone.
- **Actions:** + Add candidate · Import CSV.
- **Table, 9 sortable columns:** Name (⚠ when there is no email) · Stage · Rating · Docs · Steps ("0 of 3 steps") · Last contact ("⚠ No contact 25 days") · Votes · Source (shows the *origin* badge "Added"/"Applied", not the source) · Added.
- **Share links card, under the table:**
  - "Share candidates"
  - a stats line ("Opened through a link: 1 · Emailed attachments: entered when the role is Filled or Closed")
  - per link: label, Active, count, Edit candidates, Revoke, and a viewer log with one row per open, so the same name repeats.

### 1.4 Role page: Setup tab

The tab is 2,650 px on a laptop (3,900 px on a phone), with 50 buttons and 36 inputs. It holds 5 cards:

- **Role details:** title, two flags, Save details, and a status line ("leaving Draft saved setup version 1").
- **Online applications:** a toggle and the public description.
- **Records:** Place legal hold… · All records.
- **Stages:** a "Setup version 1 · current" badge, a drag handle, ↑ ↓ ✕ on each stage, and + Add stage.
- **Candidate steps:** a "Setup version 1" badge.
  - Each step has a title, instructions, an "Open right after applying" box, ↑ ↓ ✕, and for questionnaires, questions with help text, Required and Long answer.
  - + Questionnaire / + Intro video / + Assessments.
  - The card also holds a separate sub-section, "Questions on the application form", with + Add form question.

### 1.5 Candidate profile

- **Banners:** a duplicate notice, and a no-email warning.
- **Header card:**
  - name
  - Stage (or outcome badge, "at stage · date by")
  - origin badge
  - "Setup version 1 · added Dec 15"
  - Last contact / ⚠ No contact N days
  - outcome reason
  - Move ▾ (or Reopen…), then Archive… (HM, admin) and Delete permanently… (admin) since story 6.11 (§11)
  - "On share links" chips
  - the rating segmented control (Top candidate · Strong · Maybe · Not a fit · Clear)
- **Move ▾ menu:**
  - "Move to stage": 6 stages, with the current one greyed
  - "End application": Decline… · Withdrew… · Record hire…
  - Each item opens a dialog that needs a reason.
- **Left column:**
  1. **Works-with-minors checklist:** Not complete badge, a background-check select.
  2. **Details:** email, phone, source, Edit.
  3. **Documents · N:** Upload, per file Download and Remove, drop zone.
  4. **Other applications:** shown only when there are some.
  5. **Records:** purge date or "no decision yet", Place legal hold…, Download record (ZIP), All records.
- **Right column:**
  6. **Writeup:** four parts, Edit or Write, Draft with AI.
  7. **Committee:** Votes (Committee vote, Consistory vote, Record…/Correct…), Committee feedback (Add feedback, Edit).
  8. **Steps:** per step, a status badge, Send / Send again, and the questionnaire answers.
  9. **Assessments:** Record result. This is a *second* "Assessments" heading next to the Assessments *step*.
  10. **Messages:** Log contact · Send message. It lists step emails, sent messages and logged contacts, each with Show message.
  11. **Notes on this application:** a composer and the notes.
  12. **History:** every event, newest first. A finalist has 20+ rows.
- **On a phone** the cards stack in this order: Writeup, Committee, Steps, Assessments, Messages, Notes, Documents, Details, Records, History.

### 1.6 Counts and badges

Six different count or flag vocabularies say the same things in different words:

| Signal | Wordings in the app |
|---|---|
| Waiting too long | "3 waiting 14+ days" (home), "⚠ No contact 25 days" (role list), "No contact for 25 days" (profile) |
| Where they came from | "Added", "Applied" (origin badge, in a column headed **Source**), "Source: Church website" (Details card) |
| Step progress | "0 of 3 steps" (list, counts *completed* only, so a sent step still shows 0), "To do", "Not sent", "Sent", "Waiting for the church" (applicant) |
| Version | "Setup version 1", "Setup version 1 · current", "leaving Draft saved setup version 1", "name vN" |
| Share link reach | "On share links: Personnel committee, Consistory" (profile), "Opened through a link: 1" (role), the viewer log (role) |
| Attachments metric (OKR-3) | "Emailed attachments: entered when the role is Filled or Closed", "Emailed attachments during this hire: 1" |

### 1.7 Settings and admin surfaces (scattered)

| Setting | Where it lives now |
|---|---|
| Message templates | top nav → Templates |
| Retention, purge, holds, export | top nav → Records; *and* a Records card on every profile; *and* a Records card on every role's Setup tab |
| Users and app roles | top nav → Users (admin) |
| Access log | top nav → Access log (admin); links from a user's page |
| Role stages, steps, form questions, public listing | the role's Setup tab |
| Decision messages | a separate page reached only from an ended role's readout line |
| Import | a button beside Add candidate on every role, including Filled ones |

---

## 2. Screen-by-screen review

### 2.1 Roles home

- **Came to do:** see which hire needs attention and jump in.
- **Competes for attention:** nothing. The page is calm but empty of guidance. It is a table of roles with flags.
- **Duplicates:** the role-level "waiting 14+ days" count repeats the per-candidate flag in different words.
- **Hidden essentials:** what is actually waiting on the hiring manager. Examples: 3 applicants not contacted, a questionnaire returned, 2 committee votes not yet acted on, 3 declined candidates not told, and a Filled role with "0 of 4 told". None of these are on the home page.
- **Phone:** fine.

### 2.2 Role page, Candidates tab

- **Came to do:** triage the people in this hire.
- **Competes for attention:**
  - 9 filter chips
  - 9 columns
  - the Share links card with its viewer log under the table
  - Import CSV given the same weight as Add candidate
- **Duplicates and overlaps:**
  - The Votes column repeats what the stage already says ("Committee vote" stage + "Committee: Recommended").
  - Docs count and Source add little to triage.
- **Dead ends:**
  - **A Filled or Closed role opens on "Active 0" and says "No candidates match this filter."** The hired person and everyone else are one click away under "All", but the page looks empty. (`hm-08-role-filled-laptop`)
  - Import CSV and Share links still show on a Filled role.
- **Jargon:**
  - "Emailed attachments: entered when the role is Filled or Closed"
  - "Opened through a link: 1"
  - "Source" heading over an origin badge
  - an unexplained ⚠ after a name (it means no email)
- **Phone:** the table scrolls sideways. On a 390 px screen only Name, Stage, Rating and part of Docs fit. **The no-contact flags, the most urgent signal, are off-screen.** (`hm-02-role-candidates-phone`)

### 2.3 Role page, Setup tab

- **Came to do:** set up a hire once, then rarely return.
- **Competes for attention:** one long form with 5 separately saved cards. It has two "Save" buttons, a stage editor that saves on change, and version badges on two cards.
- **Duplicates:** the Records card (legal hold) repeats the Records page. Form questions sit inside the Candidate steps card although they belong to the application form.
- **Jargon:** "setup version", "Open right after applying", "Hired, Declined and Withdrew are outcomes, not stages".
- **Hidden essentials:**
  - The public jobs-page preview. There is a link, but you cannot see what an applicant sees.
  - Whether the role is actually listed. The toggle is mid-page.
- **Phone:** usable but very long. Setup is a laptop task, so I accept that.

### 2.4 Candidate profile (the main problem)

- **Came to do:** read about the person, then do one of these:
  - write a note (Chad)
  - move or decline them
  - message them
  - prepare them for the committee
- **Competes for attention:**
  - 12 cards and 32 buttons, all at equal weight
  - "Records", "Place legal hold…" and "Download record (ZIP)" sit beside Documents on every candidate
  - "Setup version 1" sits in the header
- **Duplicate or overlapping features:**
  1. **Three histories.**
     - Messages is a log of emails and logged contacts.
     - Notes is a log of comments.
     - History logs both again, plus everything else.
     - A sent message appears in Messages *and* History, and a note in Notes *and* History.
  2. **Two "Assessments".**
     - The *Assessments step* (send it, see that it is done) is in Steps.
     - The *Assessments results* card (record a result) is separate, directly below.
  3. **Votes vs stages.**
     - "Committee vote" and "Consistory vote" are stages, and votes are also recorded in the Committee card.
     - Recording a vote "doesn't move the candidate". The UI then offers the move as a second action.
     - The role list repeats both.
  4. **Committee feedback vs notes.** Both are text about the candidate from people. Feedback is typed in by staff on the committee's behalf.
  5. **Records card vs Records page vs Setup Records card.** These are three entry points to legal holds.
  6. **"On share links" chips on the profile vs the Share links card on the role.**
- **Dead ends:**
  - The Move dialog needs a typed reason even for routine forward moves ("Moving forward after review." ×4 in the seed history).
  - A Declined candidate's profile has no "Send decision message" next to the outcome. You scroll to Messages, or wait for the role-level batch.
- **Hidden essentials:**
  - **Notes are card 11 of 12.**
  - Questionnaire answers are inside Steps, mid-page.
  - The resume, usually the first thing anyone opens, is in the left column, under the background-check card on works-with-minors roles.
- **Stage blindness.** An *Applied* candidate an hour old shows:
  - an empty Writeup with "Draft with AI"
  - an empty Committee card with "Record…" vote buttons and "Add feedback"
  - Assessments "Record result"
  - Records
  - a background-check select

  That is 25 buttons for someone nobody has read yet. (`hm-05-profile-applied-laptop`)
- **Interviewer view:** Chad sees the same 11 cards read-only, including Records and the checklist. His note box is at card 10.
- **Phone:** 6.7 screens. The rating control and Move are fine. Note, message and the resume are deep in the page.

### 2.5 Send decision messages

- **Came to do:** tell everyone the outcome.
- This page is good: it batches by outcome, previews per person and has one Send.
- **Problem:** it is reachable only from an ended role's readout line. A hiring manager declining people *during* a hire has no route to it. Decline and "tell them" are separate trips.

### 2.6 Templates, Records, Users, Access log

- These are four top-level nav items for things a hiring manager touches a few times a year.
- Records' explanatory copy is long ("The clock starts when a role is marked Filled or Closed (imported applications: their decision date)…").
- The access log is 20,700 px tall: 200 events, no paging, no grouping.
- **Suggested home:** a single **Settings** area.

### 2.7 Search

- **Came to do:** find a person.
- It works for names and text. The empty state explains it well. Searching a role word ("youth") finds nothing because roles are not searched. That is fine but worth a hint.
- On a phone the search box takes a full header row on every page.

### 2.8 Import

- It is a 4-step wizard, used once at launch to bring in hires already under way.
- It does not need a permanent button on every role. Move it to the role's ⋯ menu.

### 2.9 Committee share link (link holder)

- **Clean and phone-friendly:** a name gate, then a list, then the candidate (writeup + documents). (`review-01…03-phone`)
- **Problems on the staff side:**
  - **Creating the link:** scroll past the table, Share candidates, tick candidates, label, create, copy. You cannot start from a selection in the list.
  - **The viewer log repeats a name per open** ("Tom (committee)" ×4).
  - **Wording:** the link label and "Edit candidates" are fine, but "Share links" and "On share links" are system words. The hiring manager says "the committee link".

### 2.10 Applicant pages (phone)

- **Jobs list:** clear, warm copy, good buttons.
- **Job page:**
  - **The form starts about 1,150 px down**, after the description, "What happens next" (5 items) and "Steps for this role" (3 items). There is no Apply button near the top.
  - Step names repeat their kind: "Ministry questionnaire (Questionnaire)", "Assessments (Assessments)".
  - The assessments block opens five collapsed rows, which is good.
  - The privacy note is clear.
- **Confirmation:** "Thanks — check your email." Good.
- **Applicant page `/my`:** good. The questionnaire is inline, it saves on the device, and it says "Waiting for the church".
  - "Sent Dec 15" under the role title is ambiguous: sent what?
  - "The hiring process" repeats the same 5 items a third time (job page, email, `/my`).
- **Taps** are listed in §3.

---

## 3. Taps and clicks for the top tasks (today)

Counted on the seeded data. "Scroll" means more than one screen of scrolling to reach the control.

| Task | Laptop today | iPhone today | Notes |
|---|---|---|---|
| Open a role and see who needs attention | 1 click + read 9 columns | 1 tap + **sideways scroll** to see "No contact" | No home view of what needs you across roles. |
| Review a candidate (resume, answers, notes) | 1 + Download + **3 scrolls** | 1 + **5 scrolls** | Answers sit in Steps, notes at card 11. |
| Write a note (Chad) | 1 + **3 scrolls** + type + Save | 1 + **5 scrolls** + type + Save | |
| Move forward one stage | Move ▾ → stage → **type reason** → Save = 3 clicks + typing | same | A reason is required for every forward move. |
| Decline and tell them | Move ▾ → Decline… → reason → Save, then scroll to Messages → Send message → template → edit → Send = **7 clicks + 2 texts** | same + scrolls | Or wait for the role-level batch, reachable only after close. |
| Send a message | **2 scrolls** + Send message → template → Send = 3 + scrolls | 4 scrolls + 3 | |
| Share with the committee | scroll to card → Share candidates → tick N → label → Create → Copy = **5 + N** | same, long page | Then paste into an email outside the app. |
| Record committee vote, consistory vote and the hire | Committee card → Record… → 3 fields → Save → offered Move → reason → Save → Record… → 3 fields → Save → offered Record hire → reason → Save = **~16 clicks + 2 reasons** | same + scrolls | Votes and stages are two models of one thing. |
| Applicant applies (phone) | — | View and apply → **scroll ~1,150 px** → 4–6 fields + resume → Submit = 2 taps + fields | Fine once found. |
| Applicant finishes a step | — | Email → link → answer → Send answers = 3 taps | Good. |

---

## 4. Top findings, ranked by harm to the main tasks

1. **No "what needs me now" anywhere.** The signals exist but are scattered across roles, columns and cards:
   - no contact for 14+ days
   - steps returned
   - votes recorded but not acted on
   - declined but not told

   The hiring manager has to open every role and every profile to find the work. *(home, role page)*
2. **The profile is a 12-card wall, 4–7 screens long.** Notes, the resume and questionnaire answers, the three things people open a profile for, are buried. Records, legal hold and Setup version get equal weight. *(profile)*
3. **Three overlapping timelines.** Messages, Notes and History log the same events, so nobody knows which one to read. *(profile)*
4. **The profile ignores the stage.** An hour-old applicant shows empty Writeup, Committee votes, Assessments result and Records tools: 25 buttons before anyone has read them. *(profile)*
5. **On the iPhone the role list hides the urgent signal.** The table scrolls sideways and "No contact N days" is off-screen. The header eats about 210 px on every page. *(role page, all staff pages)*
5a. **Archive… and Delete permanently… sit beside Move ▾ on every profile** *(added after story 6.11 landed; see §11)*.
    - Both are rare, destructive actions, shown at the same weight as the action used every day.
    - On an iPhone, "Delete permanently…" is the second button under Move.
    - The confirmations are strong (typing the name), so harm is unlikely. But they add noise on every candidate, including finalists.
    *(profile)*
6. **Votes and stages are two models of one decision.** You record a vote, then move the stage, then record the hire, which takes about 16 clicks and 2 reasons. The role list shows both. *(profile, role list)*
7. **Decline and "tell them" are separate trips.** The good batch screen is reachable only after the role is closed. OKR-2 (closed loop) depends on the hiring manager remembering. *(profile, decisions)*
8. **An ended role opens empty.** A Filled or Closed role defaults to "Active 0" and says "No candidates match this filter." Import and Share links still show there. *(role page)*
9. **A typed reason is required for every forward stage move.** The history fills with "Moving forward after review." Reasons matter for declines, withdrawals, hires and backward moves, not for routine steps. *(move dialog)*
10. **Settings are scattered and wording is inconsistent.**
    - Templates, Records, Users and Access log are four nav items. Legal holds live in three places.
    - Six vocabularies cover the same signals (§1.6): a "Source" column shows the origin, "0 of 3 steps" counts only completed steps, and system words ("setup version", "share links", "origin") appear in the UI.

Lower-harm findings, folded into the slices:

- The applicant form starts about 1,150 px down the phone page.
- Applicant step names repeat their kind.
- The hiring-process list appears three times.
- The share-link viewer log repeats names.
- Import has a permanent button.
- The access log has no paging.
- Page eyebrows are inconsistent.
- The five UI items the Epic 6 retrospective left to this review are covered in §11.

---

## 5. Proposed structure

### 5.1 Navigation

```
Header (laptop):  [Hiring]  Needs you · Roles · Settings          [⌕ Search]   Hannah ▾
Header (phone):   [Hiring]                                [⌕] [☰]
                  ☰ → Needs you · Roles · Settings · Sign out
```

- **Needs you** (new, the default landing page for anyone with `candidate.manage`). Interviewers land on **Roles**. Their own "Needs you" is "candidates you haven't written a note on yet in the current stage". That needs no data change: it compares note authors with the stage history.
- **Roles:** unchanged list. The Filled and Closed group stays collapsed.
- **Settings** (one item, with tabs filtered by permission): **Message templates · Records and holds · Users · Access log**.
  - **Decided by the hiring manager (2026-12-15):** Access log, Users and Records leave the top nav and live under Settings, because they are settings and admin work. Message templates go there too, for the same reason.
  - The top nav is then only the daily work: **Needs you · Roles**.
- **Search** is an icon on phones and opens a full-width field. On laptops it stays a box.
- **Name ▾** holds the app role and Sign out.
- The test-data banner stays until the launch check, with shorter copy on phones: "Test data only".

### 5.2 "Needs you" home

One list, grouped by role, each row a person and a reason, newest first. Every reason comes from data the app already has:

| Reason (chip) | Rule (existing data) | One-tap action |
|---|---|---|
| **New** | Applied, no rating and no note yet | Open profile |
| **No reply 14+ days** | INV-5 no-contact flag | Send message |
| **Step returned** | a candidate step became Completed since the last staff action | Open answers |
| **Vote recorded, next step waiting** | current vote is Recommended or Approved and the stage or outcome has not followed | Move to Consistory vote / Record hire |
| **Not told** | an outcome exists and no decision message has been sent or logged | Send decision message |
| **Background check pending** | works-with-minors role at Committee vote or later and the check is not Cleared | Open checklist |

- A role card at the top of each group gives the role, its status and "9 active · 3 need you".
- An empty state says "Nothing needs you right now." with links to each open role.

### 5.3 Role page

- **Header:** title, status, flags, and a **⋯ menu**:
  - Change status…
  - Setup
  - Import candidates
  - Share with committee
  - Send decision messages
  - View public page
- **Tabs:** **Candidates · Committee link · Setup**.
  - The **Committee link** tab holds the share links and a viewer log de-duplicated per name, with the last open and an open count.
- **Candidate list:**
  - **Filters:** one dropdown, "Showing: Active ▾", with Active, each stage, Ended and All, plus a "Needs you (3)" chip.
  - **Ended roles** default to **All**, grouped Hired · Declined · Withdrew.
  - **Laptop columns:** Name · Stage · Rating · Needs you (chip) · Last contact · Added.
  - **Hidden by default** behind "Columns ▾": Docs, Steps, Source and Votes.
  - **Phone:** each row is a two-line card: **Name · rating** on line 1, **Stage · needs-you chip or last contact** on line 2. There is no sideways scroll.
  - **Select rows** (checkboxes on laptop, long-press then tick on phone), then **Share with committee** or **Move to…** for the selection.
  - **+ Add candidate** stays the one primary button. Import moves to ⋯.

### 5.4 Candidate profile: three sections and one timeline

```
┌ Header (sticky on phone) ────────────────────────────────────────────┐
│ MAYA THOMPSON          Committee vote · Top candidate ▾               │
│ [Move ▾]  [Message]  [Note]                          ⋯ More           │
│ ⚑ Needs you: Committee recommended Dec 14 → Move to Consistory vote  │
└──────────────────────────────────────────────────────────────────────┘
 Overview | Application | Activity
```

- **Header:**
  - name
  - stage (or outcome with reason)
  - rating as a compact dropdown
  - **one "Needs you" line** using the same rules as §5.2, with its action
  - **Move ▾ · Message · Note** as the three actions everyone uses
- **⋯ More** holds:
  - Edit details
  - Records and legal hold
  - Download record (ZIP)
  - Setup version
  - Share links this candidate is on
  - Other applications
  - a separated danger group: Archive… and Delete permanently… (admin only)
- **Overview** (default). It changes with the stage:
  - *Applied / Interview:* resume preview (first document) · application answers · **latest 3 notes plus "Add note"**.
  - *From Interview onward:* the **Writeup** appears, with Draft with AI.
  - *From Committee review onward:* **Committee**: votes and feedback, with one "Record vote" that also offers the move or the hire in the same dialog (see slice 11).
  - *Works-with-minors roles from Committee vote onward:* the **Background check** line.
- **Application:**
  - Details (email, phone, source)
  - Documents (upload, download, remove)
  - **Steps and assessments in one card**: each step with its status and send action, the questionnaire answers inline, and for the assessments step the recorded results and "Record result"
  - form answers
- **Activity:** **one timeline**.
  - It holds notes, messages, logged contacts, committee feedback, votes, moves, documents and steps.
  - Filter chips: **All · Notes · Messages · Changes**. Messages expand in place, with "Log contact" at the top.
  - The History card, the Messages list and the Notes list stop being separate cards. The data does not change: the timeline reads the same tables and `application_history` as today.
- **Phone:** the header is sticky at about 120 px and the tabs scroll horizontally. The Overview of an Applied candidate is about 1.5 screens.
- **Interviewer view:** the same header without Move, Overview with notes first, Activity, and no ⋯ records items.

### 5.5 Settings, consolidated

**Decided** by the hiring manager on 2026-12-15 (see §9, D0).

| Tab | Contains | Who |
|---|---|---|
| Message templates | today's Templates page | HM, admin |
| Records and holds | retention, purge schedule, active holds (role and candidate), export explanation, last purge | HM, admin |
| Users | users and app roles | admin |
| Access log | filters, **paged 50 at a time**, grouped by day | admin |

- The profile's Records card and the Setup tab's Records card become ⋯ menu items that open the same hold dialog. The legal-hold rules and audit events stay unchanged.

### 5.6 Applicant pages

- **Job page on a phone:** a sticky "Apply" button that jumps to the form.
  - Order: description → **Apply form** → "What happens next" (collapsed, "See the 5 steps") → privacy.
  - INV-4 still holds: the process and the steps are shown on the page before Submit, and they are one tap away.
- Drop the "(Questionnaire)" and "(Intro video)" kind suffixes when the title already says it.
- On `/my`, replace "Sent Dec 15" with "You applied Dec 15", and collapse "The hiring process" by default.

---

## 6. Removals, merges and "More"

Nothing here deletes data or changes the access log, append-only votes or legal holds. Every item is presentation only.

| Item | Proposal | Why it is safe |
|---|---|---|
| History card | **Merge** into Activity | Same `application_history` rows, same order |
| Messages card list | **Merge** into Activity; "Message" goes in the header | Same `message` and `logged_contact` rows |
| Notes card | **Merge** into Activity (and the latest 3 on Overview); composer from the header | Notes are still never deleted, and only the author edits |
| Assessments results card | **Merge** into the Assessments step in Application | Same `assessment_result` rows |
| Records card (profile) | **Move** to ⋯ More | Holds use the same dialog and events |
| Records card (Setup tab) | **Move** to the role ⋯ menu | Same |
| "Setup version N" in the profile header | **Move** to ⋯ More | Still visible; still recorded |
| Votes column | **Hide** behind Columns ▾ | Votes are still on the profile and the export |
| Docs, Steps, Source columns | **Hide** behind Columns ▾ | — |
| Origin badge in the list | **Remove from the list**; keep "Applied online" on the profile | Origin is still stored and exported |
| Import CSV button | **Move** to the role ⋯ menu; hidden on Filled or Closed roles | The route is unchanged |
| Share links card under the table | **Move** to the Committee link tab | Same links, revoke and events |
| Share-link viewer rows | **Group** by name ("Tom · opened 4× · last Dec 15 10:19") | Audit rows are untouched |
| Top-nav Templates, Records, Users, Access log | **Merge** into Settings | Same pages, same permissions |
| "Emailed attachments" line on an open role | **Remove** while open; keep it in the close-out summary | The count is still asked at close |
| Writeup, Committee and Assessments when empty and the stage is early | **Hide until the stage** (§5.4) | A "Show all sections" toggle in ⋯ keeps power users covered |
| Hiring-process list on `/my` | **Collapse** | It is still shown |

---

## 7. Visuals

- **[`wireframes.html`](wireframes.html):** before (real screenshot) and after (wireframe) for five screens:
  1. Needs you home (laptop)
  2. Role page (laptop and iPhone)
  3. Candidate profile (laptop and iPhone)
  4. Record vote and hire (one dialog)
  5. Job page and apply (iPhone)
- **PNG renders** for reading on GitHub are in [`wireframes/`](wireframes/).

The wireframes use the staff-app type rules from DESIGN.md: sans only, sentence case, uppercase only for the h1, nothing under 12 px, and Terracotta for the one primary action.

---

## 8. Build slices

These are ordered so each one ships value alone. Each fits one PR.

**"No data change"** means no migration and no new table or column. Everything reads what the access layer already returns, sometimes with a new read-only query.

| # | Slice | Screens | Data | Depends on |
|---|---|---|---|---|
| 1 | **Wording pass:**<br>• one vocabulary for waiting ("No reply in N days")<br>• the "Source" column fixed<br>• "N of M steps done" shows sent and done<br>• consistent page eyebrows<br>• system words removed (setup version, origin, share links → committee link)<br>• the applicant step-kind suffix dropped | all | no data change | — |
| 2 | **Ended roles open on "All"**, grouped by outcome; Import and Share hidden on ended roles | role page | no data change | — |
| 3 | **Compact phone header** (search icon, ☰ menu), with a shorter test-data banner | all staff pages | no data change | — |
| 4 | **Phone candidate list as two-line cards**; laptop columns trimmed, with Columns ▾ | role page | no data change | 1 |
| 5 | **"Needs you" rules** as one read-only function in `src/access/`, plus a chip in the role list and a line on the profile header | role page, profile | no data change (read-only query over existing tables) | 1 |
| 6 | **Needs you home**, the default landing page for `candidate.manage`, grouped by role | new `/` (Roles moves to `/roles`) | no data change | 5 |
| 7 | **Role ⋯ menu and Committee link tab**: status, setup, import, share, decisions and public page in one menu; share links move to a tab; viewer log grouped by name | role page | no data change | 2 |
| 8 | **Profile header actions**: Move ▾ · Message · Note (the composer opens in a sheet); rating as a dropdown; ⋯ More with records, hold, export, setup version, other applications and edit details. ⋯ More ends with a separated **danger group**: Archive… and Delete permanently… (admin), moved out of the header. The destructive dialog's button is Clay, not Terracotta. An archived profile shows only the tools that still work. | profile | no data change | 5 |
| 9 | **Profile sections: Overview · Application · Activity**; Steps and Assessments results merged into one card | profile | no data change | 8 |
| 10 | **One Activity timeline** merging History, Messages, contacts and Notes, with All / Notes / Messages / Changes filters | profile | no data change | 9 |
| 11 | **Stage-aware Overview**: Writeup from Interview, Committee from Committee review, background check from Committee vote; "Show all sections" in ⋯ | profile | no data change | 9 |
| 12 | **Vote dialog that finishes the step**: recording Recommended offers "Also move to Consistory vote" (ticked by default); Approved offers "Also record the hire" (reason prefilled "Approved by the consistory on <date>"). These are still separate audited operations in sequence. | profile | no data change | 9 |
| 13 | **Decline and tell**: the Decline dialog adds "Send the decision message now" (template prefilled, editable) or "Add to the decision batch"; the batch page reachable from the role ⋯ menu at any time | profile, decisions | no data change | 7 |
| 14 | **Optional reason for forward moves** (`application_history.reason` is already nullable). Reasons stay required for declines, withdrawals, hires, reopenings and backward moves. | move dialog | no data change, but **needs the hiring manager's decision (D3)** | 8 |
| 15 | **Share from a selection**: tick candidates in the list → Share with committee → label → link copied | role page | no data change | 4, 7 |
| 16 | **Settings area**: one nav item with tabs Templates · Records and holds · Users · Access log; access log paged 50 at a time and grouped by day | settings | no data change | 3 |
| 17 | **Applicant job page on phones**: sticky Apply, form before the collapsed process, process still on the page (INV-4); "You applied Dec 15" and a collapsed process on `/my` | jobs, /my | no data change | 1 |
| 18 | **Interviewer view**: Roles landing, "Notes to write" list, profile without manager tools | home, profile | no data change | 6, 9 |
| 19 | **Epic 6 deferrals (§11):**<br>• purge dates shown as the Central-time day the purge actually runs<br>• each candidate hold on Records links to the profile<br>• the background-check badge updates at once, with Saving… and a roll-back on error<br>• the stuck personal-link message reworded, with a "Send a new step email" action<br>• the stage-removal refusal names archived candidates and links the Archived filter | records, profile, setup | no data change (the refusal text lives in `src/hiring/roles.ts`; a copy change only) | 10, 11, 16 for the parts in those screens; the rest stand alone |

**No slice needs a migration.** I checked one candidate:

- Slice 14 (optional forward reason): `application_history.reason` is nullable.

One later idea would need a migration, and I have **left it out**:

- A per-user "seen" marker, for a true "New since you looked". The "New" rule in §5.2 (Applied, no rating, no note) avoids it.

---

## 9. Decisions for the hiring manager

All decided on 2026-12-15. The hiring manager accepted D1–D7 as recommended and decided D0 and D8. They named their top four pains:
- the profile is too long
- there's no to-do list
- deciding takes too many clicks
- it's hard to use on an iPhone

Epic 7 orders the slices to hit those first.

These concern purpose, workflow or priority. Craft choices (layout, wording, components) are made above.

| # | Decision | Recommendation and outcome |
|---|---|---|
| D0 | **Should Access log, Users and Records move off the top nav into one Settings page?** | **Decided: yes** (hiring manager, 2026-12-15). Templates move there too. Slice 16 builds it. |
| D1 | **Should "Needs you" replace Roles as the home page?** | **Yes**, for hiring managers and admins. Roles stays one click away. Interviewers keep Roles as home. **Accepted** by the hiring manager, 2026-12-15. |
| D2 | **Are these the right "Needs you" reasons?** New · No reply 14+ days · Step returned · Vote recorded, next step waiting · Not told · Background check pending. | **Yes, these six.** Add or remove before slice 5. **Accepted** by the hiring manager, 2026-12-15. |
| D3 | **Should a forward stage move still require a typed reason?** | **No.** Make it optional for forward moves. Keep it required for decline, withdrew, hire, reopen and any backward move. History still records who moved whom and when. **Accepted** by the hiring manager, 2026-12-15. |
| D4 | **When you record a vote, should the app also move the stage or record the hire in the same step?** | **Yes, offered and ticked by default**, so one dialog finishes the step. You can untick it. Both actions stay separately recorded. **Accepted** by the hiring manager, 2026-12-15. |
| D5 | **When you decline someone mid-hire, should the dialog offer to send the decision message right away?** | **Yes, with "Send now" as the default.** "Add to the decision batch" is the alternative. This protects OKR-2. **Accepted** by the hiring manager, 2026-12-15. |
| D6 | **Which tasks must work well on the iPhone?** | **Needs you, the role list, the profile (read, note, move, decline, message) and the committee link.** Setup, import, templates and settings stay laptop-first. They work on a phone but are not optimised. **Accepted** by the hiring manager, 2026-12-15. |
| D7 | **Should early-stage profiles hide the Writeup, Committee and Assessments sections until the candidate reaches those stages?** | **Yes**, with "Show all sections" in ⋯ for the rare exception. **Accepted** by the hiring manager, 2026-12-15. |
| D8 | **Should role setup become steps, like BambooHR's Create job opening?** | **Decided: yes, after the rest of Epic 7** (hiring manager, 2026-12-15). Built as story 21 in lane D: Details, Application, Stages, Candidate steps, Review and open. No data change. |

---

## 10. What stays exactly as it is

- **Audit:**
  - Every access is recorded (INV-9).
  - The access log stays append-only.
  - Votes stay append-only, with corrections.
  - Notes are never deleted.
  - Legal holds and purge are unchanged.
- **Permissions:** the three app roles and their permissions.
- **Share links:** no time-based expiry, name gate, revoke.
- **"Never" list:** no scoring and no AI ranking. The rating stays a single team judgment and is not used to sort "Needs you". "Draft with AI" stays a writing aid for the writeup only.
- **Applicant pages:** INV-4 (the process is shown before submit) and INV-8 (the applicant sees only their own application).

---

## 11. Addendum: Epic 6 retrospective items and story 6.11

BMad HQ asked me to fold these in after the first version of this review was merged (#86).

- **Sources:**
  - [Epic 6 retrospective](../tickets/epic-records-and-safeguards/epic-records-and-safeguards-retrospective.md), F-R8 and Q5: the UI items "left to the UX review".
  - Story 6.11 (Archive and Delete permanently), now on main.
- **Screenshots:** `screenshots/e6-*`, taken on main after 6.11 with the same made-up data. Tyler Brooks was archived for the capture.

### 11.1 Story 6.11 as built

What I saw (`e6-01…07`):

- **Profile header:** for a hiring manager it now reads Move ▾ · **Archive…**. For an admin it reads Move ▾ · **Archive…** · **Delete permanently…** (`e6-02-profile-header-admin-*`). On an iPhone the three wrap into two rows right under the name.
- **Archive dialog:** clear copy ("For someone added by mistake… Nothing is deleted, and the purge date stays the same.").
- **Delete dialog:** strong. You type the name, and it says what is deleted and that the access log keeps one entry with counts. Its confirm button is the Terracotta *primary* style, the same as "Save" everywhere else (`e6-03-delete-dialog-laptop`).
- **Archived profile:** a banner with Unarchive. The tools that archiving pauses are hidden: Move, Message and Send step. But Upload, Write or Draft with AI, Record… vote and Add feedback still show, so the profile looks half-locked (`e6-05-archived-profile-laptop`).
- **Role page:** a 10th filter chip, "Archived 1" (`e6-06-role-with-archived-chip-*`).

**How the proposal absorbs it:**

| Item | Proposal | Slice |
|---|---|---|
| Archive… and Delete permanently… in the header | Move both to the end of ⋯ More, as a separated danger group. Delete permanently… stays admin only. The header keeps Move ▾ · Message · Note. | 8 |
| The destructive confirm button looks like Save | Use Clay (`--ccc-clay`) with white bold text for "Delete permanently" and keep the typed-name rule. Archive keeps the neutral primary, because nothing is lost. | 8 |
| Archived profile half-locked | Show it read-only apart from what still works, and say so in the banner: "Archived. Read-only until you unarchive." List any tools that still work under the banner rather than scattered through the cards. | 8 |
| Archived chip | It becomes an "Archived (1)" option in the "Showing: ▾" filter menu, at the bottom. | 4 |
| Needs you | Archived candidates never appear in Needs you or its counts. | 5 |

None of this changes what archive or delete do, who may do them, the typed-name check, the purge date, or the one access-log entry.

### 11.2 The five deferred items (retro F-R8)

| # | Deferred item | What the user sees today | Proposal | Slice |
|---|---|---|---|---|
| R1 | Purge dates shown as UTC days | The Records page and the profile's Records card show the purge day in UTC. For Central time that can read one day later than the hiring manager's calendar. | Show the **Central-time date on which the daily purge will actually run** for that record, labelled "Purge on Feb 1, 2027". The builder confirms the date against the cron's run time, because converting the day blindly could be a day off the other way. | 19 (with 16) |
| R2 | Candidate holds on /records not linked to the profile | The "Active legal holds" list names a candidate, but you can't click through to release or review. | Each candidate hold links to the candidate's profile (to the newest application), and each role hold links to the role. | 19 (with 16) |
| R3 | Safeguard "Complete" badge not optimistic | After you change the background check to Cleared, the "Not complete" badge waits for the save round-trip. | Update the badge at once, show "Saving…" beside the select, and roll back with the existing error box if the save fails. The hire gate stays server-side and unchanged. | 19 (with 11) |
| R4 | Redacted-message wording at 23 hours | "Not confirmed — it may not have been sent. This message held a personal link, so it can't be sent again." reads as an error with no way out (`hm-04-profile-committee-vote-laptop`). | In the Activity timeline: "We couldn't confirm this email arrived. It held Maya's personal link, so we don't resend it." Add a button, **Send a new step email**, which runs the existing Send again step action and issues a fresh link. | 19 (with 10) |
| R5 | 6.11's stage-removal refusal counts archived candidates | Removing a stage says `Can't remove "Applied": 2 candidates in it. Move them first.` One of the two is archived, and the list never shows archived people, so the hiring manager can't find them. | Name the split and the way out: `Can't remove "Applied": 2 candidates are in it, 1 of them archived. Move them, or unarchive and move the archived one, first.` Link "archived" to the role's Archived filter. The rule is unchanged: archived candidates still block removal. | 19 |

**Open question for the hiring manager on R5** (only if they want a different rule): should archived candidates still block a stage's removal? I recommend **yes, keep blocking**, because they can be unarchived into that stage. So this is not listed as a decision in §9.

## 12. Ideas from BambooHR and Greenhouse (2026-12-15)

On 2026-12-15 the hiring manager shared nine screenshots: BambooHR's candidate page, offer tab, candidate list, people profile, job-opening wizard, pipeline editor, job boards and apply form, and Greenhouse's candidate page. Below is what I took and what I left out, and where each idea goes. All of it is **no data change**.

### 12.1 Taken into Epic 7 (stories not yet started)

| Idea | Seen in | Where it goes | Why it helps our top pains |
| --- | --- | --- | --- |
| **Previous / Next through the list** ("7 of 30", "2 of 99") | Greenhouse, BambooHR | New **story 20**, lane A, after 8 and 15 (E07-REQ-116–118) | Too many clicks to decide. Reviewing a stage becomes Next, Next, Next instead of a round trip to the list each time. It follows the user's own sort and filter, never the rating. |
| **Resume first, details in a side panel** | BambooHR candidate page | **Story 9**, Overview tab (E07-REQ-113–114) | Profile too long. On a laptop the PDF shows inline on the left, with contact, applied date ("13 days ago"), source and steps done on the right. The file route already serves PDFs inline. |
| **Where the candidate is, at a glance** (stage row, offer progress steps) | Greenhouse, BambooHR offer tab | **Story 11**, header (E07-REQ-115) | The stage strip is read-only; Move stays the only way to change stage. On iPhone it becomes one line: "Stage 3 of 6 · Committee review". |

### 12.2 Already in the plan, confirmed by these screens

- **Two or three primary buttons plus ⋯ More** (Greenhouse: Move Stage, Reject; BambooHR: Request a change, ⋯). This is story 8, now in PR #96.
- **A tabbed profile** (BambooHR: Candidate info · Notes · Emails). This is story 9's Overview, Application and Activity.
- **The action changes with the stage** (Greenhouse: "Mark candidate as hired" only at the offer stage). This is story 11, plus the Needs-you line.
- **Last contact on the list** (BambooHR's "Last email" column). We already show it, and story 4 keeps it on iPhone.

### 12.3 Left out, and why

- **Star ratings as a list column, sort or filter.** This conflicts with the "Never" list: the rating never orders or filters work. Our rating stays a label on the profile.
- **A long filter sidebar** (job statuses, locations, hiring leads, star rating). A church with three or four open roles does not need eight filters, and the role page's Showing menu covers it.
- **Fifteen numbered blank stage slots** in the pipeline editor. Our setup adds stages one at a time, and blank selects are noise.
- **Big coloured header bands.** On an iPhone they push the candidate below the fold, and story 3 has just made our header compact.
- **App promotion cards and social share counts** on the apply page. These are not relevant for us.

### 12.4 Worth considering later (not ticketed)

- **Role setup as steps** (BambooHR's Create job opening: Job information → Application details → Pipeline → Emails → Job boards, with "Save & finish later"). Our Setup tab is one long page with five separately saved cards (§2.3). It is a rare, laptop-only task, so I would not reorder it now. A cheaper step would be a section list down the left side on a laptop. **Decided (D8, 2026-12-15):** the hiring manager chose a stepped setup, built after the rest of Epic 7 as story 21 (lane D).
- **A job summary beside the apply form on a laptop** (BambooHR: location, type and open since, in a card to the right). Story 17 is built for iPhone, so this would be a small follow-up for the laptop layout of `app/(apply)/**`.
