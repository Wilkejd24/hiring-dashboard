# Story 20.1: The new hire's page

Look: `ux-portal-2026-12/hire.jpg`. Today's page is `app/(apply)/my/welcome.tsx`; its details are edited in `welcome-editor.tsx` on the candidate's profile.

## The page, top to bottom
- **Header:** days to go ("6 days to go", "Tomorrow", "Today", then no countdown), "Welcome, <first name>!", role and start date in church time. The photo is `public/careers/conversation.webp`, already on the careers page.
- **A note for you:** short text and the staff member it is from. Not written: not shown.
- **Next for you:** the hire's open task with the earliest due date, as one card with one button, then "4 of 5 done". The other tasks are one tap away ("See all"). All done: say so warmly.
- **Your first day:** arrival, place and schedule, with "Add to my calendar" (an `.ics` download; reuse `src/comms/ics.ts`). Nothing private in the file beyond time, place and "First day at Christ Community Church".
- **People you'll meet:** a buddy and a supervisor, each optional, with name and what they are to the hire, and an email link. The person to ask for stays.
- **Good to know:** up to six short questions with answers, the same for every hire, opened in place. What to bring stays with the hire's own details.

## Staff side
- The welcome editor gains the note, who it is from, the buddy and the supervisor. Anyone active can be picked, Staff included, as for the first-day contact.
- Good to know is edited in Settings, Onboarding, by whoever holds `onboarding.manage`.
- "See their page" shows staff the page as the hire will see it, without using the hire's link.

## Rules
- Migration 0075, `when` 1800100000000. New text fields have length limits, are purged with the application, are in the export and never in logs or audit details.
- Links already sent keep working. Drafted answers, uploads and "I have read this" work as before.
- Works with none of the new fields filled in. Phone first, at 320px too; WCAG 2.1 AA.

## Tests
Countdown at the day boundaries in church time; which task is next; each section absent when empty; calendar file; an inactive buddy; a cancelled onboarding; staff preview refused without access; purge and export.
