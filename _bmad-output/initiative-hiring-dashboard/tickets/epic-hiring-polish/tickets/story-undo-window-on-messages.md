---
id: 4
type: story
title: "Undo window on messages"
parent: epic-hiring-polish
covers: [E09-REQ-11, E09-REQ-12, E09-REQ-13, E09-REQ-14, E09-REQ-15, E09-REQ-16, E09-REQ-17, E09-REQ-26, E09-REQ-27]
okrs: [OKR-2]
invariants: [INV-5, INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/arch-epic-hiring-polish/arch-epic-hiring-polish.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md]
after: ["8.7"]
refined: true
hitl: false
risk: high
---

# Undo window on messages

## Description

A message a person sends waits 5 minutes with Cancel and Send now, so a decline sent to the wrong person can be stopped.

**Lane:** C. **Size:** M. **Data:** Yes: `message_status` gains `scheduled` and `cancelled`; `message.send_after`. **Personal data:** No new data.
**Screens:** Profile messages; send dialog result; decision batch.

## Requirements

- **E09-REQ-11 — Undo window:** WHEN a user sends a message, the hiring dashboard shall hold it as Scheduled for 5 minutes before handing it to the email service.
- **E09-REQ-12 — Cancel:** WHILE a message is Scheduled, the hiring dashboard shall let its sender or a user with message.send cancel it; it becomes Cancelled and is never sent.
- **E09-REQ-13 — Send now:** WHILE a message is Scheduled, the hiring dashboard shall offer Send now, which sends it at once.
- **E09-REQ-14 (OKR-2) — Counts only when sent:** The hiring dashboard shall count a message for the 14-day flag and decision readouts only once it is Sent.
- **E09-REQ-15 — System messages:** The hiring dashboard shall send acknowledgments, welcome reminders and other system messages without a hold.
- **E09-REQ-16 — Batch too:** The decision batch shall hold each of its messages the same way, with one Cancel all for the batch while held.
- **E09-REQ-17 — Held send survives:** IF the worker restarts during the hold, THEN the hiring dashboard shall still send the message after the hold, exactly once.
- **E09-REQ-26 — Access:** Every read and write in this epic shall go through the data access layer, recording events with ids, enums and counts only (INV-9).
- **E09-REQ-27 — Copy:** No UI copy shall name a vendor or a real person.

## Invariants & Boundaries

- Binding invariants: `INV-5`, `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_message_hold.sql (new)`
- `src/comms/schema.ts`
- `src/comms/model.ts`
- `src/comms/messages.ts (hold and release)`
- `src/access/messages.ts`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx (Scheduled, Cancel, Send now)`
- `app/(staff)/roles/[roleId]/decisions/** (Cancel all)`
- `worker.ts` and `wrangler.jsonc` (one-minute tick, AD-E9-1)
- `app/internal/message-release/route.ts (new, job token)`
- `tests/integration/message-hold.test.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E09-REQ-11 | Send | Scheduled; nothing at the email service | Integration |
| E09-REQ-12 | Cancel within 5 minutes | Cancelled; never sent | Integration |
| E09-REQ-14 | Scheduled decline | Not yet counted as told | Integration |
| E09-REQ-17 | Release runs twice | Sent once | Integration |

Verify: On the preview, send yourself a decline from a test profile, press Cancel within a minute, and confirm no email arrives; send another and let it go.

### Safari and iPhone check (person, on the preview)

On the preview, send yourself a decline from a test profile, press Cancel within a minute, and confirm no email arrives; send another and let it go.

## References

- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/arch-epic-hiring-polish/arch-epic-hiring-polish.md (AD-E9-1 to AD-E9-4)
- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, section Requirements
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E09-OQ-2 — 5 minutes, every message a person sends.
- Release mechanism: AD-E9-1 to AD-E9-4 in the arch-epic (a one-minute tick; claim with a guarded update).
- Waits on Epic 8 story 7, which also edits src/comms.
