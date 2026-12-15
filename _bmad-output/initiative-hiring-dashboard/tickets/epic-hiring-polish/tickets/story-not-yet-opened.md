---
id: 1
type: story
title: "Not yet opened"
parent: epic-hiring-polish
covers: [E09-REQ-01, E09-REQ-02, E09-REQ-03, E09-REQ-04, E09-REQ-26, E09-REQ-27]
okrs: [OKR-1]
invariants: [INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md]
after: ["epic-ux-overhaul"]
refined: true
hitl: false
risk: low
---

# Not yet opened

## Description

New applications show "Not opened" on the role list and a count on the roles home until someone on staff opens them.

**Lane:** B. **Size:** S. **Data:** Yes: `application.first_opened_at`, `application.first_opened_by`. **Personal data:** No.
**Screens:** Role page candidate list; roles home.

## Requirements

- **E09-REQ-01 (OKR-1) — Not opened marker:** The role page's candidate list shall mark an application "Not opened" until a staff user first opens its profile.
- **E09-REQ-02 — First opened recorded:** WHEN a staff user first opens an application's profile, the hiring dashboard shall record that time and user once.
- **E09-REQ-03 — Home count:** The roles home shall show "N not opened" for each role with unopened applications.
- **E09-REQ-04 — Link holders don't count:** The hiring dashboard shall not count a share-link or applicant-page view as opening.
- **E09-REQ-26 — Access:** Every read and write in this epic shall go through the data access layer, recording events with ids, enums and counts only (INV-9).
- **E09-REQ-27 — Copy:** No UI copy shall name a vendor or a real person.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_first_opened.sql (new)`
- `src/hiring/schema.ts (two columns)`
- `src/access/candidates.ts (record first open)`
- `app/(staff)/roles/[roleId]/candidate-list.tsx (marker)`
- `app/(staff)/roles/page.tsx (count)`
- `tests/integration/first-opened.test.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E09-REQ-01 | New application | "Not opened" on the list | Integration |
| E09-REQ-02 | Two users open it | First open kept, once | Integration |
| E09-REQ-04 | Share-link view | Still Not opened | Integration |

Verify: On the preview, apply to a test role from your phone, see "Not opened" on the role list, open the profile, and see the marker gone.

### Safari and iPhone check (person, on the preview)

On the preview, apply to a test role from your phone, see "Not opened" on the role list, open the profile, and see the marker gone.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, section Requirements
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E09-OQ-1 — one shared marker.
- It sits beside Epic 7's Needs-you "New" rule and does not change it.
