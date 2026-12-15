---
title: "Committee review and decisions"
template: prd-epic
version: 1.2.0
status: final
created: "2026-12-15"
updated: "2026-12-15"
revision: "1.1.0 (2026-12-15): hiring manager answers Q1-Q8 applied (BMad HQ); AI drafting added; link feedback replaced by staff-entered committee feedback; no time-based expiry"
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

- [Context](#context)
- [Decisions](#decisions) — the hiring manager's answers, 2026-12-15
- [Journeys and flows](#journeys-and-flows)
- [Requirements](#requirements) — E03-REQ-01 to E03-REQ-55
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes)
- [Instrumentation](#instrumentation)
- [Seams](#seams)
- [Changes to the parent](#changes-to-the-parent)
- [Chunky story slice map](#chunky-story-slice-map)
- [Open questions](#open-questions)

## Context

**Parent:** [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), [Epic map, E03](../../../prd-hiring-dashboard/prd-hiring-dashboard.md#e03-committee-review-and-decisions).

**Objective:** The hiring manager writes each candidate's writeup (with an AI draft to start from), shares hand-picked candidates with the personnel committee and consistory by a read-only private link, records the committee's feedback on the profile, and records both votes.

**Owns:** **Committee review (CAP-3)**, **Decision record (CAP-4)**. **Moves:** **No attachments (OKR-3)** toward Good — the committee reviews a candidate with zero email attachments.

**Binding invariants:** **Shared by choice (INV-1)**, **Dead links stay dead (INV-2)**, **Hidden from outsiders (INV-3)**, **Every access recorded (INV-9)**.

**Out:** email from the app (the hiring manager copies the link); committee accounts, in-app voting, or feedback typed by link holders; scores or scorecards (parent Never).

## Decisions

Hiring manager, 2026-12-15, through BMad HQ.

| Q | Decision |
|---|---|
| Q1 Writeup authors | Hiring manager and admin only; interviewers read it. A "Draft with AI" action fills the writeup from the profile; staff edit before saving; history shows who saved each version |
| Q2 Writeup shape | Four sections: Summary of the candidate; What we like about them; Concerns we still have; Specific questions we still need answered |
| Q3 Links | One or more labelled links per role; hiring manager picks candidates and changes them while live; opens without sign-in; viewer types a name on first open, remembered in that browser; no passcode |
| Q4 Lifetime | Works until the role is Filled or Closed, or the link is revoked. No time-based expiry |
| Q5 What links show | Candidate name, role title, writeup, documents (view and download). Not: notes, rating, contact details, stage, history, committee feedback. Declined or withdrawn candidates drop off |
| Q6 Committee feedback | Not on the link; the link is read-only. Staff record the committee's feedback on the profile: date, who it came from (free text), text. Staff only |
| Q7 Votes | Hiring manager records each vote after the meeting: committee Recommended/Declined, consistory Approved/Declined, date, optional note; consistory only after Recommended; offers the next step, never acts alone |
| Q8 Email | None; the hiring manager copies the link |
| Q9 Assessment results (retro Q1, 2026-12-15) | Keep as built: assessment result files (Epic 4 assessments step) are documents, so link holders see them and Draft with AI reads their text. Decided, not deferred; see `docs/decisions/adr-assessment-results-are-shared-documents.md` |
| Q10 Attachment count (retro Q2, 2026-12-15) | The role page shows the emailed-attachment count beside "Opened through a link" at all times; while the role is open it says the count is entered at Filled or Closed |
| Q11 Votes after the hire (retro Q3, 2026-12-15) | A vote may be recorded on a Hired application so the record is complete; it is marked "entered after the hire" on the profile and in History |
| AI (technical, BMad HQ) | Claude API through the official Anthropic SDK, server side; key in Worker secret `ANTHROPIC_API_KEY`; draft only, never saved by itself; no prompt or response text logged; launch-check note: applicant text goes to Anthropic's API |

## Journeys and flows

**E03-UJ-1 — The hiring manager writes a candidate's writeup**

1. On Sam Rivera's profile the hiring manager selects Draft with AI. The four sections fill from Sam's profile, documents and notes. (E03-REQ-08, E03-REQ-09)
2. The hiring manager rewrites the concerns and saves. History shows "saved the writeup (drafted with AI)". (E03-REQ-01, E03-REQ-02, E03-REQ-04, E03-REQ-11)
3. A second tab with an older copy saves; the save is refused and shows the newer text. (E03-REQ-05)
4. Chad reads the writeup; he has no Edit button. (E03-REQ-03, E03-REQ-06)

**E03-UJ-2 — The hiring manager shares hand-picked candidates**

1. On "Youth Pastor" the hiring manager creates the link "Personnel committee" and picks Sam and Ana. The address shows once with Copy. (E03-REQ-15, E03-REQ-16, E03-REQ-18)
2. The hiring manager pastes it into an email; no attachment. (E03-REQ-34)
3. Later the hiring manager adds a candidate and removes Ana, and reads who opened the link and when. (E03-REQ-18, E03-REQ-24)

**E03-UJ-3 — A committee member reads candidates**

1. Pat opens the link on an iPad and types "Pat". (E03-REQ-26)
2. Pat sees the role and the picked candidates; Sam's page shows the writeup and documents and nothing else. Pat reads the resume in the page. (E03-REQ-27, E03-REQ-29)

**E03-UJ-4 — A link stops working**

1. A link is forwarded by mistake; the hiring manager revokes it; the next click shows "This link no longer works". (E03-REQ-21, E03-REQ-22)
2. The role is marked Filled; every link for it stops at once. (E03-REQ-20)

**E03-UJ-5 — The hiring manager records the committee's feedback and both votes**

1. After the committee interview, the hiring manager records feedback "from Personnel committee chair, Dec 18" on Sam's profile. (E03-REQ-37)
2. The hiring manager records the committee vote: Recommended, Dec 18, and moves Sam to "Consistory vote" from the offered step. (E03-REQ-42, E03-REQ-47)
3. The consistory approves; the hiring manager records it and records the hire from the offered step. (E03-REQ-43, E03-REQ-47)
4. A wrong vote date is corrected with a reason; history keeps both. (E03-REQ-45)

Interviewers read writeups, feedback, votes and link lists and are refused every change here, with the refusal recorded (E03-REQ-53).

## Requirements

**Writeup**

- **E03-REQ-01 — Write a writeup:** The hiring dashboard shall let the hiring manager save one candidate writeup per application.
- **E03-REQ-02 — Four sections:** The hiring dashboard shall keep each candidate writeup as four texts: summary, what we like, concerns, and questions.
- **E03-REQ-03 — Interviewers read only:** IF an interviewer tries to save a candidate writeup, THEN the hiring dashboard shall refuse the save and record the refusal.
- **E03-REQ-04 — Writeup history:** WHEN a user saves a changed candidate writeup, the hiring dashboard shall add a history entry with the user and time.
- **E03-REQ-05 — Stale save:** IF a user saves a candidate writeup that changed after the user opened it, THEN the hiring dashboard shall refuse the save and show the newer text.
- **E03-REQ-06 — Writeup on the profile:** The hiring dashboard shall show the candidate writeup on the profile with its last editor and time.
- **E03-REQ-07 — Writeup limit:** IF a writeup text is longer than 10,000 characters, THEN the hiring dashboard shall refuse the save.

**AI draft**

- **E03-REQ-08 — Draft with AI:** WHEN the hiring manager selects Draft with AI, the hiring dashboard shall fill the writeup editor with a four-section draft.
- **E03-REQ-09 — Draft inputs:** The hiring dashboard shall send the AI service only the name, role title, stage, document text and staff notes.
- **E03-REQ-10 — Draft not saved:** The hiring dashboard shall save an AI draft only when a person saves the writeup.
- **E03-REQ-11 — Drafted with AI:** WHEN a person saves a writeup that started from an AI draft, the hiring dashboard shall record "drafted with AI" in the history.
- **E03-REQ-12 — No key:** IF no AI key is set, THEN the hiring dashboard shall hide Draft with AI.
- **E03-REQ-13 — AI failure:** IF the AI service fails or takes longer than 60 seconds, THEN the hiring dashboard shall show an error and keep the editor's text.
- **E03-REQ-14 — No AI text in logs:** The hiring dashboard shall write no prompt or response text to any log or audit event.

**Share links**

- **E03-REQ-15 — Create a link:** WHEN the hiring manager creates a share link for a role with a label, the hiring dashboard shall create an Active share link.
- **E03-REQ-16 — Address shown once:** WHEN the hiring dashboard creates a share link, the hiring dashboard shall show the link address once, with a Copy button.
- **E03-REQ-17 — Roles that can share:** IF the hiring manager creates a share link for a Draft, Filled or Closed role, THEN the hiring dashboard shall refuse it.
- **E03-REQ-18 — Pick candidates:** The hiring dashboard shall let the hiring manager add and remove the role's applications on an Active share link.
- **E03-REQ-19 — Ended applications not added:** IF the hiring manager adds a Declined or Withdrew application to a share link, THEN the hiring dashboard shall refuse it.
- **E03-REQ-20 — Role ends:** WHEN a role becomes Filled or Closed, the hiring dashboard shall revoke every Active share link for that role.
- **E03-REQ-21 — Revoke:** WHEN the hiring manager revokes a share link, the hiring dashboard shall refuse every later request through that share link.
- **E03-REQ-22 — Dead link page:** IF a request carries an unknown or Revoked share link, THEN the hiring dashboard shall show "This link no longer works" and no applicant information.
- **E03-REQ-23 — No revival:** IF the hiring manager tries to change a Revoked share link, THEN the hiring dashboard shall refuse it.
- **E03-REQ-24 — Link list:** The hiring dashboard shall list each role's share links with label, status, candidate count, and each viewer's name with first and last open.
- **E03-REQ-25 — Links on the profile:** The hiring dashboard shall show on each profile the labels of the Active share links that include the application.

**What link holders see**

- **E03-REQ-26 — Name first:** WHEN a person opens an Active share link in a browser with no name for that link, the hiring dashboard shall ask the name first.
- **E03-REQ-27 — Shown on the link:** The hiring dashboard shall show link holders only each picked candidate's name, the role title, the candidate writeup and the documents.
- **E03-REQ-28 — Ended applications drop off:** WHILE a picked application is Declined or Withdrew, the hiring dashboard shall hide the application from every share link.
- **E03-REQ-29 — Documents through the link:** WHEN a link holder opens a picked candidate's document, the hiring dashboard shall give a file link that expires after 5 minutes.
- **E03-REQ-30 — Other documents refused:** IF a link holder requests a removed document or one not on the share link, THEN the hiring dashboard shall refuse it.
- **E03-REQ-31 — Not indexed:** The hiring dashboard shall tell search engines not to index or follow every share link page.
- **E03-REQ-32 — Read-only:** IF a link holder tries any change other than giving a name, THEN the hiring dashboard shall refuse it.
- **E03-REQ-33 — Guessing refused:** IF one network address sends 20 unknown share link addresses within 10 minutes, THEN the hiring dashboard shall refuse that address's link requests for 10 minutes.
- **E03-REQ-34 — No email:** The hiring dashboard shall send no email to link holders in this epic.
- **E03-REQ-35 (OKR-3) — Shared reviews counted:** The hiring dashboard shall show on the role page how many of the role's candidates link holders opened.
- **E03-REQ-36 — Link holder recorded:** The hiring dashboard shall record each share link page view and document open with the share link and the viewer.

**Committee feedback (staff entered)**

- **E03-REQ-37 — Record feedback:** WHEN the hiring manager records committee feedback with a date, a source and a text, the hiring dashboard shall save it with the application.
- **E03-REQ-38 — Staff only:** The hiring dashboard shall show committee feedback on the profile to users who may view the application, and never on a share link.
- **E03-REQ-39 — Feedback limits:** IF the feedback text is empty or over 5,000 characters, or the source over 120, THEN the hiring dashboard shall refuse it.
- **E03-REQ-40 — Feedback date:** IF a feedback date is later than today in the church's time zone, THEN the hiring dashboard shall refuse it.
- **E03-REQ-41 — Correct feedback:** WHEN the hiring manager edits a committee feedback entry, the hiring dashboard shall add a history entry with the user and time.

**Votes**

- **E03-REQ-42 — Committee vote:** WHEN the hiring manager records a committee vote with an outcome and a date, the hiring dashboard shall save it as Recommended or Declined.
- **E03-REQ-43 — Consistory vote:** WHEN the hiring manager records a consistory vote with an outcome and a date, the hiring dashboard shall save it as Approved or Declined.
- **E03-REQ-44 — Consistory after committee:** IF an application has no current Recommended committee vote, THEN the hiring dashboard shall refuse a consistory vote.
- **E03-REQ-45 — Correct a vote:** WHEN the hiring manager corrects a recorded vote with a reason, the hiring dashboard shall keep the earlier entry in the history.
- **E03-REQ-46 — Vote date:** IF a vote date is later than today in the church's time zone, THEN the hiring dashboard shall refuse the vote.
- **E03-REQ-47 — Offer the next step:** WHEN the hiring manager records a vote, the hiring dashboard shall offer the matching Epic 2 action without performing it.
- **E03-REQ-48 — Votes shown:** The hiring dashboard shall show each application's current votes, with outcome and date, on the profile and the candidate list.
- **E03-REQ-49 — Votes on ended applications:** IF the hiring manager records a vote on a Declined or Withdrew application, THEN the hiring dashboard shall refuse the vote.
- **E03-REQ-50 — Vote note:** The hiring dashboard shall accept an optional vote note of at most 2,000 characters.

**Access**

- **E03-REQ-51 — Every access recorded:** The hiring dashboard shall read and change writeups, share links, feedback and votes only through the data access layer from E01.
- **E03-REQ-52 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **E03-REQ-53 — Interviewer limits:** IF an interviewer tries any change in this epic, THEN the hiring dashboard shall refuse it and record the refusal.
- **E03-REQ-54 — AI disclosure:** The launch check shall list that applicant text goes to Anthropic's API to draft writeups.
- **E03-REQ-55 — AI calls recorded:** WHEN the hiring manager requests an AI draft, the hiring dashboard shall record the request in the access log without its text.

## Rules, edge cases and failure modes

| Case | What the product does |
|---|---|
| Lost link address | Only a fingerprint is kept; make a new link and revoke the old (E03-REQ-16) |
| Writeup not written | A picked candidate shows "No writeup yet"; documents still show |
| AI draft over existing text | The editor asks before replacing text already typed |
| AI output | Treated as plain text; never run, never shown as HTML; a refusal or malformed reply is an error (E03-REQ-13) |
| Long documents | Input is capped (about 60,000 characters of document text and 20,000 of notes); the draft says nothing about what was cut |
| Name given | 1–80 characters; identifies, does not authenticate |
| Closed role reopened | Its links stay Revoked (INV-2) |
| Vote and stage | A vote never moves a stage or sets an outcome by itself |
| Works-with-minors | An Approved vote still waits on E06's checklist before the hire |

```mermaid
stateDiagram-v2
  [*] --> Active: created
  Active --> Active: add or remove candidates
  Active --> Revoked: revoked, or role Filled or Closed
  Revoked --> [*]
```

## Instrumentation

| Measure | Record | Read by |
|---|---|---|
| **OKR-3** | Count entered at close (E02-REQ-41) beside candidates opened through a link (E03-REQ-35), shown at all times (Q10) | Hiring manager, role page |
| INV-9 | `writeup.updated`, `writeup.drafted`, `share_link.*`, `review.*`, `committee_feedback.*`, `vote.*`, refusals | Admin, access log |

## Seams

| Other side | Need or offer | Owner | When unavailable |
|---|---|---|---|
| E01 access layer | Link-holder actor; permissions `writeup.manage`, `share_link.manage`, new `vote.record`, `committee_feedback.manage` | E01 | — |
| E02 profile | Profile, documents, document text, notes, file link, history, move/hire/decline | E02 | — |
| Anthropic API | Writeup draft (E03-REQ-08) | Anthropic | Draft with AI hidden (no key) or error shown |
| E06 | Writeups, feedback, votes, viewer names for retention and export | E06 | — |

## Changes to the parent

Applied to the parent PRD on 2026-12-15 (hiring manager answers through BMad HQ):

- INV-2 assumption → "A share link stops when revoked or when its role is Filled or Closed; there is no time-based expiry." OQ-1 closed.
- Shared nouns: Candidate writeup states "Saved"; Committee feedback "staff-recorded, Saved"; Share link states "Active, Revoked".
- Seams, email service: share links to reviewers → none in E03.
- Seams: add Anthropic API (writeup drafts).
- Architecture: AD-3 drops "plus committee feedback"; AD-3's viewer-name assumption adopted; Epic 2 open question "Rating on the share link" closed (no).

## Chunky story slice map

| Story | Outcome | Journeys |
|---|---|---|
| **S1 — Write up a candidate** | Hiring manager writes and keeps the four-section writeup; stale saves refused; interviewers read | E03-UJ-1 beats 2–4 |
| **S2 — Draft the writeup with AI** | Draft with AI fills the editor from the profile; saved only by a person; history notes it | E03-UJ-1 beat 1 |
| **S3 — Share candidates by private link** | Create, pick, revoke; link holders give a name and read writeups and documents; dead links stay dead | E03-UJ-2, E03-UJ-3, E03-UJ-4 |
| **S4 — Committee feedback and both votes** | Staff record the committee's feedback and both votes; next step offered | E03-UJ-5 |

Order: S1, then S2, S3, S4 in any order (S2 and S4 small; S3 high risk).

| Story | Items |
|---|---|
| S1 | E03-REQ-01..07 |
| S2 | E03-REQ-08..14, E03-REQ-54, E03-REQ-55 |
| S3 | E03-REQ-15..36 (E03-REQ-35 OKR-3) |
| S4 | E03-REQ-37..50 |
| S1–S4 | E03-REQ-51, E03-REQ-52, E03-REQ-53; INV-9 |
| S3 | INV-1, INV-2, INV-3 |

All 55 requirements, the OKR-3 measurement and the four binding invariants are owned.

## Open questions

None blocking. Later: emailing links to reviewers (E05); retention of viewer names (E06).
