---
type: initiative
title: "Hiring dashboard"
okrs: [OKR-1, OKR-2, OKR-3, OKR-4]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
companions:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
risk: high
---

# Hiring dashboard

## Description

The church runs every hire in one standalone web app: candidates apply and complete each role's steps, staff sign in to track them, and the personnel committee and consistory review hand-picked candidates through a private link. Since 2026-12-23 it is growing into the church's staff portal, one module at a time. Full intent is in the [PRD](_bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md); the technical plan is in the [architecture spine](_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md).

## Outcome

The hiring manager, Chad, the personnel committee and the consistory run each hire from one place, every applicant hears back, and no applicant document travels as an email attachment (OKR-1, OKR-2, OKR-3).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Children |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Share of applicants acknowledged within 1 business day of applying | Unknown | 90% | 100% | 100%, within 1 hour | Email log in the tool, read at each hire's close | E04, E05 |
| OKR-2 | Share of applicants who get a decision message within 5 business days of the hire decision | Unknown | 90% | 100% | 100%, within 2 business days | Email log in the tool, read at each hire's close | E05 |
| OKR-3 | Applicant documents emailed as attachments during a hire | All of them | 3 or fewer | 0 | 0 | Hiring manager's count at each hire's close | E02, E03, E04 |
| OKR-4 | Share of a new hire's checklist tasks due by the start date that are done or skipped by then (proposed 2026-12-15) | Unknown (paper) | 80% | 100% | 100%, hire's own tasks 3 days early | Onboarding readout on the profile at the start date | E08 |

## Capabilities

| ID | Capability / Workstream | Owning Children | OKRs Moved |
| --- | --- | --- | --- |
| CAP-1 | Role setup: roles with flags, per-role stages and candidate steps | E02, E04 | OKR-3 |
| CAP-2 | Candidate record: profile, documents, notes, rating, stages, decline with reason, history, import of hires from earlier tools, search | E02 | OKR-3 |
| CAP-3 | Committee review: candidate writeup, private share link, committee feedback | E03 | OKR-3 |
| CAP-4 | Decision record: committee vote and consistory vote with dates and outcomes | E03 | OKR-3 |
| CAP-5 | Application intake: public form, completed-assessment fields, process shown, acknowledgment, duplicate matching | E04 | OKR-1 |
| CAP-6 | Candidate steps: questionnaire, intro video link, assessments and results | E04 | OKR-3 |
| CAP-7 | Candidate messages: templates, updates, decisions, no-contact flag | E05 | OKR-1, OKR-2 |
| CAP-8 | Records and export: retention, purge, legal hold, full export | E06 | — |
| CAP-9 | Role safeguards: ministerial record, works-with-minors checklist, background-check status | E06 | — |
| CAP-10 | Accounts and permissions: emailed-link sign-in, user accounts, permissions by app role | E01 | OKR-3 |
| CAP-11 | Onboarding: Hired step with start date, checklist templates, welcome page, reminders | E08 | OKR-4 |
| CAP-12 | Hiring polish: not-opened marker, who moved, note on a move, message undo window and delivery detail, suggested template | E09 | OKR-1, OKR-2 |
| CAP-13 | Job distribution: website link and embed, apply-by date and pay on listings, copy-and-post kit for job boards with a posted-on checklist, applicant source | E13 | — |
| CAP-14 | Interview scheduling: the hiring manager's Google Calendar connected, suggested open times from free/busy, events with Meet links and Google invites (.ics email fallback), candidate picks from offered times, reschedule and cancel, interviews in Needs you and on the applicant page | E14 | OKR-1 |
| CAP-15 | Staff portal home: a staff access level with nothing of hiring, module tiles by access, one list of what needs you, links and resources, Google sign-in for existing accounts | E19 | — |

## Invariants

- **INV-1 — Shared by choice:** The hiring dashboard shall show applicant information only to signed-in users with permission and to holders of a valid share link.
- **INV-2 — Dead links stay dead:** IF a share link is revoked or expired, THEN the hiring dashboard shall refuse access behind that link.
- **INV-3 — Hidden from outsiders:** The hiring dashboard shall block search engines from indexing every applicant page, every staff page and every shared page. The public careers list (`/jobs`) and the page of each open, listed job are the only pages search engines may index (hiring manager, 2026-12-16: "we want our jobs to show up everywhere").
- **INV-4 — Process is clear (changed 2026-12-16):** Hiring steps are not shown to candidates anywhere (hiring manager, 2026-12-16). Candidates see only what they are asked to do, as plain to-dos on their application page; staff stage and step setup is unchanged.
- **INV-5 — Nobody left hanging:** IF an open application gets no message for 14 days, THEN the hiring dashboard shall flag the applicant to the hiring manager.
- **INV-6 — Kept one year:** The hiring dashboard shall keep each applicant's records for at least 1 year after the hiring decision for the role.
- **INV-7 — Church owns the data:** The hiring dashboard shall let the hiring manager export every applicant record, with documents, at any time.
- **INV-8 — Applicant sees own only:** The hiring dashboard shall show an applicant only that applicant's own application and candidate steps.
- **INV-9 — Every access recorded:** The hiring dashboard shall record who viewed or changed each applicant record, and when.
- **INV-10 — Data protected:** The hiring dashboard shall encrypt applicant data in transit and at rest.
- **INV-11 — Recoverable:** The hiring dashboard shall keep daily backups that the church can restore.
- **INV-12 — Modules by access (2026-12-23):** The app shall show a signed-in person only the modules their access allows. A plain staff account shall see no role, candidate, or count of either.

