---
type: epic
title: "Accounts and permissions"
parent: initiative-hiring-dashboard
covers: ["CAP-10"]
okrs: []
invariants: ["INV-1", "INV-3", "INV-9", "INV-10", "INV-11"]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
companions:
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
after: []
refined: true
risk: high
status: done
---

# Accounts and permissions

## Description

People who run hiring sign in with a one-time link emailed to their church address, and each has an app role that decides what they can see and do. Every read and change of protected data passes one gate that checks permission and records the access. This epic also stands up the app on Cloudflare with Neon Postgres, built to move to Google Cloud later. It is the shared base for every later epic and HR initiative ([PRD Epic map](_bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md), [architecture](_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md) AD-1, AD-2, AD-4, AD-9, AD-11, AD-12).

## Outcome

The hiring manager signs in on the deployed app, app roles grant different permissions, and the admin sees a record of every access.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| — | No OKR is measured in this epic | — | — | — | — | — | — |

## Invariants

- **INV-1 — Shared by choice:** The hiring dashboard shall show applicant information only to signed-in users with permission and to holders of a valid share link.
- **INV-3 — Hidden from outsiders:** The hiring dashboard shall block search engines from indexing every applicant page and every shared page.
- **INV-9 — Every access recorded:** The hiring dashboard shall record who viewed or changed each applicant record, and when.
- **INV-10 — Data protected:** The hiring dashboard shall encrypt applicant data in transit and at rest.
- **INV-11 — Recoverable:** The hiring dashboard shall keep daily backups that the church can restore.

## Requirements

- **E01-REQ-01 — Request a link:** WHEN a person submits the email address of an active user, the hiring dashboard shall email a one-time sign-in link to that address.
- **E01-REQ-02 — Same answer for everyone:** WHEN a person submits any email address, the hiring dashboard shall show the same confirmation message.
- **E01-REQ-03 — No link for strangers:** IF a submitted email address matches no active user, THEN the hiring dashboard shall send no email.
- **E01-REQ-04 — Link lifetime:** IF a sign-in link is reused or older than 15 minutes, THEN the hiring dashboard shall refuse it and offer a new link.
- **E01-REQ-05 — Sign out:** WHEN a signed-in user signs out, the hiring dashboard shall end that user's session.
- **E01-REQ-06 — Session limit:** IF a staff session has been idle for 7 days, THEN the hiring dashboard shall require a new sign-in.
- **E01-REQ-07 — First admin:** WHEN the app starts with no users, the hiring dashboard shall create one admin from the configured first-admin email address.
- **E01-REQ-08 — Add a user:** WHEN an admin adds a person with an email address and an app role, the hiring dashboard shall create an active user keyed to that email.
- **E01-REQ-09 — Change or deactivate:** WHEN an admin changes or deactivates a user, the hiring dashboard shall apply the change at that user's next request.
- **E01-REQ-10 — Keep an admin:** IF a change would leave no active admin, THEN the hiring dashboard shall refuse the change.
- **E01-REQ-11 — Permission gate:** The data access layer shall check the actor's permission before every read or change of protected data.
- **E01-REQ-12 — Refuse and record:** IF an actor requests an action their app role does not permit, THEN the hiring dashboard shall refuse it and record the refusal.
- **E01-REQ-13 — Audit every access:** WHEN the data access layer allows a read or change, it shall record the actor, action, record and time.
- **E01-REQ-14 — Access log:** WHEN an admin opens the access log, the hiring dashboard shall list audit events newest first, filterable by user and record.
- **E01-REQ-15 — Test data banner:** IF the launch-check setting is unset, THEN the hiring dashboard shall show a test-data banner on every staff page.
- **E01-REQ-16 — Not indexed:** The hiring dashboard shall tell search engines not to index any page.
- **E01-REQ-17 — Sign-ins recorded:** WHEN a person signs in or is refused a sign-in, the hiring dashboard shall record an audit event.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | The hiring manager signs in by emailed link on the deployed app | E01-REQ-01, E01-REQ-02, E01-REQ-03, E01-REQ-04, E01-REQ-05, E01-REQ-06, E01-REQ-07, E01-REQ-15, E01-REQ-16 | INV-3, INV-10, INV-11 | — |
| **S2** | The admin adds a user with a different app role, and every access is recorded | E01-REQ-08, E01-REQ-09, E01-REQ-10, E01-REQ-11, E01-REQ-12, E01-REQ-13, E01-REQ-14, E01-REQ-17 | INV-1, INV-9 | — |

