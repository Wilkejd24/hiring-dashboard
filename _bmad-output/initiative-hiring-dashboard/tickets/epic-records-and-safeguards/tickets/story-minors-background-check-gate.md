---
id: 5
type: story
title: "Minors background-check gate"
parent: epic-records-and-safeguards
covers: [E06-REQ-24, E06-REQ-25, E06-REQ-26, E06-REQ-27]
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: medium
---

# Minors background-check gate

## Description

Each application in a role flagged Works with minors carries a works-with-minors checklist on its profile: the background check, with its status, the date it was set and who set it. No one in such a role can be marked Hired until the background check is Cleared. The checklist's items live in one code constant so more can be added later. The ministerial duties record (E06-REQ-22, 23) was dropped by the hiring manager on 2026-12-15.

## Requirements

- **E06-REQ-24 — Checklist card:** WHERE a role works with minors, each application's profile shall show a "Works-with-minors checklist" card with the background check and its status (Not started, Submitted, Cleared, Not cleared), the date it was set and who set it.
- **E06-REQ-24 — One list:** The hiring dashboard shall define the checklist items and their states in one code constant.
- **E06-REQ-25 — Who changes it:** WHEN a user with `candidate.manage` changes the background-check status, the hiring dashboard shall store the new status, who set it and when, write one `safeguard_check.updated` audit event with details `{applicationId, item, state}` only, and add a profile history entry.
- **E06-REQ-25 — Same status:** IF the chosen status equals the stored one, THEN the hiring dashboard shall record nothing.
- **E06-REQ-25 — Read-only otherwise:** WHERE the user lacks `candidate.manage`, the profile shall show the checklist read-only.
- **E06-REQ-25 — Refusal recorded:** IF a user without `candidate.manage` changes the status, THEN the hiring dashboard shall refuse it and record the refusal.
- **E06-REQ-26 — Minors gate:** IF an application in a works-with-minors role has a background check that is not Cleared, THEN the hiring dashboard shall refuse to mark it Hired with a message naming the open item.
- **E06-REQ-26 — Imports not gated:** WHEN an import brings in an application with outcome Hired, the hiring dashboard shall not apply the gate (historical records).
- **E06-REQ-26 — Flag off:** WHILE a role's works-with-minors flag is off, the gate shall not apply; stored statuses stay.
- **E06-REQ-27 — No report contents:** The checklist shall store each item's status, the date it was set and who set it, and nothing else: no report text, no file.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice: every read and change goes through `src/access/` and `withAccess`), `INV-9` (Every access recorded: one audit event per change, ids, enums and counts only).
- Must not change: the `recordHire` signature; existing audit event names; import behavior.
- Never: background-check report contents, uploaded files or free text on a checklist item; a ministerial duties record (dropped).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-26 | Hire in a minors role, background check Not started, Submitted or Not cleared | Refused; message names "Background check"; application stays open | Integration test |
| E06-REQ-26 | Background check Cleared | Hire allowed | Integration test |
| E06-REQ-25 | Status changed | One `safeguard_check.updated` event, details ids/enums only; history entry; same status records nothing | Integration test |
| E06-REQ-25 | Interviewer changes the status | Refused; refused event recorded | Integration test |
| E06-REQ-26 | Import a Hired row into a minors role; flag turned off | Imported as Hired; hire allowed, statuses kept | Integration test |
| E06-REQ-27 | Free text as a state | Refused by validation and by the database | Integration test |
| E06-REQ-24..26 | Hiring manager on a profile | Record hire refused, then Cleared saves and the hire is recorded; interviewer sees it read-only | E2E test |

Verify: `npx vitest run`, `npx tsc --noEmit`, `npm run lint` pass; `tests/e2e/safeguards.spec.ts` passes.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, AD-4
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 the hiring manager narrowed the works-with-minors checklist to the background check (Not started / Submitted / Cleared / Not cleared); complete = Cleared; the list stays easy to extend.
- Dropped: 2026-12-15 the ministerial duties record, by the hiring manager; revisit with the church's employment lawyer if the ministerial exception matters.
- Decision: 2026-12-15 (BMad HQ recommendations) changes need `candidate.manage`; imports are not gated; turning the flag off lifts the gate and keeps the data.
