# Story 19.29: Smooth motion

The hiring manager, after 19.27 went live: the motion currently isn't smooth.

Measured on the live version, in Chromium with the processor slowed 4 and 6 times, and in WebKit (the Linux build, not an iPhone). What was real:

- **The phone's search field** animated its height, padding and margin, so the whole page was laid out again in every frame. In WebKit every frame of it was late.
- **The growing shape** (`grow.ts`) animated a clip and a color, which are drawn again in every frame, together with many small animations of the rows.
- **Motion began in the slow frame** in which a page, a sheet or a picture joins the document, and skipped the time that frame took.
- Copying the old page was not it: 5 to 10 ms.

What changed:

- Only `opacity` and `transform` move. The + and the menu under the name come out of their button with a fade and a small scale, and go back to it. The growing shape and the rows landing one by one are gone.
- Motion waits until what it moves has been drawn (`app/(staff)/when-drawn.ts`). Everything can be pressed before that.
- The search field lies over the page instead of pushing it down. On the results page it has its own room.
- Rows that open have their height at once, and their words fade in.
- What lies below the window is left out of the picture of the old page.

The times and names are the same, less motion still shows everything at once, and pages open as fast as before. No library, no migration.

Checked by `tests/e2e/small-interactions.spec.ts`, which fails when anything but opacity or transform moves.
