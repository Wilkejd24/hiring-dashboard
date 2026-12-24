# Story 19.10: Getting started, a walkthrough for staff

Hiring manager, 2026-12-24: "we need to build a new walkthrough for the app for new staff". Drawings shown the same day (`../../../ux-walkthrough-2026-12/`, pictures 1 to 3 and the laptop in 4). Asked whether people learn on a made-up receipt or on their first real one, they chose "Practice receipt".

For new hires and for present staff who are about to be invited. Starts when 19.7 (#297) is in main.

## What people get

- **A card on Home, "Getting started"**, under the greeting. It shows the next step with Start, how many are done, and Hide. On a laptop all steps are beside it; on a phone "See all steps" opens the list. It shows until every step is done or it is hidden. After the last step it says once "You're all set" and where the guides are.
- **A page with all the steps**, in any order, each to be done again at will. Always in the menu under one's name, also when the card is hidden.
- **The steps**, each shown only to someone who can use what it teaches, by the same permission and "open to" checks as the module itself, never by role name:
  1. Put the portal on your phone: iPhone and Android, and that there is no password. Marked done by the person.
  2. Add a receipt (practice).
  3. Log a trip (practice).
  4. Hand them in (practice).
  5. Ask Communications for something (practice). **Left out until the new request form (22.5) is in main**; it then uses that form.
- **Practice:** the real screens with a made-up receipt and trip. A dark bar says "Practice", "Nothing here is saved", the one thing to do now, how far along, and Stop. The control to use has a ring. At the end of a step: the next step, do it for real, or stop here.

## Each module, the first time it is opened

Hiring manager, 2026-12-24: "i think each module shoudl have a walkthrough the first time a staff member opens it." Drawn the same day (pictures 5 and 6), shown to them, no changes asked for.

- The first time a person opens a module they can use, its first page has an offer at the top: "New to Receipts?", one line on what they will do, Show me, Not now. It is part of the page, not a pop-up. Either answer ends it for good; the walkthrough stays in the list under one's name.
- Not offered to someone who already did that module's steps from Home: a step done in one place is done in both. The list is grouped by module.
- What each teaches, on the real screens with made-up people:
  - Receipts: add a receipt, log a trip, hand in.
  - Communications: ask for something (with the new form, 22.5).
  - Hiring: see who is waiting, rate an applicant, move them on. Someone who may only read and add notes gets steps for that instead.
  - Onboarding: open a new hire, tick off a task, send the welcome.
  - Finance, for those with finance access: open a hand-in, mark it paid back (after 21.7).
- Practice in Hiring and Onboarding never reads or writes an applicant, a vote or a log entry about one, and sends no message.
- Order, agreed 2026-12-24 ("Home and Receipts first"): this story is Home, the phone step, the practice bar, the offer and Receipts. The other modules follow one by one, each in a story and PR of its own.

## Rules

- **Practice never reaches real data.** It lives only in the browser: no receipt, trip, hand-in, file, reading by AI, place search or email. The camera does not open; the picture is one of ours. The only thing written is that the step was done.
- **The real screens, not copies.** Practice draws the app's own components (check form, trip form, hand in, list) with made-up data. What they save, look up or navigate with is handed to them from outside, so practice can give harmless ones. A component that is given none keeps doing what it does today. A screen that changes then changes in practice too.
- Leaving through the menu ends practice; nothing is lost and nothing asks. Reloading starts that step again.
- Each person's progress is their own, kept with their account so phone and laptop agree. One small table: person, step, when done; and when the card was hidden. Read with Home, no extra waiting.
- A new step is one entry in one list: name, line, the check for who sees it, its page. A step added later shows the card again only to people who did not hide it.
- Works by keyboard and screen reader: the instruction is read out when it changes, focus goes to it, "Practice" is said and not only shown. The ring does not pulse; nothing moves with reduced motion. Nothing covers the control in use. Tap targets 44px.
- Made-up names and places only.
- No email to staff.

## Tests

- Unit: which steps each permission and "open to" setting gives, with Home only, with finance access, and with nothing.
- Database: one's own progress only; hiding; a step twice is one row.
- Browser, phone and laptop: do every step; stop and carry on; hide and find again; axe on each screen. Count receipts, trips, hand-ins and files before and after: no change, and no request to their upload, read, lookup or save addresses. Spending and Finance show nothing of it (HQ, 2026-12-24).
- Migration 0082 is reserved for the progress table (HQ, 2026-12-24). If another lands first, regenerate on top of it.

## To check on real phones before staff are invited

- iPhone: whether an icon opened as a web app stays signed out after the emailed link opens in Safari. The drawing tells people to turn "Open as Web App" off for that reason; not yet confirmed. Also the exact words of the Share menu.
- How long it takes a new person. The card says "about 5 minutes" only if that holds.

## As built (2026-12-24)

- Steps: `app/(staff)/getting-started/steps.ts`, one entry each. Progress: table `getting_started` (migration 0082), read and written in `src/access/getting-started.ts`; the person comes from the session, and it writes no log entry.
- Practice: `app/(staff)/receipts/practice/`. The check form, trip form, hand in, list and add dialog take an optional `practice`; without it they do what they did. A new action in one of them needs its harmless answer there; the browser test fails on any request that is not the note that a step was done.
- The ring follows `data-guide` on the real controls.
- Skip on the phone step passes over it on the card but does not tick it. The offer is not shown to someone who did any step of Receipts.
- The card does not say how many minutes it takes: not timed yet.
- Practice shows a made-up chart of accounts and a made-up rate of $0.70 a mile, not the church's own.

## Beside it

A new hire's checklist can hold a line "Getting started in the portal", ticked by whoever owns it. A hire's checklist is not joined to their staff account, so it does not tick itself. Mentioned to the hiring manager, not yet drawn or decided; not part of this story's first PR.
