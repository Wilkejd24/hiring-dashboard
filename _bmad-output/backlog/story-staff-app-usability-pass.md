---
id: 0
type: story
title: "Staff app usability pass"
okrs: []
invariants: []
context:
  - "docs/brand/DESIGN.md"
  - "app/globals.css"
  - "app/(staff)/roles/ui.tsx"
  - "app/(staff)/roles/[roleId]/setup/stage-editor.tsx"
after: []
refined: true
hitl: false
risk: low
---

# Staff app usability pass

## Description

The hiring manager finds parts of the staff app cumbersome: stages can only be reordered one step at a time with arrow buttons, and buttons and links give no sign that they can be clicked. This story fixes the known items and any others an audit turns up. Source: the hiring manager, 2026-12-14, in the story 6.4 session.

## Requirements

- **REQ-01 — Drag to reorder stages:** WHEN the hiring manager drags a stage in the stage editor, the stage editor shall move it to the drop position.
- **REQ-02 — Keyboard reorder kept:** The stage editor shall keep a keyboard way to move a stage up or down.
- **REQ-03 — Clickable looks clickable:** WHEN a pointer rests on an enabled button or link in the staff app, the staff app shall show a pointer cursor.
- **REQ-04 — Hover feedback:** WHEN a pointer rests on an enabled button or link, the staff app shall change that control's appearance.
- **REQ-05 — Focus visible:** WHEN a button or link has keyboard focus, the staff app shall show a visible focus ring.
- Verify: Playwright checks the stage order after a drag and after keyboard moves; a style check finds a pointer cursor and a hover change on each shared button style.

## References

- design — docs/brand/DESIGN.md, "App typography (staff app)"

## Notes

- Evidence: the shared button styles in `app/(staff)/roles/ui.tsx` have no hover state and no pointer cursor, and Tailwind v4 sets buttons to the default cursor. The stage editor (`stage-editor.tsx`) reorders with ↑ and ↓ buttons only. A global `:focus-visible` ring (3px Espresso, 2px offset) already exists in `app/globals.css`; REQ-05 keeps it and checks no control removes it.
- Placement: kept in the backlog. The work spans the whole staff app rather than one epic, and the ticket tool supports a backlog leaf with its plan beside it.

## Decisions

Recorded 2026-12-14 from the hiring manager (via BMad HQ):

- **No UX audit first.** Build REQ-01..05 now; further items get collected as the hiring manager meets them.
- **Hover look:** the builder chooses it within `docs/brand/DESIGN.md`, consistent across the shared button and link styles, and records it in DESIGN.md (a short "Interactive states" note) so later stories follow it. Ask BMad HQ only if DESIGN.md conflicts with itself.
- **Drag and drop:** the builder picks the approach (library or native). It must work in Safari, with mouse and touch, and keep the keyboard up/down. Saving a dragged order uses the existing reorder path (`saveStagesAction`) with its audit and setup-version behaviour unchanged.
- **Scope approved:** no approval round-trip before building.
- **No migration expected.**
