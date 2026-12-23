# Story 20.2: Onboarding for staff

Look: `ux-portal-2026-12/staff.jpg` for the person page. Its menu is out of date: use the built portal menu, with Onboarding as a second module beside Hiring. Today all of this is one section on the candidate's profile (`onboarding-section.tsx`).

## Who sees it
Whoever reads the onboarding section today: hiring managers and admins, and interviewers for the hires they may see. Changing anything needs `onboarding.manage`, except ticking a task that is yours. Limited roles are honoured everywhere, counts included. The Staff level sees none of it (20.3 adds their own tasks).

## The module
- Home tile and menu entry "Onboarding", shown to people who can open it. The tile says how many people are starting and how many tasks are late.
- **New hires** (the module's first page): everyone hired with a start date whose onboarding is not cancelled, soonest start first. Each row: name, role, start date, tasks done, what is late, and one next step ("Start onboarding", "Send welcome", or the next task due). People more than 90 days past their start move to "Finished", as do those with every task done after their start date.
- **Checklists** and **Good to know**: links to the Settings pages that exist, for those who hold `onboarding.manage`. Do not move them. No Policies page.

## The person page
- Head: name, role, start date, buddy, a bar, "See <name>'s page" and "Send a note" (opens the existing message composer; nothing sends by itself). Before the welcome is sent, the main button is "Send welcome".
- Four phases from the due date against the start date: Before day one (before it), First day (on it), First week (1 to 7 days after), First 90 days (later). Each with its count; pressing one goes to that part. Phases are worked out, not stored: no migration.
- Tasks by phase, open ones first: title, due day in words, who has it, "Late" or "2 days", tick, and the existing edit, skip and add dialogs.
- "<Name>'s side": whether they have opened their page and when, their tasks done and left, details received (as shown today, sealed values never in the list).
- The change-start-date and cancel actions stay reachable.
- "A quick word" in the drawing belongs to 20.4: leave it out.

## The candidate's profile
The onboarding section becomes a short summary (start date, done count, late count) with a link to the person page, so there is one place to work. The Hired dialog and Needs you links lead to the person page. Old links and anchors keep working.

## Rules
- Reuse the existing reads, actions and dialogs through the access layer. One read per page where possible; the list must not run a query per person.
- "Opened their page" comes from data already recorded. If it isn't recorded, say so to HQ rather than adding tracking.
- Purged, archived and withdrawn people do not appear. Phone at 390 and 320px; WCAG 2.1 AA.

## Tests
Phase boundaries in church time; list order and Finished; limited role; interviewer who may tick only their own; Staff refused; cancelled and archived absent; the tile's counts match the list.
