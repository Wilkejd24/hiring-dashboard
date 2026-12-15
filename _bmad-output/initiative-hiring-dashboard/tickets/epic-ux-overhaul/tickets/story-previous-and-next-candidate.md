---
id: 20
type: story
title: "Previous and next candidate"
parent: epic-ux-overhaul
covers: [E07-REQ-116, E07-REQ-117, E07-REQ-118]
okrs: [OKR-2]
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, docs/brand/DESIGN.md]
after: [8, 15]
refined: true
hitl: false
risk: low
---

# Previous and next candidate

## Description

The hiring manager steps through the candidates in a filtered list from the profile, without going back to the list each time. Reviewing the five people in Committee review becomes Next, Next, Next instead of five round trips.

**Lane:** Lane A — candidate profile, last in the lane. **Data:** no data change (no migration, no new table or column).
**Screens:** Candidate profile header (laptop and iPhone); the role page's link to a profile.
**Source:** UX overhaul review §12 (ideas from BambooHR and Greenhouse, 2026-12-15).

## Requirements

- **E07-REQ-116 (OKR-2) — Previous and next:** The profile header shall show "<n> of <total>" with Previous and Next, which open the neighbouring candidates in the role page list the user came from, with its sort and Showing filter.
- **E07-REQ-117 — List carried:** WHEN a user opens a profile from the role page, the hiring dashboard shall carry the list's sort and filter in the profile address, and without them use the role page's default order.
- **E07-REQ-118 — Tab kept:** WHEN a user selects Previous or Next, the hiring dashboard shall open the neighbour on the same profile tab, and on the first or last candidate shall disable that button.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- The neighbours come from the same list query the role page uses today, with the same permission checks; opening a neighbour is an ordinary profile view and is logged the same way.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work. The pager follows the user's own sort only.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-pager.tsx (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-header.tsx (pager slot only)`
- `app/(staff)/roles/[roleId]/candidate-list.tsx (profile link query only)`
- `tests/e2e/profile-pager.spec.ts (new)`

`candidate-list.tsx` belongs to lane B. This story changes only the profile link's query there, after lane B's story 15 has merged.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-116 | Role list filtered to Committee review (3 people), open the 2nd | Header "2 of 3"; Next opens the 3rd of that list | e2e |
| E07-REQ-117 | Open a profile by a bare address | Pager uses the role page's default order | e2e |
| E07-REQ-118 | On the Activity tab, press Next; then reach the last candidate | Neighbour opens on Activity; Next is disabled on the last | e2e |

Verify: On iPhone Safari, open the Committee review filter on a role, sort by Added, and open the second candidate: the header says 2 of N. Tap Next and Previous; each opens the neighbour from that same filtered list on the same tab, and the buttons are at least 44px and not hidden by the Safari toolbar. On the last candidate Next is greyed out. On a laptop in Safari, tab to Previous and Next with the keyboard; focus is visible.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open the Committee review filter on a role, sort by Added, and open the second candidate: the header says 2 of N. Tap Next and Previous; each opens the neighbour from that same filtered list on the same tab, and the buttons are at least 44px and not hidden by the Safari toolbar. On the last candidate Next is greyed out. On a laptop in Safari, tab to Previous and Next with the keyboard; focus is visible.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (§12)
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Idea source: 2026-12-15 — Greenhouse ("7 of 30 candidates" with arrows) and BambooHR ("2 of 99, Previous, Next"), shared by the hiring manager.
- Below 760px the pager sits in the header row next to the stage line, not in the bottom action bar, which keeps Move, Message and Note only (E07-REQ-18).
