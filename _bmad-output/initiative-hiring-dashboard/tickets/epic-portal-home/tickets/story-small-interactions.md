# Story 19.27: Small interactions

Hiring manager: "I think some of these micro interactions", with a reel of six menus. Shown a recording of the real portal, today beside new, on a phone and a laptop, and asked which they want: "Whatever you recommend". Recommended and built, as recorded:

- **The phone's +** grows into its sheet, and goes back into the button when the sheet closes. The menu under the name does the same, on a phone and a laptop.
- **Search** opens out of the top bar on a phone. Enter changes the page inside the portal instead of loading the whole portal again. The field keeps the words, and the results land under it.
- **Rows land one after the other** only in those: 8ms apart, all there within 260ms.

Not taken from the reel: the circle, the side drawer and the black curtain. They hide the menu behind a button, and the portal's menu is always in sight.

Decided on the way:

- Communications' Add stays as it was: its button is at the top and its sheet at the bottom, so a large block would cross the screen.
- Results come after Enter, not while typing.
- As soft as story 19.14: the same names and times. The sheet can be pressed and the field typed in from the first moment, focus and Escape work as before, less motion shows it at once, and a browser that can't do it opens as before. No library, no migration.
- A search is recorded as before, once each time someone searches. Going back to earlier results no longer searches again, so it adds no second line.
- Unsaved work is asked about before a search leaves the page, as before a link. Code that changes the page asks through `mayLeave` (`app/(staff)/leaving.ts`); the app's own Back button does too.
- Back returns to the place in the results; `app/ui/page-top.tsx` waits for the page to be long enough, on every page.

Built in `app/(staff)/grow.ts`, `app/(staff)/header-search.tsx` and `app/globals.css`; checked by `tests/e2e/small-interactions.spec.ts` and `tests/e2e/unsaved-work.spec.ts`.

Later: story 19.30 took out the growing shape, the rows landing one by one and `grow.ts`, because they were not smooth on a phone.
