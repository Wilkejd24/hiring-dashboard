---
id: 0
type: story
title: "Staff app usability pass"
okrs: []
invariants: []
context: [docs/brand/DESIGN.md, app/(staff)/roles/ui.tsx, app/(staff)/roles/[roleId]/setup/stage-editor.tsx]
after: []
refined: false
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

- Evidence: the shared button styles in `app/(staff)/roles/ui.tsx` have no hover state and no pointer cursor, and Tailwind v4 sets buttons to the default cursor. The stage editor (`stage-editor.tsx`) reorders with ↑ and ↓ buttons only.
- Open question: whether to run a UX audit of the staff app first (Sally, the UX designer, in a fresh chat) so that "things like this" become a full list before the build, or build REQ-01..05 now and collect more items as the hiring manager meets them.
- Open question: how the hover change looks (e.g. a darker shade of the button colour); Sally or DESIGN.md settles it.
