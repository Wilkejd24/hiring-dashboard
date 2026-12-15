---
id: 3
type: story
title: "Share candidates by private link"
parent: epic-committee-review-and-decisions
covers: [E03-REQ-15, E03-REQ-16, E03-REQ-17, E03-REQ-18, E03-REQ-19, E03-REQ-20, E03-REQ-21, E03-REQ-22, E03-REQ-23, E03-REQ-24, E03-REQ-25, E03-REQ-26, E03-REQ-27, E03-REQ-28, E03-REQ-29, E03-REQ-30, E03-REQ-31, E03-REQ-32, E03-REQ-33, E03-REQ-34, E03-REQ-35, E03-REQ-36, E03-REQ-51, E03-REQ-52, E03-REQ-53]
okrs: [OKR-3]
invariants: [INV-1, INV-2, INV-3, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: high
---

# Share candidates by private link

## Description

The hiring manager creates read-only private links for a role, picks which candidates each shows, and revokes them; a link also stops when its role is Filled or Closed. A committee or consistory member opens the link without signing in, types a name once, and reads each picked candidate's writeup and documents. Every view is recorded; dead links show one "This link no longer works" page.

## Requirements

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
- **E03-REQ-51, E03-REQ-52, E03-REQ-53:** through the data access layer (link holders through their own gate, AD-25); admins as hiring manager; an interviewer's link change refused and recorded (interviewers may read the link list).

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-2` (Dead links stay dead), `INV-3` (Hidden from outsiders), `INV-9` (Every access recorded)
- Must not change: staff permissions and `withAccess` behaviour for user actors; story 3.1's writeup and 3.2's draft.
- Must not change: no committee feedback or votes on links (3.4; feedback is never on a link, Q6).
- Security contract: the technical design's threat model T1–T18 and AD-24..AD-28, AD-31 are binding; departures need a design update first.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-15, E03-REQ-16, E03-REQ-18 | HM creates "Personnel committee" with two candidates | Address `/r#<43 chars>` shown once with Copy; list shows label, Active, 2 | End-to-end test |
| E03-REQ-17, E03-REQ-19 | Draft role; a Declined candidate | Both refused | Integration test |
| E03-REQ-26, E03-REQ-27 | Open the link in a fresh browser | Name asked; then role, two candidates; candidate page shows name, writeup, documents only (no email, phone, notes, rating, stage, history) | End-to-end test; integration test on returned keys |
| E03-REQ-29, E03-REQ-30 | Open a picked document; request another document id | First streams via 5-minute file link; second refused and recorded | Integration test |
| E03-REQ-20, E03-REQ-21, E03-REQ-22, INV-2 | Revoke; mark role Filled; an issued file link after revoke | Link, review pages and file link show the dead page | Integration and end-to-end test |
| E03-REQ-23 | Change a revoked link | Refused | Integration test |
| E03-REQ-28 | Decline a picked candidate | Dropped from the link | Integration test |
| E03-REQ-31, INV-3 | Any review response | `X-Robots-Tag: noindex, nofollow`, robots meta, `no-store` on `/r/open` | Integration test |
| E03-REQ-33 | 20 unknown tokens from one address in 10 minutes | 21st refused; one `share_link.throttled` event; no per-miss audit rows | Integration test |
| E03-REQ-35 (OKR-3) | Two of three candidates opened through a link | Role page "Opened through a link: 2" | Integration test |
| E03-REQ-36, INV-9 | Each page view and document open | Audit events with share link and viewer ids, no names, no tokens | Integration test |
| T4 | Server logs and audit during a full open | Token never appears | Integration test |
| E03-REQ-53 | Interviewer creates or revokes | Refused and recorded | Negative test |

Verify: On the deployed preview, a link opened in Safari on an iPhone asks a name, shows two picked candidates with writeup and PDF resume and nothing else; after revoke or marking the role Filled, the link, its pages and an open file link show "This link no longer works".

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md (E03-UJ-2, E03-UJ-3, E03-UJ-4, Decisions Q3–Q5, Rules)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md (Threat model, AD-24 to AD-28, AD-31, Independent review)
- design — docs/brand/DESIGN.md (App typography, Interactive states)

## Notes

- Decision: 2026-12-15 adopted verbatim from the epic PRD's slice map (S3). Full review (private link and permission surface; BMad HQ).
- Decision: 2026-12-15 the guessing throttle reuses Epic 4's `intake_attempt` table with a new kind `share_link_miss` (HMAC'd address, 2-day prune by the existing cron) instead of a new `share_link_miss` table; AD-28 amended.
- Decision: 2026-12-15 migration takes the next free number at PR time (0015 unless taken).
