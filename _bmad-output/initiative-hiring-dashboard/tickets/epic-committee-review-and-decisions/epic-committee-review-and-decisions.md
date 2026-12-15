---
type: epic
title: "Committee review and decisions"
parent: initiative-hiring-dashboard
covers: ["CAP-3", "CAP-4"]
okrs: ["OKR-3"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-9"]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md
companions:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md
  - docs/brand/DESIGN.md
after: [epic-candidate-profiles-and-notes]
refined: false
risk: high
---

# Committee review and decisions

## Description

The hiring manager and Chad write each candidate's writeup; the hiring manager shares hand-picked candidates with the personnel committee and the consistory by private link; link holders read the writeup and documents and leave feedback saved with the profile; the hiring manager records the committee vote and the consistory vote. Scope, journeys and edge cases are in the [epic PRD](prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md); the link-holder gate, token handling and threat model are in the [epic technical design](arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md); spine decisions AD-3, AD-4, AD-6, AD-7 in the [architecture spine](../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md).

## Outcome

The committee reviews a candidate's writeup and documents from one private link, with zero email attachments, and its feedback and both votes are kept with the candidate's profile.

## OKRs

- OKR-3 (No attachments) toward Good: the count of candidates opened through a link sits beside the emailed-attachment count at close (E03-REQ-46).

## Invariants

- INV-1 (Shared by choice): only picked, open applications on an Active link, and only the fields E03-REQ-23 names.
- INV-2 (Dead links stay dead): expiry, revoke and role close end a link for good; every request re-checks it.
- INV-3 (Hidden from outsiders): every review page is marked noindex and uncached.
- INV-9 (Every access recorded): staff and link-holder reads and writes are audit events, refusals included.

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

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Write up a candidate: "What we think" and "Questions for the committee" on the profile, co-written, with history and a stale-save guard | E03-REQ-01, E03-REQ-02, E03-REQ-03, E03-REQ-04, E03-REQ-05, E03-REQ-06, E03-REQ-07; plus E03-REQ-47, E03-REQ-49, E03-REQ-50 for its rows | INV-1, INV-9 | — |
| **S2** | Share candidates by private link: create, pick, extend, revoke; link holders give a name and read writeups and documents; dead links stay dead | E03-REQ-08 to E03-REQ-27, E03-REQ-45, E03-REQ-46, E03-REQ-48, E03-REQ-51, E03-REQ-52; plus E03-REQ-47, E03-REQ-49, E03-REQ-50 | INV-1, INV-2, INV-3, INV-9 | OKR-3 |
| **S3** | Committee feedback: link holders write and edit their own feedback; staff read it on the profile and list | E03-REQ-28 to E03-REQ-35; plus E03-REQ-47, E03-REQ-48, E03-REQ-50 | INV-1, INV-9 | — |
| **S4** | Record both votes: committee and consistory votes with dates, corrections and the offered next step | E03-REQ-36 to E03-REQ-44; plus E03-REQ-47, E03-REQ-49, E03-REQ-50 | INV-9 | — |

All 52 requirements, the OKR-3 measurement and the four binding invariants are owned.

## Done when

- On the deployed preview, the hiring manager writes a writeup, shares two test candidates by link, and a committee member on an iPhone in Safari opens the link, gives a name, reads the writeup and a PDF resume, and leaves feedback — with no email attachment.
- The hiring manager reads that feedback on the profile, records a Recommended committee vote and an Approved consistory vote, and both show on the profile and the candidate list.
- Revoking the link, letting it expire, or marking the role Filled makes the link, its pages and its file links show "This link no longer works" (INV-2).
- Automated tests show a link holder refused every application, document and feedback not on the link, each refusal in the access log (INV-1, INV-9), and every review response carries noindex (INV-3).
- The role page shows how many candidates link holders opened next to the emailed-attachment count (OKR-3).

## Boundaries

- Non-goal: email to link holders or about feedback (E03-REQ-45); a later Epic 5 question.
- Non-goal: accounts, sign-in or in-app voting for committee and consistory members.
- Non-goal: scores or scorecards (parent PRD, Never).
- Non-goal: the works-with-minors hire gate; E06 adds it after an Approved consistory vote.
- Touch point: data access layer, permissions and audit (epic-accounts-and-permissions); profile, documents, file link, history and move actions (epic-candidate-profiles-and-notes).

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, section Capabilities
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, section Epic map (E03)
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-3, AD-4, AD-6, AD-7)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md (AD-24 to AD-31, threat model)
- design — docs/brand/DESIGN.md (App typography (staff app), Interactive states)

## Notes

- Decision: 2026-12-15 stories adopted verbatim from the epic PRD's slice map: S1 writeup, S2 share link, S3 feedback, S4 votes. S1 first because it is small, useful on its own (the writeup replaces the Word document) and adds the history kinds the others use (AD-30).
- Decision: 2026-12-15 no separate UX epic document: screens follow Epic 2's EXPERIENCE.md patterns and DESIGN.md App typography and Interactive states; review pages are new surfaces and S2's plan sketches them (Sofia; recorded per the standing instruction to decide process questions).
- Decision: 2026-12-15 migration order named up front (Epic 2 A6): 0011 S1, 0012 S2, 0013 S3, 0014 S4; if S4 builds before S3 it takes 0013.
- Decision: 2026-12-15 Epic 2 retro A4 (darker stage-number colour) rides with S1, the first Epic 3 UI story, using DESIGN.md rule 7's `#6d6a66`.
- Open question: hiring manager answers Q1–Q8 (sent 2026-12-15 through BMad HQ) settle every `[PENDING]` requirement; the epic stays `refined: false` until they land.
