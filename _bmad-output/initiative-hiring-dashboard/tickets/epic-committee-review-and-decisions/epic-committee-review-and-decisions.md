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
refined: true
status: done
risk: high
---

# Committee review and decisions

## Description

The hiring manager writes each candidate's writeup, starting from an AI draft if wanted; shares hand-picked candidates with the personnel committee and the consistory by a read-only private link; records the committee's feedback on the profile; and records the committee and consistory votes. Scope, journeys and edge cases are in the [epic PRD](prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md); the link-holder gate, token handling and threat model are in the [epic technical design](arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md); spine decisions AD-3, AD-4, AD-6, AD-7 in the [architecture spine](../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md).

## Outcome

The committee reviews a candidate's writeup and documents from one private link, with zero email attachments, and the committee's feedback and both votes are kept with the candidate's profile.

## OKRs

- OKR-3 (No attachments) toward Good: the count of candidates opened through a link sits beside the emailed-attachment count at close (E03-REQ-35).

## Invariants

- INV-1 (Shared by choice): only picked, open applications on an Active link, and only the fields E03-REQ-27 names.
- INV-2 (Dead links stay dead): revoke and role Filled or Closed end a link for good; every request re-checks it.
- INV-3 (Hidden from outsiders): every review page is marked noindex and uncached.
- INV-9 (Every access recorded): staff and link-holder reads and writes are audit events, refusals included.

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

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Write up a candidate: four sections on the profile, written by hiring manager and admin, stale saves refused, interviewers read | E03-REQ-01 to E03-REQ-07; plus E03-REQ-51, E03-REQ-52, E03-REQ-53 for its rows | INV-1, INV-9 | — |
| **S2** | Draft the writeup with AI: Draft with AI fills the editor from profile, documents and notes; saved only by a person | E03-REQ-08 to E03-REQ-14, E03-REQ-54, E03-REQ-55; plus E03-REQ-51..53 | INV-1, INV-9 | — |
| **S3** | Share candidates by private link: create, pick, revoke; link holders give a name and read writeups and documents; dead links stay dead | E03-REQ-15 to E03-REQ-36; plus E03-REQ-51..53 | INV-1, INV-2, INV-3, INV-9 | OKR-3 |
| **S4** | Committee feedback and both votes: staff record the committee's feedback and the committee and consistory votes; next step offered | E03-REQ-37 to E03-REQ-50; plus E03-REQ-51..53 | INV-9 | — |

All 55 requirements, the OKR-3 measurement and the four binding invariants are owned.

## Done when

- On the deployed preview, the hiring manager drafts a writeup with AI, edits and saves it, shares two test candidates by link, and a committee member on an iPhone in Safari opens the link, gives a name and reads the writeup and a PDF resume — with no email attachment.
- The hiring manager records the committee's feedback, a Recommended committee vote and an Approved consistory vote; all show on the profile, votes also on the candidate list.
- Revoking the link or marking the role Filled makes the link, its pages and its file links show "This link no longer works" (INV-2).
- Automated tests show a link holder refused every application and document not on the link, each refusal in the access log (INV-1, INV-9), and every review response carries noindex (INV-3).
- The role page shows how many candidates link holders opened next to the emailed-attachment count (OKR-3).

## Boundaries

- Non-goal: email to link holders (E03-REQ-34); a later Epic 5 question.
- Non-goal: accounts, sign-in, feedback or voting by committee and consistory members in the app (Q6, Q7).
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

- Decision: 2026-12-15 the hiring manager answered Q1–Q8 (through BMad HQ): writeup by hiring manager and admin, four sections, Draft with AI; read-only links until the role is Filled or Closed or the link is revoked; no passcode; committee feedback recorded by staff on the profile; votes recorded by the hiring manager; no email. BMad HQ decided the AI technology (Claude API, Worker secret `ANTHROPIC_API_KEY`, no prompt or response text logged).
- Decision: 2026-12-15 stories adopted verbatim from the epic PRD's slice map: S1 writeup, S2 AI draft, S3 share link, S4 committee feedback and votes. S1 first because it is small, useful alone and adds the history kinds the others use (AD-30).
- Decision: 2026-12-15 no separate UX epic document: screens follow Epic 2's EXPERIENCE.md patterns and DESIGN.md App typography and Interactive states; S3's plan sketches the review pages.
- Decision: 2026-12-15 one PR per story on `claude/epic-3-*` branches; before each PR with a migration, merge `origin/main` and renumber to the next free number (BMad HQ; Epics 4 and 5 build in parallel).
- Decision: 2026-12-15 review depth: quick review for S1, S2 and S4; full review for S3 (private link and permission surface) (BMad HQ).
- Decision: 2026-12-15 Epic 2 retro A4 (darker stage-number colour) rides with S1, using DESIGN.md rule 7's `#6d6a66`.
- Person step (S2): create an Anthropic API key in the Anthropic Console and add it as Worker secret `ANTHROPIC_API_KEY` on hiring-dashboard-preview; add "AI drafting: applicant text is sent to Anthropic's API to draft the writeup" to the launch-check notes.
