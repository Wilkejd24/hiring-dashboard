---
id: 11
type: story
title: "Profile follows the stage"
parent: epic-ux-overhaul
covers: [E07-REQ-27, E07-REQ-28, E07-REQ-29, E07-REQ-30, E07-REQ-31, E07-REQ-32, E07-REQ-33, E07-REQ-34, E07-REQ-115]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [9, 5]
refined: true
hitl: false
risk: medium
---

# Profile follows the stage

## Description

Early-stage profiles hide the Writeup, Committee and Background check until the candidate reaches those stages, and the header says what the candidate needs from you.

**Lane:** Lane A — candidate profile. **Data:** no data change (no migration, no new table or column).
**Screens:** Candidate profile Overview and header.
**Source:** UX overhaul review — Findings 1, 4; §5.4, §11.2 R3; slice 11; D7.

## Requirements

- **E07-REQ-27 — Writeup gate:** The Overview shall show the Writeup once the application has left the first stage of its own setup version, or when a writeup exists.
- **E07-REQ-28 — Committee gate:** The Overview shall show Committee once the application is in the last four stages of its setup version, or when feedback or a vote exists.
- **E07-REQ-29 — Check gate:** On a works-with-minors role, the Overview shall show Background check once the application is in the last two stages, or when a status is set.
- **E07-REQ-30 — Ended shows all:** WHILE an application has an outcome, the Overview shall show every section that holds data.
- **E07-REQ-31 — Show all sections:** WHEN a user turns on Show all sections in ⋯ More, the hiring dashboard shall show every section for every profile in that browser until turned off.
- **E07-REQ-32 — Needs-you line:** The profile header shall show the application's Needs-you reasons from story 7.5 with each reason's action.
- **E07-REQ-33 — Instant check badge:** WHEN a user changes the background-check status, the checklist badge shall update at once and show Saving… until the save returns.
- **E07-REQ-34 — Check badge failure:** IF the background-check save fails, THEN the checklist shall restore the previous status and badge and show the existing error box.
- **E07-REQ-115 — Stage strip:** The profile header shall show the stages of the application's setup version in order with the current one marked, and below 760px one line, "Stage <n> of <total> · <name>"; the strip shall not move anyone.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx (overview gating, needs-you line)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/writeup-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/committee-card.tsx (visibility only)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/safeguard-checklist-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/more-menu.tsx (Show all sections)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-27 | Candidate at Applied, no writeup | No Writeup on Overview | e2e |
| E07-REQ-28 | Candidate at Committee review (stage 3 of 6) | Committee shown | e2e |
| E07-REQ-31 | Turn on Show all sections, open an Applied candidate | Writeup, Committee shown | e2e |
| E07-REQ-34 | Save refused (ended application) | Status and badge restored, error shown | e2e |
| E07-REQ-32 | Candidate with a Recommended committee vote at Committee vote | Header line with Move to Consistory vote | e2e |
| E07-REQ-115 | Candidate at stage 3 of 6, laptop and 390px | Strip with stage 3 marked; phone line "Stage 3 of 6 · Committee review" | e2e |

Verify: On iPhone Safari, open an Applied candidate on a works-with-minors role: Overview shows only Resume, Answers and Notes, and the page is about one and a half screens. Open a candidate at Committee vote: Writeup, Committee and Background check appear. Change the background check to Cleared; the badge changes at once. Turn on Show all sections from ⋯ More, then open the Applied candidate again; every section is there.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open an Applied candidate on a works-with-minors role: Overview shows only Resume, Answers and Notes, and the page is about one and a half screens. Open a candidate at Committee vote: Writeup, Committee and Background check appear. Change the background check to Cleared; the badge changes at once. Turn on Show all sections from ⋯ More, then open the Applied candidate again; every section is there.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Findings 1, 4; §5.4, §11.2 R3; slice 11; D7)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Idea source: 2026-12-15 — Greenhouse and BambooHR show where a candidate is with a stage row or progress steps. Move stays the only way to change stage.

- Decision: 2026-12-15 (Sally) — stage gates count positions in the application's own setup version (first stage; last four; last two) so renamed or custom stages still work. On the default six stages this means Writeup from Interview, Committee from Committee review, Background check from Committee vote, matching review §5.4.
- Must not change: the hire gate on the background check stays on the server (`assertHireSafeguardsTx`).