## Done when

- A whole hire, from application to consistory vote, runs in the app with zero applicant documents emailed as attachments (OKR-3 Good).
- At each hire's close, the email log shows OKR-1 and OKR-2 at or above Passable.
- The launch check confirms encryption, daily backups and a tested restore before the first real applicant (INV-10, INV-11, AD-12).
- Tests pass for permission checks, share-link expiry and audit records on every applicant read (INV-1, INV-2, INV-9).

## Boundaries

- Non-goal: scoring candidates against criteria or interview scorecards, automated screening or AI ranking of candidates. A general rating that records the team's judgment is allowed (E02).
- Non-goal (Later): per-role access, choosing which interviewers see which role; until then interviewers see every role's candidates.
- Non-goal: payroll, taxes, benefits and time clocks; they stay with the current provider. (Onboarding moved in on 2026-12-15 as E08; staff records on 2026-12-23, after the portal home, onboarding, communications requests and receipts.)
- Non-goal: offer letters with e-signature. (Interview scheduling and job-board posting moved in on 2026-12-16 as E14 and E13.)
- Non-goal: XML job feeds and automatic posting to job boards (decided 2026-12-16; see E13 research). Reading any calendar but the hiring manager's, and inviting people without app accounts (hiring manager, 2026-12-16).
- Google sign-in moved in on 2026-12-23 (E19). Accounts stay invite-only.

## References

- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, sections Capabilities Matrix and Epic map
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, sections Invariants and decisions, Capability map
- design — docs/brand/DESIGN.md

## Notes

- Assumption: every OKR band and invariant is John's draft; the hiring manager has not reacted to the bands yet.
- Open question: OQ-1 link expiry (30 days assumed); hiring manager; before E03.
- Open question: OQ-2 assessment result fields; hiring manager with Sally; before E04.
- Open question: OQ-3 whether the questionnaire is part of applying or sent afterward; hiring manager; before E04.
- Open question: OQ-4 retention period and state law; church's employment lawyer; before E06.
- Open question: OQ-7 whether 14 days is the right no-contact limit; hiring manager; before E05.
- Open question: email domain DNS owner, so mail sends from the church domain; hiring manager; before the launch check.
- Open question: OKR-1 and OKR-2 counter-metric "application length" has no instrumentation owner yet; E04 is the proposed owner.
- Source conflict: the architecture's Contract index gives "Message send and record" (AD-7) to E05, but E04 sends the acknowledgment first; E04 should own it. Owner: Winston, before E04.
- Open question: Neon's free plan keeps only a short restore window, which may not meet INV-11 daily backups; and no epic owns the launch check (AD-12). Hiring manager; before the first real applicant.
- Decision: 2026-12-13 epics adopted verbatim from the PRD Epic map, in the hiring manager's confirmed order E01 to E06.
- Decision: 2026-12-14 synced with the parent PRD after the E02 epic PRD: CAP-2 adds rating, import of hires from earlier tools and search; the scoring non-goal allows a general rating; per-role access is Later; roles gain the On Hold status (E02-REQ-03).
- Decision: 2026-12-15 (hiring manager, via BMad HQ): scope is hiring plus onboarding only; never payroll, benefits, time clocks, performance reviews, compensation or e-signature; basic staff records out for now. Onboarding is Epic 8 here, not a new initiative. Hiring polish is Epic 9. Both build after Epic 7. Source: _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md.
- Decision: 2026-12-15 (hiring manager): a Hired application is exempt from the applicant purge until the employment lawyer answers OQ-4.
- Decision: 2026-12-16 (hiring manager, via BMad HQ): next priorities are connecting to the church website (The Church Co) and posting to job boards (Indeed, church boards, LinkedIn, Google for Jobs), then interview scheduling with Google Calendar. Planned as E13 Website and job boards and E14 Interview scheduling, both after E12. Search engines may index /jobs and open job pages only (INV-3, applied in E12).
- Decision: 2026-12-16 (hiring manager, via BMad HQ): E14 replanned around a Calendly-like connection to the hiring manager's Google Calendar (Workspace, Internal OAuth app, free/busy and events on their calendar only, Meet links, Google invites; .ics email as fallback). Staff interviewers only; committee members get invites forwarded by hand. Candidates pick from offered times in the app.

- Decision: 2026-12-23 (hiring manager, via BMad HQ): the app grows into a staff portal with modules shown by access. This replaces the 2026-12-15 scope decision. Order: portal home (E19), onboarding, communications requests, receipts and mileage, staff records and directory, time off; later documents and reminders, yearly check-ins, offboarding. Payroll, taxes, benefits and time clocks stay with the current provider.
