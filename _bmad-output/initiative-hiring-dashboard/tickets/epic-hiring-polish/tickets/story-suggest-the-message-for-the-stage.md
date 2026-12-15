---
id: 6
type: story
title: "Suggest the message for the stage"
parent: epic-hiring-polish
covers: [E09-REQ-23, E09-REQ-24, E09-REQ-25, E09-REQ-26, E09-REQ-27]
okrs: [OKR-2]
invariants: [INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md]
after: [3, 4]
refined: true
hitl: false
risk: low
---

# Suggest the message for the stage

## Description

Each stage can name a suggested template, and after a move the send dialog offers it filled in; nothing ever sends on its own.

**Lane:** D. **Size:** M. **Data:** No (an optional key in the setup definition). **Personal data:** No.
**Screens:** Role setup Stages step; Move dialog result.

## Requirements

- **E09-REQ-23 — Suggested template per stage:** Role setup shall let each stage name one suggested message template, or none.
- **E09-REQ-24 (OKR-2) — Suggest after a move:** WHEN a user moves an application to a stage with a suggested template, the hiring dashboard shall offer "Send {template name}?" with Not now.
- **E09-REQ-25 — Never automatic:** The hiring dashboard shall send nothing because of a stage change; the send dialog opens filled in and a person sends.
- **E09-REQ-26 — Access:** Every read and write in this epic shall go through the data access layer, recording events with ids, enums and counts only (INV-9).
- **E09-REQ-27 — Copy:** No UI copy shall name a vendor or a real person.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `src/hiring/setup-definition.ts (optional `suggestedTemplateId` per stage)`
- `app/(staff)/roles/[roleId]/setup/** (stage field)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx (offer after move)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx (open filled in)`
- `tests/integration/setup-definition.test.ts`
- `tests/e2e/messages.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E09-REQ-23 | Stage with a retired template | Suggestion dropped, setup still saves | Integration |
| E09-REQ-24 | Move to Interview | "Send Next step?" offered | e2e |
| E09-REQ-25 | Move, then Not now | No message recorded | Integration |

Verify: On the preview, set the Interview stage's template to Next step, move a test candidate to Interview, and see the send dialog offered filled in; press Not now and confirm nothing was sent.

### Safari and iPhone check (person, on the preview)

On the preview, set the Interview stage's template to Next step, move a test candidate to Interview, and see the send dialog offered filled in; press Not now and confirm nothing was sent.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, section Requirements
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager): suggest only, never auto-send.
