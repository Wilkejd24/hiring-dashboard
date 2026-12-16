---
id: 2
type: story
title: "Reschedule and cancel"
parent: epic-interview-scheduling
covers: [E14-REQ-10, E14-REQ-11, E14-REQ-12, E14-REQ-13, E14-REQ-14]
okrs: []
invariants: [INV-1, INV-5, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, docs/brand/DESIGN.md]
after: [1]
refined: false
hitl: false
risk: medium
---

# Reschedule and cancel

## Description

The hiring manager changes or cancels a Scheduled interview from its card. Every calendar updates the same event, because the `.ics` keeps its UID and raises its SEQUENCE. People taken off the invite get a cancellation; people added get the invite. An interview is never cancelled on its own, even when the application gets an outcome.

**Data:** none (no migration; story 1 made the cancel columns). **Size:** M. **After:** story 1. Can run beside story 3.
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 2, D14-2, D14-6; [research](../research-interview-scheduling.md) §3 (RFC 5546 REQUEST and CANCEL).

## Requirements

- **E14-REQ-10**
  - The Interviews card shall show "Change" and "Cancel interview" on a Scheduled, not yet ended interview to users with `message.send`.
  - Other users shall see no actions.
- **E14-REQ-11**
  - "Change" shall open story 1's schedule dialog in edit mode with the interview's current values.
  - WHEN the start, length, place kind or place changes, the server shall add 1 to `sequence`.
  - WHEN the start, length, place kind or place changes, the server shall send every remaining person a `method=REQUEST` invite with the new `sequence`.
  - WHEN the start or length changes, the candidate's email shall say "Your interview has moved".
  - The moved email shall show the old time struck through above the new one.
  - WHEN only the place changes, the candidate's email shall say "Your interview details changed".
  - The text version of a moved email shall write the old time as "Was: <old time>".
- **E14-REQ-12**
  - WHEN an interviewer or guest is removed, the server shall send that person a `method=CANCEL` email for the same UID with the raised `sequence`.
  - WHEN an interviewer or guest is added, the server shall send that person the story 1 invite with the current `sequence`.
  - WHEN only the title or note changes and "Let everyone know" is unchecked, the server shall save the change and send no email.
  - WHEN only the title or note changes and "Let everyone know" is checked, the server shall raise `sequence` and send everyone a `method=REQUEST` invite.
  - The scheduler shall stay on the interview and cannot be removed.
- **E14-REQ-13**
  - "Cancel interview" shall ask for an optional note to the candidate of at most 1,000 characters.
  - WHEN the user confirms, the server shall set `status` `cancelled`, `cancelled_at`, `cancelled_by` and `cancel_note`.
  - WHEN the user confirms, the server shall raise `sequence` and send everyone a `method=CANCEL` email.
  - The candidate's cancel email shall say "Your interview on <date> is cancelled", with the note.
  - The card shall show the interview as Cancelled with no actions.
- **E14-REQ-14**
  - WHILE a Scheduled interview has not started and its application has an outcome, the card shall show "Still scheduled · cancel?" linking to the cancel dialog.
  - The server shall not cancel or change an interview when an outcome is recorded, reopened or archived.
- **Sending rules (shared).**
  - Each candidate email is a message of kind `interview` through `queueSystemMessageTx`, as in story 1.
  - Each `.ics` lists only its recipient as `ATTENDEE` (story 1 builder).
  - A CANCEL file carries `METHOD:CANCEL` and `STATUS:CANCELLED`, the same UID and the raised `SEQUENCE`.
  - Two saves of the same interview at once run one after the other (row lock on `interview`), so `sequence` never repeats.
  - The server records `interview.changed` (fields changed as names, added and removed counts, emailed true/false) and `interview.cancelled` (ids only), plus `interview.invites_sent` counts.

## Invariants & Boundaries

- INV-1 — shared by choice: update and cancel emails to guests carry no link and no applicant data beyond name and role.
- INV-5 — nobody left hanging: each candidate update or cancel email is an `interview` message and counts as contact.
- INV-8 — applicant sees own only: every file lists only its recipient.
- INV-9 — every access recorded: change and cancel audited, ids and counts only.
- Never cancelled automatically (D14-6). Nothing is emailed for a title or note change unless asked.
- Times offered interviews (story 4) are out of scope here.

### Files this story owns

- `src/hiring/interviews.ts` (change and cancel functions: append, don't restructure)
- `src/access/interviews.ts` (same)
- `src/comms/interview-emails.ts` (moved, details changed, cancelled and removed wording)
- `app/(staff)/roles/[roleId]/applications/[applicationId]/interviews-card.tsx` (Change, Cancel, outcome prompt), `cancel-interview-dialog.tsx` (new), `schedule-interview-dialog.tsx` (edit mode)
- `tests/integration/interviews-change.test.ts` (new), cases added to `tests/integration/ics.test.ts`, `tests/e2e/interviews.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-10 | Interviewer opens the card | No Change or Cancel | e2e |
| E14-REQ-11 move | Move 10:00 to 11:00 | `sequence` 1; candidate, staff and guest each get REQUEST, same UID, `SEQUENCE:1`; candidate HTML has the old time struck through | integration |
| E14-REQ-11 place | Change only the link | Subject/body "Your interview details changed"; `SEQUENCE:1` | integration |
| E14-REQ-12 remove | Remove the guest | Guest gets CANCEL, same UID, raised SEQUENCE; others get nothing if nothing else changed | integration |
| E14-REQ-12 add | Add a staff interviewer | They get REQUEST with current SEQUENCE; others get nothing | integration |
| E14-REQ-12 quiet | Change title, box unchecked | Saved; no email; `sequence` unchanged | integration |
| E14-REQ-12 loud | Change note, box checked | Everyone gets REQUEST; `sequence` +1 | integration |
| E14-REQ-13 | Cancel with a note | `status` cancelled; everyone gets `METHOD:CANCEL`, `STATUS:CANCELLED`, raised SEQUENCE; candidate email has the date and note | integration + e2e |
| .ics ATTENDEE | Any update or cancel file | Exactly one ATTENDEE, its recipient | unit |
| E14-REQ-14 | Decline the application with an upcoming interview | Interview stays Scheduled; card shows "Still scheduled · cancel?" | integration + e2e |
| INV-5 contact | Cancel email Sent | Counts as last contact | integration |
| Concurrency | Two Change saves at once | `sequence` values 1 and 2, never 1 twice | integration |
| Audit | Change and cancel | `interview.changed`, `interview.cancelled` with ids and counts; no address or text | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

## Notes

- Assumption: a remove-only or add-only change raises `sequence` once, but only the removed or added people are emailed. RFC 5546 allows a CANCEL to one attendee with a raised SEQUENCE.
- Assumption: moving the time also emails added and kept people a REQUEST, and removed people a CANCEL, in the same save.