## Done when

- On the deployed app, the hiring manager (admin) signs in by emailed link, adds a test interviewer, and changes and deactivates that user.
- Automated tests sign in as an interviewer through a captured test email and show different pages and actions than the admin.
- An expired or reused sign-in link is refused (E01-REQ-04).
- An interviewer's attempt at an admin-only action is refused and appears in the access log, in tests and on the deployed app's log (INV-1, INV-9).
- Every staff page shows the test-data banner, and no page is indexable (AD-12, INV-3).
- Automated tests cover sign-in, permission checks and audit records.

## Boundaries

- Non-goal: Google sign-in; added later on the same email-keyed accounts (AD-2).
- Non-goal: share links for the committee; owned by E03 (AD-3).
- Non-goal: applicant links; owned by E04 (AD-10).
- Non-goal: the launch check itself (backups, restore test); this epic only shows the banner until it passes. S1 turns on the database's built-in backups (INV-11); the restore test happens at the launch check.
- Touch point: the data access layer — every later epic reads and writes protected data through it; owner: epic-accounts-and-permissions.
- Touch point: the email adapter — E04 and E05 send applicant email through it; owner: epic-accounts-and-permissions.
- Touch point: the file storage adapter (R2) — first used for documents; owner: epic-candidate-profiles-and-notes.
- Touch point: the scheduled jobs adapter — first used for the 14-day flag; owner: epic-candidate-messages.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, section Capabilities
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, section Epic map (E01)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, sections AD-1, AD-2, AD-4, AD-9, AD-11, AD-12, Consistency conventions, Stack, Structural seed and operations
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-13 the hiring manager approved the app-role permissions: Admin manages users and reads the access log, plus everything a hiring manager does. Hiring manager runs all hiring work. Interviewer views candidates and writes notes only. Confirm with the hiring manager.
- Decision: 2026-12-13 an idle staff session ends after 7 days (E01-REQ-06); the hiring manager prefers signing in less often.
- Assumption: the hiring manager is the first admin and the only real user for now.
- Assumption: the launch check is recorded by a person setting a dated launch-check setting in the hosting config, after verifying backups and a restore.
- Open question: Resend's test sender delivers only to the account owner, so anyone besides the hiring manager needs a verified sending domain before they can sign in; who can add its email (DNS) records? Hiring manager; before a second real user.
- Decision: 2026-12-13 the hiring manager keeps Chad out of this epic for now; S2 proves other app roles with a test user and automated tests, not a second real person.
- Decision: 2026-12-13 the auth library (Auth.js or Better Auth) is chosen by the developer in S1, per the architecture's deferred decisions.
- Decision: 2026-12-13 no epic PRD; the PRD, architecture AD-2 and AD-4, and the user's sign-in choices settle this epic.
- Parked: OKR-3 — this epic enables it (sign-in and the access gate) but cannot measure it; E02 and E03 own its measurement.
- Decision: 2026-12-13 two stories, not three: the data access layer ships inside S2 because its only proof is the permission and audit behavior S2 demonstrates.
- Decision: 2026-12-14 the hiring manager closed this epic: stories 1.1 and 1.2 are done, and the retrospective ([epic-accounts-and-permissions-retrospective.md](epic-accounts-and-permissions-retrospective.md)) verdict accepted-with-open-items is confirmed. Open items carried there: launch-check items A1 (low-privilege database role), A2 (daily backups and restore test) and A3 (remove the old hiring-dashboard Worker); hardening items A4-A10, led by A4 (block Better Auth's self-service /update-user route) before Epic 2's first story merges; A11-A13. The deployed half of Done-when item 4 is accepted as proven by tests until a verified sending domain exists.
- Decision: 2026-12-14 Epic 1 reopened (in-progress) for story 1.3, the hardening story for retro items A4, A5, A6, A8, A9 and A10, requested by BMad HQ for the hiring manager; it must be done before Epic 2 story 2.1 merges. It closes again when 1.3 is done.
- Decision: 2026-12-14 the hiring manager closed this epic again: story 1.3 is done (preview check passed). Story 1.4 "Admin changes wait out a concurrent demotion" (review F2, deferred) moved to Epic 6 "Records and safeguards" as story 6.1, to be built before a second admin is added.
