---
type: epic
title: "Hiring polish"
parent: initiative-hiring-dashboard
covers: [CAP-12]
okrs: [OKR-1, OKR-2]
invariants: [INV-5, INV-9]
sources: [_bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, _bmad-output/research-bamboohr-structure/ats-comparison.md]
companions: [_bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/arch-epic-hiring-polish/arch-epic-hiring-polish.md, docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md]
after: [epic-ux-overhaul]
refined: true
risk: medium
---

# Hiring polish

## Description

Small borrowings from commercial hiring tools, chosen in the [BambooHR structure research](../../../research-bamboohr-structure/research-bamboohr-structure.md) (recommendations 2 and 3):

- new candidates are marked until someone opens them;
- the profile says who moved a candidate and when;
- a move or rating can carry a one-line note;
- a message waits 5 minutes before it goes, so it can be cancelled;
- a bounced message shows as bounced;
- a stage change suggests its template and never sends it.

## Outcome

Fewer slips with candidates: nobody sits unseen, a wrong decline can be stopped, a bad address is noticed, and the right message is one tap away after a move.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Applicants acknowledged within 1 business day | per PRD | 90% | 100% | 100% within 1 hour | email log at each hire's close | 1, 5 |
| OKR-2 | Applicants told the decision within 5 business days | per PRD | 90% | 100% | 100% within 2 business days | email log at each hire's close | 4, 5, 6 |

## Invariants

- **INV-5 — Nobody left hanging:** a held or bounced message does not count as contact until it is Sent (or Delivered).
- **INV-9 — Every access recorded.**

Epic-wide rules:

- Nothing sends because of a stage change (hiring manager, 2026-12-15).
- The "Never" list holds: no scoring, no AI ranking, and the rating never orders work.
- Replies still go to the sender's own inbox (E05 D2 stands).

## Requirements

- **E09-REQ-01 (OKR-1) — Not opened marker:** The role page's candidate list shall mark an application "Not opened" until a staff user first opens its profile.
- **E09-REQ-02 — First opened recorded:** WHEN a staff user first opens an application's profile, the hiring dashboard shall record that time and user once.
- **E09-REQ-03 — Home count:** The roles home shall show "N not opened" for each role with unopened applications.
- **E09-REQ-04 — Link holders don't count:** The hiring dashboard shall not count a share-link or applicant-page view as opening.
- **E09-REQ-05 — Who moved them:** The profile header shall show who made the latest stage change and when, as "moved by {name}, {time ago}".
- **E09-REQ-06 — Imports and applicants:** WHERE the latest stage entry has no staff actor, the hiring dashboard shall show "since {date}" without a name.
- **E09-REQ-07 — Note on a move:** The Move dialog shall offer an optional note of up to 300 characters, saved on the stage-change history entry.
- **E09-REQ-08 — Note on a rating:** WHEN a user changes the rating, the hiring dashboard shall offer an optional note of up to 300 characters, saved on the rating history entry.
- **E09-REQ-09 — Shown on the timeline:** The activity timeline shall show a move's or rating's note under that entry.
- **E09-REQ-10 — Optional stays optional:** The hiring dashboard shall never require a note for a forward move (Epic 7 story 14 unchanged).
- **E09-REQ-11 — Undo window:** WHEN a user sends a message, the hiring dashboard shall hold it as Scheduled for 5 minutes before handing it to the email service.
- **E09-REQ-12 — Cancel:** WHILE a message is Scheduled, the hiring dashboard shall let its sender or a user with message.send cancel it; it becomes Cancelled and is never sent.
- **E09-REQ-13 — Send now:** WHILE a message is Scheduled, the hiring dashboard shall offer Send now, which sends it at once.
- **E09-REQ-14 (OKR-2) — Counts only when sent:** The hiring dashboard shall count a message for the 14-day flag and decision readouts only once it is Sent.
- **E09-REQ-15 — System messages:** The hiring dashboard shall send acknowledgments, welcome reminders and other system messages without a hold.
- **E09-REQ-16 — Batch too:** The decision batch shall hold each of its messages the same way, with one Cancel all for the batch while held.
- **E09-REQ-17 — Held send survives:** IF the worker restarts during the hold, THEN the hiring dashboard shall still send the message after the hold, exactly once.
- **E09-REQ-18 — Delivery events:** The hiring dashboard shall accept the email service's signed delivery events at an internal webhook and refuse unsigned or wrongly signed ones.
- **E09-REQ-19 — Delivered and bounced:** The hiring dashboard shall record a Sent message's delivery as Delivered, Bounced or Complained, with its time.
- **E09-REQ-20 (OKR-1) — Shown on the profile:** The profile's messages shall show Delivered, or "Bounced: check the address".
- **E09-REQ-21 — Needs you:** WHEN a message to an open application bounces, the hiring dashboard shall add the Needs-you reason "Message bounced".
- **E09-REQ-22 — Store no extras:** The hiring dashboard shall store from a delivery event only the message id, the event kind and its time.
- **E09-REQ-23 — Suggested template per stage:** Role setup shall let each stage name one suggested message template, or none.
- **E09-REQ-24 (OKR-2) — Suggest after a move:** WHEN a user moves an application to a stage with a suggested template, the hiring dashboard shall offer "Send {template name}?" with Not now.
- **E09-REQ-25 — Never automatic:** The hiring dashboard shall send nothing because of a stage change; the send dialog opens filled in and a person sends.
- **E09-REQ-26 — Access:** Every read and write in this epic shall go through the data access layer, recording events with ids, enums and counts only (INV-9).
- **E09-REQ-27 — Copy:** No UI copy shall name a vendor or a real person.

