# Story 19.19: Start the walkthrough over

Hiring manager, 2026-12-24: "I'd love a way to trigger a walkthrough after i've already gone through it so i can experience it again".

- On the Getting started page (in the menu under one's name), below the steps: a quiet button, "Start over", with one line beside it. There once the person has done, skipped, hidden or answered anything.
- It forgets that person's own progress: steps done or skipped, the hidden card, "You're all set" and the answer to the Receipts offer. Then it opens Home with the card at the first step.
- For everyone who can sign in. The person comes from the session, never the request. No confirmation: nothing is lost but the ticks, and pressing it twice is harmless.
- Real receipts, trips and hand-ins are never touched, nor anyone else's progress. No migration and no log entry.
- A module added later (19.15 to 19.18) keeps its progress in the same table, so it starts over with the rest.

Built in `app/(staff)/getting-started/` (`startOverAction`) and `src/access/getting-started.ts` (`clearProgress`). Pictures: `../../../ux-walkthrough-2026-12/built-start-over-phone.jpg` and `built-start-over-laptop.jpg`.
