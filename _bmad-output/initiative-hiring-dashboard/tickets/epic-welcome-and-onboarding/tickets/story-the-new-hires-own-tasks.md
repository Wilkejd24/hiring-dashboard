---
id: 6
type: story
title: "The new hire's own tasks"
parent: epic-welcome-and-onboarding
covers: [E08-REQ-40, E08-REQ-41, E08-REQ-42, E08-REQ-43, E08-REQ-44, E08-REQ-45, E08-REQ-46, E08-REQ-54]
okrs: []
invariants: [INV-8, INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
after: [5]
refined: true
hitl: false
risk: high
---

# The new hire's own tasks

## Description

On the welcome page the new hire reads and acknowledges documents, uploads files, gives their address and emergency contact, and ticks simple tasks.

**Lane:** O. **Size:** M. **Data:** Yes: storage for the details form (typed jsonb on `onboarding_task` or its own table) and `acknowledged_at`. **Personal data:** **Yes, sensitive:** mailing address and an emergency contact's name and phone.
**Screens:** Welcome view task list and task screens; staff Onboarding section shows submissions.

## Requirements

- **E08-REQ-40 — Acknowledge:** WHEN the new hire opens a Read and acknowledge task, the hiring dashboard shall let them open the file and tick "I have read this". It shall record the time, and the task becomes Done.
- **E08-REQ-41 — Upload:** WHEN the new hire uploads a file to an Upload task, the hiring dashboard shall store it as a document of the application, with the document rules, and mark the task Done.
- **E08-REQ-42 — Details:** WHEN the new hire submits Give your details, the hiring dashboard shall store the D12 fields, mark the task Done, and let the new hire correct them until 30 days after the start date.
- **E08-REQ-43 — Only these fields:** The hiring dashboard shall ask for no personal data beyond the D12 fields.
- **E08-REQ-44 — Staff view:** The Onboarding section shall show the new hire's submissions to users with `onboarding.manage`. Interviewers shall see that a task is Done, not its details.
- **E08-REQ-45 — Just do it:** WHEN the new hire ticks a Just do it task, the hiring dashboard shall mark it Done.
- **E08-REQ-46 — Recorded:** The hiring dashboard shall record every new-hire submission in the history and the access log, with ids only, never the details (INV-9, AD-4).
- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).

## Invariants & Boundaries

- Binding invariants: `INV-8`, `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_new_hire_details.sql (new)`
- `src/hiring/new-hire-details.ts (new: seal and open, AD-E8-4)`
- `src/hiring/purge.ts (APPLICATION_ROWS: new tables, AD-E8-5)`
- `src/hiring/schema.ts`
- `src/hiring/onboarding.ts (submissions)`
- `src/access/applicant.ts (new-hire submissions)`
- `app/(apply)/my/welcome-tasks/** (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/onboarding-section.tsx (show submissions)`
- `src/records/candidate-export.ts (details)`
- `tests/integration/new-hire-tasks.test.ts (new)`
- `tests/e2e/onboarding.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-40 | Acknowledge the handbook | Task Done with time | Integration |
| E08-REQ-41 | Upload a PNG | Document on the application; task Done | Integration |
| E08-REQ-43 | Post an extra field | Ignored or refused; not stored | Integration |
| E08-REQ-44 | Interviewer views | Done shown; details hidden | Integration |
| E08-REQ-46 | Any submission | Access log has ids only, no address | Integration |

Verify: On the preview, as the test new hire on an iPhone, acknowledge the handbook, upload a photo and enter an emergency contact; as the hiring manager, see them on the profile.

### Safari and iPhone check (person, on the preview)

On the preview, as the test new hire on an iPhone, acknowledge the handbook, upload a photo and enter an emergency contact; as the hiring manager, see them on the profile.

## References

- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md
- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, sections Requirements, Data and Rules
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E08-OQ-2 — preferred name, mailing address and one emergency contact; nothing else (D12).
- Storage follows AD-E8-4 in the arch-epic: its own table, encrypted fields, never in logs, history, audit or search.
