---
id: 2
type: story
title: "Who moved them"
parent: epic-hiring-polish
covers: [E09-REQ-05, E09-REQ-06, E09-REQ-26, E09-REQ-27]
okrs: []
invariants: [INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md]
after: ["8.1"]
refined: true
hitl: false
risk: low
---

# Who moved them

## Description

The profile header says who last moved the candidate and when.

**Lane:** A. **Size:** S. **Data:** No. **Personal data:** No (staff names already shown in history).
**Screens:** Profile header and stage strip.

## Requirements

- **E09-REQ-05 — Who moved them:** The profile header shall show who made the latest stage change and when, as "moved by {name}, {time ago}".
- **E09-REQ-06 — Imports and applicants:** WHERE the latest stage entry has no staff actor, the hiring dashboard shall show "since {date}" without a name.
- **E09-REQ-26 — Access:** Every read and write in this epic shall go through the data access layer, recording events with ids, enums and counts only (INV-9).
- **E09-REQ-27 — Copy:** No UI copy shall name a vendor or a real person.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-header.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/stage-strip.tsx`
- `src/hiring/history.ts (latest stage entry read)`
- `tests/integration/history.test.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E09-REQ-05 | Moved by a staff user yesterday | "moved by {name}, 1 day ago" | e2e |
| E09-REQ-06 | Imported application | "since {date}", no name | Integration |

Verify: On the preview on an iPhone, move a candidate and see "moved by {your name}, just now" beside the stage.

### Safari and iPhone check (person, on the preview)

On the preview on an iPhone, move a candidate and see "moved by {your name}, just now" beside the stage.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, section Requirements
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Waits on Epic 8 story 1, which also edits profile-header.tsx.
