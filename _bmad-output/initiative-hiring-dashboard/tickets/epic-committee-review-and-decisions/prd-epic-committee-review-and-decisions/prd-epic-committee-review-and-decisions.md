---
title: "Committee review and decisions"
template: prd-epic
version: 1.0.0
status: draft
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../epic-committee-review-and-decisions.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - ../../epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md
  - ../../../../../docs/brand/DESIGN.md
  - "code: main 1be87ae"
---

# Committee review and decisions

## Table of Contents

- [Context](#context) — objective, OKR bar, scope, what is out
- [Journeys and flows](#journeys-and-flows) — writeup, share link, committee review and feedback, votes
- [Requirements](#requirements) — E03-REQ-01 to E03-REQ-52
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes) — link states, who sees what
- [Instrumentation](#instrumentation) — OKR-3 reading, access log
- [Seams](#seams) — E01, E02, E05, E06, file storage
- [Changes to the parent](#changes-to-the-parent)
- [Chunky story slice map](#chunky-story-slice-map) — four stories and the coverage matrix
- [Open questions](#open-questions)
- [Assumptions](#assumptions)

## Context

**Parent:** [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), [Epic map, E03](../../../prd-hiring-dashboard/prd-hiring-dashboard.md#e03-committee-review-and-decisions).

**Objective:** The hiring manager and Chad write a candidate writeup, the hiring manager shares hand-picked candidates with the personnel committee and the consistory by private link, the committee leaves feedback saved with the profile, and the hiring manager records both votes.

**Owns:** **Committee review (CAP-3)** — candidate writeup, private share link, committee feedback. **Decision record (CAP-4)** — committee vote and consistory vote with dates and outcomes.

**Moves:** **No attachments (OKR-3)** toward Good (0 documents emailed per hire). Epic 2 met its bar (every document lives in the profile) and built the count at close (E02-REQ-41). This epic removes the last reason to attach: **the committee reviews a candidate with zero email attachments** (epic Done when).

**Binding invariants:** **Shared by choice (INV-1)**, **Dead links stay dead (INV-2)**, **Hidden from outsiders (INV-3)**, **Every access recorded (INV-9)**.

**Out for this epic:** email sent by the app to reviewers or about feedback (E05 or later); committee members voting in the app; scores or scorecards (parent Never); accounts for committee or consistory members; interview scheduling (parent Later).

**Decisions pending.** The hiring manager's answers to eight questions (Q1–Q8, sent through BMad HQ on 2026-12-15) settle who writes the writeup, its shape, the link model, expiry, what link holders see, feedback, votes and email. This draft uses the recommended answer for each, marked `[PENDING Q<n>]`.

## Journeys and flows

**E03-UJ-1 — The hiring manager and Chad write up a candidate**

1. After the first interview, the hiring manager opens Sam Rivera's profile for "Youth Pastor" and writes the writeup: "What we think" and "Questions for the committee". (E03-REQ-01, E03-REQ-02)
2. Chad opens the same profile, adds a question about youth camp experience, and saves. (E03-REQ-03) `[PENDING Q1]`
3. The hiring manager had the page open from before and saves an older copy. The hiring dashboard refuses the save and shows Chad's newer text. (E03-REQ-05)
4. The profile shows the writeup with who last changed it and when; the history lists each change. (E03-REQ-04, E03-REQ-06)

**E03-UJ-2 — The hiring manager shares hand-picked candidates by private link**

1. On the "Youth Pastor" role page, the hiring manager creates a link labelled "Personnel committee", lasting 30 days, and picks Sam and Ana. (E03-REQ-08, E03-REQ-09, E03-REQ-12) `[PENDING Q3, Q4]`
2. The hiring dashboard shows the link address once, with a Copy button. The hiring manager pastes it into an email to the committee. No resume is attached. (E03-REQ-10, E03-REQ-45)
3. A week later the hiring manager adds a third candidate to the live link and removes Ana. (E03-REQ-12, E03-REQ-13)
4. The committee needs more time. The hiring manager extends the link by 14 days. (E03-REQ-15)
5. The hiring manager sees each link's status, expiry, candidates, and who opened it when. (E03-REQ-20)
6. The hiring manager makes a second link, "Consistory", with Sam only. (E03-REQ-08)

**E03-UJ-3 — A committee member reviews candidates and leaves feedback**

1. Pat, on the personnel committee, opens the link on an iPad. The hiring dashboard asks for Pat's name before showing anything. (E03-REQ-22) `[PENDING Q3]`
2. Pat sees the role and the two picked candidates. Sam's page shows the writeup and Sam's documents; Pat reads the resume in the page. No staff notes, rating, contact details or stage appear. (E03-REQ-23, E03-REQ-24, E03-REQ-25) `[PENDING Q5]`
3. Pat writes feedback on Sam, signed "Pat". Other members on the same link see it. (E03-REQ-28, E03-REQ-30) `[PENDING Q6]`
4. After the committee interview, Pat edits that feedback from the same iPad. (E03-REQ-29)
5. On Sam's profile, the hiring manager and Chad read Pat's feedback with the link label and time. (E03-REQ-31)

**E03-UJ-4 — A forwarded or old link stops working**

1. Pat forwards the link to a friend by mistake. The hiring manager revokes it; the friend's next click shows only "This link no longer works". (E03-REQ-16, E03-REQ-18)
2. The hiring manager makes a new link for the committee. (E03-REQ-08)
3. The consistory link passes its expiry date and stops working. Nobody can extend it. (E03-REQ-14, E03-REQ-15)
4. The role is marked Filled; every link for the role stops working at once. (E03-REQ-17)

**E03-UJ-5 — The hiring manager records both votes**

1. After its meeting, the personnel committee recommends Sam. The hiring manager records the committee vote: Recommended, the meeting date, and a note. (E03-REQ-36) `[PENDING Q7]`
2. The hiring dashboard offers to move Sam to "Consistory vote". The hiring manager confirms with a reason (Epic 2's stage move). (E03-REQ-41)
3. The consistory approves. The hiring manager records the consistory vote: Approved, its date. The hiring dashboard offers to record the hire. (E03-REQ-37, E03-REQ-41)
4. The profile and the role's candidate list show both votes with their dates. (E03-REQ-42)
5. A vote was entered with the wrong date; the hiring manager corrects it with a reason, and the history keeps both. (E03-REQ-39)

**Role and permission differences.** The hiring manager and admins do everything above. An interviewer (Chad) writes and edits the writeup `[PENDING Q1]`, reads committee feedback, votes and the link list, and is refused every other change here, with the refusal recorded. Link holders have no account: they read what the link shows and write only their own feedback. Every read and change goes through E01's data access layer and is recorded (E03-REQ-47).

```mermaid
flowchart LR
  A[Interview, notes] --> B[Writeup: what we think, questions]
  B --> C[Share link: label, expiry, picked candidates]
  C -->|copied into the hiring manager's email| D[Committee opens link, gives name]
  D --> E[Writeup and documents read in the page]
  E --> F[Feedback saved with the profile]
  F --> G[HM records committee vote]
  G -->|Recommended| H[HM records consistory vote]
  G -->|Declined| X[HM declines with reason]
  H -->|Approved| I[HM records the hire]
  H -->|Declined| X
  C -.->|revoke, expiry, role Filled or Closed| Z[Link dead]
```

## Requirements

**Candidate writeup**

- **E03-REQ-01 — Write a writeup:** The hiring dashboard shall let the hiring manager write one candidate writeup per application.
- **E03-REQ-02 — Writeup parts:** The hiring dashboard shall keep each candidate writeup as two texts: "What we think" and "Questions for the committee". `[PENDING Q2]`
- **E03-REQ-03 — Chad co-writes:** The hiring dashboard shall let interviewers edit the candidate writeup. `[PENDING Q1]`
- **E03-REQ-04 — Writeup history:** WHEN a user saves a changed candidate writeup, the hiring dashboard shall add a history entry with the user and time.
- **E03-REQ-05 — Stale save:** IF a user saves a candidate writeup that another user changed after the first user opened it, THEN the hiring dashboard shall refuse the save and show the newer text.
- **E03-REQ-06 — Writeup on the profile:** The hiring dashboard shall show the candidate writeup on the profile with the name of its last editor and the time.
- **E03-REQ-07 — Writeup limit:** IF a writeup text is longer than 10,000 characters, THEN the hiring dashboard shall refuse the save.

**Share links**

- **E03-REQ-08 — Create a link:** WHEN the hiring manager creates a share link for a role with a label and a lifetime, the hiring dashboard shall create an Active share link. `[PENDING Q3]`
- **E03-REQ-09 — Lifetimes:** The hiring dashboard shall offer share link lifetimes of 7, 14, 30, 60 and 90 days, with 30 days preselected. `[PENDING Q4]`
- **E03-REQ-10 — Address shown once:** WHEN the hiring dashboard creates a share link, the hiring dashboard shall show the link address once, with a Copy button.
- **E03-REQ-11 — Roles that can share:** IF the hiring manager creates a share link for a Draft, Filled or Closed role, THEN the hiring dashboard shall refuse it.
- **E03-REQ-12 — Pick candidates:** The hiring dashboard shall let the hiring manager add and remove the role's applications on an Active share link.
- **E03-REQ-13 — Ended applications not added:** IF the hiring manager adds an application with outcome Declined or Withdrew to a share link, THEN the hiring dashboard shall refuse it.
- **E03-REQ-14 — Expiry:** WHEN a share link reaches its expiry time, the hiring dashboard shall treat the share link as Expired.
- **E03-REQ-15 — Extend:** The hiring dashboard shall let the hiring manager extend an Active share link by one offered lifetime from the current time. `[PENDING Q4]`
- **E03-REQ-16 — Revoke:** WHEN the hiring manager revokes a share link, the hiring dashboard shall refuse every later request through that share link.
- **E03-REQ-17 — Role ends:** WHEN a role becomes Filled or Closed, the hiring dashboard shall revoke every Active share link for that role. `[PENDING Q4]`
- **E03-REQ-18 — Dead link page:** IF a request carries an unknown, Expired or Revoked share link address, THEN the hiring dashboard shall show one "This link no longer works" page with no applicant information.
- **E03-REQ-19 — No revival:** IF the hiring manager tries to extend or edit an Expired or Revoked share link, THEN the hiring dashboard shall refuse it.
- **E03-REQ-20 — Link list:** The hiring dashboard shall list each role's share links with label, status, expiry, picked candidate count, and each viewer's name with first and last open.
- **E03-REQ-21 — Links on the profile:** The hiring dashboard shall show on each profile the labels of the Active share links that include the application.

**What link holders see and do**

- **E03-REQ-22 — Name first:** WHEN a person opens an Active share link in a browser that has not given a name for that link, the hiring dashboard shall ask for the person's name before showing applicant information. `[PENDING Q3]`
- **E03-REQ-23 — Shown on the link:** The hiring dashboard shall show link holders only each picked candidate's name, the role title, the candidate writeup, the documents and committee feedback. `[PENDING Q5]`
- **E03-REQ-24 — Ended applications drop off:** WHILE a picked application has outcome Declined or Withdrew, the hiring dashboard shall hide the application from every share link. `[PENDING Q5]`
- **E03-REQ-25 — Documents through the link:** WHEN a link holder opens or downloads a picked candidate's document, the hiring dashboard shall give a file link that expires after 5 minutes.
- **E03-REQ-26 — Removed documents:** IF a link holder requests a removed document or a document of an application not on the share link, THEN the hiring dashboard shall refuse it.
- **E03-REQ-27 — Not indexed:** The hiring dashboard shall tell search engines not to index or follow every share link page (INV-3).

**Committee feedback**

- **E03-REQ-28 — Leave feedback:** WHEN a named link holder saves feedback on a picked candidate, the hiring dashboard shall save the committee feedback with the application, signed with the given name.
- **E03-REQ-29 — Edit own feedback:** WHILE the share link is Active, the hiring dashboard shall let a link holder edit committee feedback written from the same browser. `[PENDING Q6]`
- **E03-REQ-30 — Feedback on the link:** The hiring dashboard shall show link holders the committee feedback written through the same share link on that candidate. `[PENDING Q6]`
- **E03-REQ-31 — Feedback on the profile:** The hiring dashboard shall show every committee feedback on the profile, with the name, share link label and time, to every user who may view the application.
- **E03-REQ-32 — Feedback count:** The hiring dashboard shall show each application's committee feedback count on the role's candidate list.
- **E03-REQ-33 — Feedback limit:** IF committee feedback is empty or longer than 5,000 characters, THEN the hiring dashboard shall refuse the save.
- **E03-REQ-34 — Feedback is kept:** WHEN a share link becomes Expired or Revoked, the hiring dashboard shall keep its committee feedback on the profile.
- **E03-REQ-35 — Staff cannot change feedback:** IF a user tries to change committee feedback, THEN the hiring dashboard shall refuse the change.

**Votes**

- **E03-REQ-36 — Committee vote:** WHEN the hiring manager records a committee vote with an outcome and a date, the hiring dashboard shall save the vote as Recommended or Declined. `[PENDING Q7]`
- **E03-REQ-37 — Consistory vote:** WHEN the hiring manager records a consistory vote with an outcome and a date, the hiring dashboard shall save the vote as Approved or Declined.
- **E03-REQ-38 — Consistory after committee:** IF an application has no Recommended committee vote, THEN the hiring dashboard shall refuse a consistory vote.
- **E03-REQ-39 — Correct a vote:** WHEN the hiring manager corrects a recorded vote with a reason, the hiring dashboard shall keep the earlier entry in the history.
- **E03-REQ-40 — Vote date:** IF a vote date is later than today in the church's time zone, THEN the hiring dashboard shall refuse the vote.
- **E03-REQ-41 — Offer the next step:** WHEN the hiring manager records a vote, the hiring dashboard shall offer the matching Epic 2 action without performing it. `[PENDING Q7]`
- **E03-REQ-42 — Votes shown:** The hiring dashboard shall show each application's votes, with outcome and date, on the profile and the role's candidate list.
- **E03-REQ-43 — Votes on ended applications:** IF the hiring manager records a vote on an application with outcome Declined or Withdrew, THEN the hiring dashboard shall refuse the vote.
- **E03-REQ-44 — Vote note:** The hiring dashboard shall accept an optional note of at most 2,000 characters with each vote.

**Messages**

- **E03-REQ-45 — No email in this epic:** The hiring dashboard shall send no email to link holders or about committee feedback in this epic. `[PENDING Q8]`

**Measurement**

- **E03-REQ-46 (OKR-3) — Shared reviews counted:** The hiring dashboard shall show on the role page how many of the role's candidates link holders opened.

**Access**

- **E03-REQ-47 — Every access recorded:** The hiring dashboard shall read and change writeups, share links, committee feedback and votes only through the data access layer from E01.
- **E03-REQ-48 — Link holder recorded:** The hiring dashboard shall record each share link page view, document open and feedback save with the share link and the viewer.
- **E03-REQ-49 — Who manages links and votes:** IF an interviewer tries to manage a share link or record a vote, THEN the hiring dashboard shall refuse it and record the refusal.
- **E03-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **E03-REQ-51 — Read-only links:** IF a link holder tries any change other than writing or editing their own committee feedback, THEN the hiring dashboard shall refuse it.
- **E03-REQ-52 — Guessing refused:** IF one network address sends 20 unknown share link addresses within 10 minutes, THEN the hiring dashboard shall refuse that address's share link requests for 10 minutes.

## Rules, edge cases and failure modes

Each rule below is owned by the requirement it cites; this table adds only the cases the requirements leave to judgment.

| Case | What the product does |
|---|---|
| Lost link address | The app keeps only a fingerprint of the link (AD-3), so it cannot show the address again. The hiring manager makes a new link and revokes the old one (E03-REQ-10). |
| One writeup, many links | A candidate on two links shows the same writeup on both; links do not copy it. Later edits show at once on every link. |
| Writeup not written yet | A picked candidate with no writeup shows "No writeup yet" on the link; documents still show. |
| Name given | The name is free text, 1–80 characters, kept in that browser for that link. It identifies, it does not authenticate: anyone with the link can type any name. |
| Two people, one browser | They share one name until one of them changes it from the link page; feedback stays signed with the name in use when saved. |
| Feedback after a candidate drops off | Kept on the profile; the link no longer shows the candidate (E03-REQ-24). |
| Closed role reopened | Its links stay Revoked; the hiring manager makes new ones (INV-2). |
| Expiry time | A link expires at the same clock time on its last day, in UTC; pages show the date in the church's time zone. |
| Votes are records, not ballots | One current committee vote and one current consistory vote per application; corrections keep the earlier entry in history (E03-REQ-39). |
| Vote and stage | Recording a vote never moves a stage or sets an outcome by itself (E03-REQ-41); the hiring manager confirms Epic 2's action. |
| Works-with-minors role | An Approved consistory vote still waits on E06's checklist gate before the hire is recorded. |
| Link holder on a phone | Every link page works at phone width and in Safari. |

```mermaid
stateDiagram-v2
  [*] --> Active: created with lifetime
  Active --> Active: extend, add or remove candidates
  Active --> Expired: expiry time passes
  Active --> Revoked: hiring manager revokes, or role Filled or Closed
  Expired --> [*]
  Revoked --> [*]
```

## Instrumentation

| Measure | Event or record | Read where, by whom |
|---|---|---|
| **No attachments (OKR-3)** | Count entered at close (E02-REQ-41), next to the count of candidates opened through a link (E03-REQ-46) | Role page, by the hiring manager at each hire's close |
| Epic bar: committee reviews with zero attachments | Link-holder opens per application (E03-REQ-48); feedback count (E03-REQ-32) | Role page and candidate list, by the hiring manager |
| Every access recorded (INV-9) | Audit events: `writeup.updated`, `share_link.created`, `share_link.revoked`, `share_link.viewed`, `document.previewed` by link, `feedback.created`, `vote.recorded` and refusals | Access log, by the admin |

## Seams

| Other side | What this epic needs or offers | Owner | When unavailable |
|---|---|---|---|
| E01 data access layer and permissions | Needs a second actor kind, the link holder; uses `writeup.manage` and `share_link.manage` (already in the permission table) | E01 (built) | — |
| E02 candidate profile | Needs the profile, documents, file link, history and Epic 2's move, decline and hire actions; adds writeup, feedback and votes to the profile and list | E02 (built) | — |
| E05 candidate messages | May later email links to reviewers (AD-7) | E05 | Hiring manager copies the link |
| E06 records and safeguards | Offers writeups, feedback, votes, link viewer names for retention and export; E06's checklist gates the hire after an Approved vote | E06 | — |
| Private file storage | Serves documents to link holders through the 5-minute file link (AD-6) | Platform adapter (AD-11) | Document shows an error; the rest of the page works |

## Changes to the parent

Proposed; applied to the parent PRD once the hiring manager answers Q1–Q8.

- **INV-2 assumption:** replace "a share link expires 30 days after creation, or when its role closes" with the answered lifetime rule (Q4). Close **OQ-1 — Link expiry**.
- **Shared nouns, Candidate writeup:** states "Draft, Shared" become "Saved" — a writeup shows on a link as soon as it is saved and the candidate is picked.
- **Shared nouns, Committee feedback:** states "Saved, Edited"; owner the link holder who wrote it.
- **Shared nouns, Share link:** states stay Active, Expired, Revoked.
- **Seams, Email service:** "share links to reviewers" moves to Later (Q8).
- **Architecture:** AD-3's assumption "a viewer's name is asked on first open" becomes adopted (Q3). AD-7's reviewer email is not used in this epic. No new spine AD expected; Winston records link-holder access as an epic decision.
- **Epic 2 open question "Rating on the share link":** closed by Q5.

## Chunky story slice map

| Story | Outcome | Journeys |
|---|---|---|
| **S1 — Write up a candidate** | The hiring manager and Chad write and keep the candidate writeup on the profile, with history and a stale-save guard | E03-UJ-1 |
| **S2 — Share candidates by private link** | The hiring manager creates, fills, extends and revokes links; committee members open them by name and read writeups and documents; dead links stay dead | E03-UJ-2, E03-UJ-4, E03-UJ-3 beats 1–2 |
| **S3 — Committee feedback** | Link holders leave and edit feedback; staff read it on the profile and list | E03-UJ-3 beats 3–5 |
| **S4 — Record both votes** | The hiring manager records, shows and corrects the committee and consistory votes and is offered the next step | E03-UJ-5 |

Build order: S1, then S2, then S3. S4 needs only S1's permission work and can be built any time after S1.

**100% REQ coverage matrix**

| Story | Items |
|---|---|
| S1 | E03-REQ-01, E03-REQ-02, E03-REQ-03, E03-REQ-04, E03-REQ-05, E03-REQ-06, E03-REQ-07 |
| S2 | E03-REQ-08, E03-REQ-09, E03-REQ-10, E03-REQ-11, E03-REQ-12, E03-REQ-13, E03-REQ-14, E03-REQ-15, E03-REQ-16, E03-REQ-17, E03-REQ-18, E03-REQ-19, E03-REQ-20, E03-REQ-21, E03-REQ-22, E03-REQ-23, E03-REQ-24, E03-REQ-25, E03-REQ-26, E03-REQ-27, E03-REQ-45, E03-REQ-46 (OKR-3), E03-REQ-48, E03-REQ-51, E03-REQ-52 |
| S3 | E03-REQ-28, E03-REQ-29, E03-REQ-30, E03-REQ-31, E03-REQ-32, E03-REQ-33, E03-REQ-34, E03-REQ-35 |
| S4 | E03-REQ-36, E03-REQ-37, E03-REQ-38, E03-REQ-39, E03-REQ-40, E03-REQ-41, E03-REQ-42, E03-REQ-43, E03-REQ-44 |
| S1–S4 | E03-REQ-47, E03-REQ-49, E03-REQ-50 (each story adds its permission checks and audit events) |
| S2 | Shared by choice (INV-1), Dead links stay dead (INV-2), Hidden from outsiders (INV-3) |
| S1–S4 | Every access recorded (INV-9), through E03-REQ-47 and E03-REQ-48 |

All 52 requirements, the OKR-3 measurement and the four binding invariants are owned. Uncovered items: none.

## Open questions

| ID | Question | Owner | Needed by | Blocks |
|---|---|---|---|---|
| **E03-OQ-1 — Hiring manager answers Q1–Q8** | Writeup authors, writeup shape, link model, lifetime, what link holders see, feedback, votes, email | Hiring manager (through BMad HQ) | Before S1 is built | Every `[PENDING]` requirement |
| **E05 — Email links to reviewers** | Should the app email share links and feedback alerts once Epic 5's messages exist? | Hiring manager | Before E05 | — |
| **E06 — Link viewer names** | Retention of link viewer names and feedback with the applicant's records | E06 with the church's lawyer | Before E06 | — |

## Assumptions

- `[ASSUMPTION: committee feedback is visible only on the share link it was written through, so the consistory link does not show the committee's feedback unless the hiring manager quotes it in the writeup.]`
- `[ASSUMPTION: E03-REQ-52's guessing limit (20 per 10 minutes) is a starting value Winston may tune; the link address is long enough that guessing cannot succeed.]`
