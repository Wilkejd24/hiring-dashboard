---
id: 7
type: story
title: "Role menu and committee link tab"
parent: epic-ux-overhaul
covers: [E07-REQ-83, E07-REQ-84, E07-REQ-85, E07-REQ-86, E07-REQ-87]
okrs: [OKR-3]
invariants: [INV-1, INV-2, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [2]
refined: true
hitl: false
risk: medium
---

# Role menu and committee link tab

## Description

Rare role actions move into one ⋯ menu, and committee links get their own tab with a readable viewer list.

**Lane:** Lane B — lists, home and role page. **Data:** no data change (no migration, no new table or column).
**Screens:** Role header, new Committee link tab, decision batch page.
**Source:** UX overhaul review — §5.3, §6; slice 7.

## Requirements

- **E07-REQ-83 — Role menu:** The role header shall show a ⋯ menu with Change status…, Setup, Import candidates, Share with committee, Send decision messages and View public page, each shown only when it applies.
- **E07-REQ-84 — Tabs:** The role page shall show tabs Candidates, Committee link and Setup.
- **E07-REQ-85 (OKR-3) — Committee tab:** The Committee link tab shall hold the role's links with create, edit candidates and revoke, and the share-links card shall leave the Candidates tab.
- **E07-REQ-86 — Viewer list:** The Committee link tab shall list each viewer name once with open count, first open and last open.
- **E07-REQ-87 — Batch any time:** The decision batch page shall open for an Open or On hold role whenever any application needs a decision message.

## Invariants & Boundaries

- Binding invariants: `INV-1`, `INV-2`, `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/role-header.tsx`
- `app/(staff)/roles/[roleId]/status-menu.tsx`
- `app/(staff)/roles/[roleId]/share-links-card.tsx`
- `app/(staff)/roles/[roleId]/committee/page.tsx (new)`
- `app/(staff)/roles/[roleId]/decisions/page.tsx`
- `src/access/messages.ts (listDecisionRecipients role-state gate only)`
- `tests/e2e/share-link.spec.ts, decisions.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-86 | Tom opened 4 times | One row: Tom · 4 opens | e2e |
| E07-REQ-87 | Open role with 1 declined untold | Batch page lists 1 | Integration |
| E07-REQ-85 | Revoke a link | Link dead (INV-2) | e2e |

Verify: On iPhone Safari, open ⋯ on a role and check every item fits and opens its page; open the Committee link tab, create a link and copy it; the copy confirmation shows.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open ⋯ on a role and check every item fits and opens its page; open the Committee link tab, create a link and copy it; the copy confirmation shows.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (§5.3, §6; slice 7)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Must not change: share-link audit events, revoke and the name gate (INV-1, INV-2).
