# Story 19.14: Gentle motion between pages

Hiring manager: "I'd love to add subtle animations, right now changing pages on the site feels really abrupt." Shown three ways on a try-it page (`../../../ux-gentle-motion-2026-12/gentle-motion.html`); chosen: "Livelier".

Tried in the portal, "Livelier" was "too much, it's not soft enough" and didn't look like the try-it page: on full pages and with real waiting, the old page vanished at once, the loading screen faded in and the page rose over it. Shown a recording of the real portal, before beside softer, they agreed to the softer one:

- Changing pages: the old page stays up until the new one is there, then dissolves into it in place. The menu and the bars dissolve to their new mark and color. This replaces 19.6's rule that the frame changes color at once.
- There is no loading screen between pages (story 19.12): the pressed entry takes its mark at once. Parts of Home that load later fade in.
- Dialogs, phone sheets, menus, saved messages and rows that open ease in by a few pixels, and leave as they came.
- Nobody waits: nothing runs longer than 260ms, the next page starts loading at the press, and a press while something dissolves counts.
- Off for anyone whose device asks for less motion. Staff portal only.
- No library and no migration. Times and easings have names in `globals.css`; DESIGN.md "Motion" says what each is for.
- As before: the full-screen document and receipt viewers close at once, and the small menus made of `details` do not ease.

Built in `app/(staff)/motion.tsx` and `app/globals.css`; checked by `tests/e2e/gentle-motion.spec.ts`.
