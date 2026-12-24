# Story 19.14: Gentle motion between pages

Hiring manager: "I'd love to add subtle animations, right now changing pages on the site feels really abrupt." Shown three ways on a try-it page (`../../../ux-gentle-motion-2026-12/gentle-motion.html`); chosen: "Livelier".

- Changing pages: the menu and top bar stay still, the page's blocks fade in and rise 10px, 20ms apart. Moving to another module eases the frame's color and the mark in the menu. This replaces 19.6's rule that the frame changes color at once.
- A loading screen fades away over the page that takes its place, and has the page's shape. Parts that load later just appear.
- Dialogs, phone sheets, menus, saved messages and rows that open ease in, and leave as they came.
- Nobody waits: nothing runs longer than 200ms, the next page starts loading at the press, and a press while something moves counts.
- Off for anyone whose device asks for less motion. Staff portal only.
- No library and no migration. Times and easings have names in `globals.css`; DESIGN.md "Motion" says what each is for.
- As before: the full-screen document and receipt viewers open and close at once, and so do the small menus made of `details`.

Built in `app/(staff)/motion.tsx` and `app/globals.css`; checked by `tests/e2e/gentle-motion.spec.ts`.
