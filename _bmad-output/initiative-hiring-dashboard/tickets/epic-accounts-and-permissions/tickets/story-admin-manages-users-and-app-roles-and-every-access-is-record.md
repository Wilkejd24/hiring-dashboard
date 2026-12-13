---
id: 2
type: story
title: "Admin manages users and app roles, and every access is recorded"
parent: epic-accounts-and-permissions
covers: [E01-REQ-08, E01-REQ-09, E01-REQ-10, E01-REQ-11, E01-REQ-12, E01-REQ-13, E01-REQ-14, E01-REQ-17]
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Admin manages users and app roles, and every access is recorded

## Description

The admin adds, changes and deactivates users with app roles, each role sees only what it may, and the admin reads every access and refusal in the access log. This story builds the data access layer every later epic uses to read and change protected data.

## Requirements

- **E01-REQ-08 — Add a user:** WHEN an admin adds a person with an email address and an app role, the hiring dashboard shall create an active user keyed to that email.
- **Duplicate email:** IF an admin adds an email address that already has a user, THEN the hiring dashboard shall refuse it and name the existing user.
- **E01-REQ-09 — Change or deactivate:** WHEN an admin changes or deactivates a user, the hiring dashboard shall apply the change at that user's next request.
- **Deactivated users:** IF a deactivated user requests a sign-in link, THEN the hiring dashboard shall send no email.
- **E01-REQ-10 — Keep an admin:** IF a change would leave no active admin, THEN the hiring dashboard shall refuse the change.
- **E01-REQ-11 — Permission gate:** The data access layer shall check the actor's permission before every read or change of protected data.
- **Role permissions:** The hiring dashboard shall grant each app role only the permissions in the permission table in Notes.
- **E01-REQ-12 — Refuse and record:** IF an actor requests an action their app role does not permit, THEN the hiring dashboard shall refuse it and record the refusal.
- **E01-REQ-13 — Audit every access:** WHEN the data access layer allows a read or change, it shall record the actor, action, record and time.
- **E01-REQ-17 — Sign-ins recorded:** WHEN a person signs in or is refused a sign-in, the hiring dashboard shall record an audit event.
- **Audit is permanent:** The hiring dashboard shall offer no way to edit or delete audit events.
- **E01-REQ-14 — Access log:** WHEN an admin opens the access log, the hiring dashboard shall list audit events newest first, filterable by user and record.
- **Audit names:** The hiring dashboard shall name audit events as noun.verb, for example user.created and user.deactivated.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: story 1's sign-in, session and banner behavior.
- Must not change: no candidate, role or note screens; E02 adds them through this data access layer.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-08 | Admin adds test@example as interviewer | Active interviewer listed; user.created logged | End-to-end test; manual on preview |
| Duplicate email | Same email added again | Refused, existing user named | Automated test |
| E01-REQ-09 | Interviewer changed to hiring manager; then deactivated | New permissions on next request; then signed out and refused | Automated test |
| Deactivated users | Deactivated email requests a link | Same confirmation, zero emails | Automated test |
| E01-REQ-10 | Sole admin demotes or deactivates self | Refused, nothing changed | Automated test; manual on preview |
| E01-REQ-11, E01-REQ-12 | Test interviewer opens users page and access log | Both refused; refusals logged | End-to-end test with captured email |
| Role permissions | Each role against each permission in the table | Allowed exactly as the table says | Automated test over the full table |
| E01-REQ-13 | Admin views a user record | user.viewed logged with actor and time | Automated test |
| E01-REQ-17 | Successful and refused sign-ins | One event each | Automated test |
| Audit is permanent | Admin looks for edit or delete on the log | None exists; data layer refuses changes | Automated test |
| E01-REQ-14 | Filter log by the test user | Only that user's events, newest first | End-to-end test; manual on preview |

Verify: On the deployed preview, the admin adds a test interviewer, changes their role, deactivates them, sees each change in the access log, and is refused when trying to remove their own admin role.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions.md, section Requirements
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-2, AD-4, Consistency conventions, Contract index)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-13 the hiring manager approved this permission table. Admin: manage users, read access log, plus all hiring manager permissions. Hiring manager: all hiring work (roles, candidates, notes, writeups, share links, messages, records). Interviewer: view candidates, write own notes. Later epics add rows to this table, not new roles.
- Decision: 2026-12-13 the hiring manager keeps Chad out for now; a test user stands in for a second person.
- Open question: who can add email (DNS) records for a church sending domain, so a second real user can receive sign-in links; hiring manager; before a second real user.