## Story Coverage Matrix

| Story | Slice | Size | Requirements | Invariants | OKRs | Migration | Personal data |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **1** (Lane B) | Not yet opened | S | E09-REQ-01, 02, 03, 04, 26, 27 | INV-9 | OKR-1 | Yes | No |
| **2** (Lane A) | Who moved them | S | E09-REQ-05, 06, 26, 27 | INV-9 | — | No | No (staff names already shown in history) |
| **3** (Lane A) | A note on a move or rating | S | E09-REQ-07, 08, 09, 10, 26, 27 | INV-9 | — | No (history already has a reason column) | Low |
| **4** (Lane C) | Undo window on messages | M | E09-REQ-11, 12, 13, 14, 15, 16, 17, 26, 27 | INV-5, INV-9 | OKR-2 | Yes | No new data |
| **5** (Lane C) | Delivery detail | M | E09-REQ-18, 19, 20, 21, 22, 26, 27 | INV-5, INV-9 | OKR-1, OKR-2 | Yes | Low |
| **6** (Lane D) | Suggest the message for the stage | M | E09-REQ-23, 24, 25, 26, 27 | INV-9 | OKR-2 | No (an optional key in the setup definition) | No |

## Lanes for parallel building

Epic 9 starts after Epic 7 and runs alongside Epic 8. Lane B can start at once. Lanes A and C wait on the Epic 8 stories that share their files.

| Lane | Stories, in order | Files the lane owns |
| --- | --- | --- |
| **B — lists** | 1 | `candidate-list.tsx` (marker), `app/(staff)/roles/page.tsx` (count), `src/access/candidates.ts` (first open) |
| **A — profile** (after Epic 8 story 1) | 2 → 3 | `profile-header.tsx`, `stage-strip.tsx`, `move-menu.tsx` (note field), `rating-control.tsx`, `history-card.tsx`, `src/hiring/history.ts`, `src/hiring/moves.ts` and `src/access/moves.ts` (note) |
| **C — messages** (after Epic 8 story 7) | 4 → 5 | `src/comms/*`, `src/access/messages.ts`, `messages-card.tsx`, `decisions/**`, the new `app/internal/email-events/route.ts` |
| **D — setup** (after 3 and 4) | 6 | `src/hiring/setup-definition.ts`, `app/(staff)/roles/[roleId]/setup/**`, plus the small hooks in `move-menu.tsx` and `messages-card.tsx` |

**Migrations:** stories 1, 4 and 5 add one each. A migration takes the next free number when it merges.

## Done when

- On the preview on an iPhone:
  - a fresh application shows "Not opened" until it is opened;
  - the header reads "moved by {name}, …";
  - a move carries a note onto the timeline;
  - a sent decline can be cancelled within 5 minutes and never arrives;
  - a message to a bad address shows "Bounced" and a Needs-you reason;
  - moving to a stage with a suggested template offers it, and nothing sends without a tap.
- `npm test`, typecheck, lint and the full e2e suite pass. Each story has a dated Safari and iPhone check.

## Boundaries

- **Non-goal:** automatic sending, scheduled send at chosen times, capturing replies in the app, job boards, talent pools and reports. All of these were declined or deferred in the research.
- **Touch point:** E05 send-and-record and the decision batch (owner: epic-candidate-messages); story 4 changes the send path.
- **Touch point:** Needs you (owner: epic-ux-overhaul); stories 5 and 1 add a reason and a marker.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, Epic map E09
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, Recommendations A; _bmad-output/research-bamboohr-structure/ats-comparison.md, Candidate stories
- design — docs/brand/DESIGN.md; _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md §12

## Notes

- Decision: 2026-12-15 (hiring manager): stage-change emails are suggested, never sent automatically. Candidate replies stay with the sender (E05 D2).
- Decision: 2026-12-15 (Sofia): there is no epic PRD. The research, the parent PRD and the hiring manager's decisions settle the behaviour, and each story is small. Requirements are written here directly.
- Decision: 2026-12-15 (Sofia): research QW-7 (the Hired step) moved to Epic 8 story 1. QW-8 (role summary beside the apply form) stays with the UX review's §12.4 follow-ups.
- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E09-OQ-1 — "Not opened" is one shared marker.
- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E09-OQ-2 — a 5-minute undo window on every message a person sends; system messages go at once.
- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E09-OQ-3 — the person step for story 5 is approved.
- Decision: 2026-12-15: story 4's release mechanism is in Winston's [arch-epic](arch-epic-hiring-polish/arch-epic-hiring-polish.md) (AD-E9-1 to AD-E9-4): a one-minute tick that also runs the 15-minute text sweep.
- Checks owed (2026-12-16): all 6 stories (9.1 to 9.6) are merged and marked built. Every one still owes its dated Safari and iPhone check (see the [Safari and iPhone checklist](../../../../docs/checklists/safari-iphone-checks.md)). The 9.5 check needs the email webhook and `EMAIL_WEBHOOK_SECRET` in place first. The hiring manager skipped these for now; each story is marked done once its check is recorded.
