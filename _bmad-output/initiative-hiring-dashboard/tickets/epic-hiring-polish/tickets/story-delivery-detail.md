---
id: 5
type: story
title: "Delivery detail"
parent: epic-hiring-polish
covers: [E09-REQ-18, E09-REQ-19, E09-REQ-20, E09-REQ-21, E09-REQ-22, E09-REQ-26, E09-REQ-27]
okrs: [OKR-1, OKR-2]
invariants: [INV-5, INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md]
after: [4]
refined: true
hitl: true
risk: medium
---

# Delivery detail

## Description

Each sent message shows whether it was delivered or bounced, and a bounce shows in Needs you.

**Lane:** C. **Size:** M. **Data:** Yes: `message.delivery` (Delivered, Bounced, Complained) and `delivery_at`. **Personal data:** Low: events carry the address; only id, kind and time are stored.
**Screens:** Profile messages; Needs you.

## Requirements

- **E09-REQ-18 — Delivery events:** The hiring dashboard shall accept the email service's signed delivery events at an internal webhook and refuse unsigned or wrongly signed ones.
- **E09-REQ-19 — Delivered and bounced:** The hiring dashboard shall record a Sent message's delivery as Delivered, Bounced or Complained, with its time.
- **E09-REQ-20 (OKR-1) — Shown on the profile:** The profile's messages shall show Delivered, or "Bounced: check the address".
- **E09-REQ-21 — Needs you:** WHEN a message to an open application bounces, the hiring dashboard shall add the Needs-you reason "Message bounced".
- **E09-REQ-22 — Store no extras:** The hiring dashboard shall store from a delivery event only the message id, the event kind and its time.
- **E09-REQ-26 — Access:** Every read and write in this epic shall go through the data access layer, recording events with ids, enums and counts only (INV-9).
- **E09-REQ-27 — Copy:** No UI copy shall name a vendor or a real person.

## Invariants & Boundaries

- Binding invariants: `INV-5`, `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_message_delivery.sql (new)`
- `src/comms/schema.ts`
- `src/comms/delivery.ts (new)`
- `app/internal/email-events/route.ts (new, signature check)`
- `src/hiring/needs-you.ts (bounce reason)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx (delivery label)`
- `tests/integration/email-events.test.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E09-REQ-18 | Unsigned event | 401; nothing stored | Integration |
| E09-REQ-19 | Bounced event | Message shows Bounced | Integration |
| E09-REQ-21 | Bounce on an open application | Needs-you reason | Integration |
| E09-REQ-22 | Any event | Only id, kind, time stored | Integration |

Verify: On the preview, send a test message to a known-bad address and see "Bounced: check the address" on the profile and in Needs you.

### Safari and iPhone check (person, on the preview)

On the preview, send a test message to a known-bad address and see "Bounced: check the address" on the profile and in Needs you.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, section Requirements
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Person step (hitl): in the email service's dashboard, add the webhook for the preview and production addresses and save its signing secret as a Worker secret.
- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E09-OQ-3 — the person step is approved.
