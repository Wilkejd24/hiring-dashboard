# Story 19.14: Gentle motion between pages

Hiring manager, 2026-12-24: "I'd love to add subtle animations, rihgt now changing pages on the site feels really abrupt."

## Requirements
1. Changing pages in the staff portal feels smooth: the menu and top bar stay still, only the page's content eases in. Moving to another module eases the menu's color too, instead of a hard switch.
2. Loading screens hand over to the loaded page without a jump, and nothing on the page shifts.
3. The same quiet motion for what opens and closes: dialogs, sheets on the phone, the menu under the name, saved messages, and rows that open.
4. **Motion never makes anyone wait.** The next page starts loading at once, a press during an animation still counts, and nothing runs longer than about 200 ms. No bouncing, no sliding of whole pages on a laptop.
5. Off for anyone whose device asks for reduced motion.
6. Right in light and dark: no flash of the other one. Going back keeps the place on the page. Focus and screen readers work as today.
7. One small set of named times and easings in DESIGN.md and `globals.css`, used everywhere.
8. Staff portal only. Public job pages stay as they are.

## First, something to try
Motion can't be judged from a picture. Make one page the hiring manager can open and press, with made-up data and the portal's own look: today, a softer one and a slightly livelier one, on phone and laptop sizes. They choose; then build.

## Limits
What the browser and CSS already offer comes first (view transitions, `@starting-style`); no animation library. A browser without them simply changes the page as today. No migration. Speed round 4 (19.12) sets a limit on page script: stay within it. Build on main after 19.8 and 19.10.
