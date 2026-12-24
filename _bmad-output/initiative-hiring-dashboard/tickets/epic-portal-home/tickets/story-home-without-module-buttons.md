# Story 19.26: Home without the module buttons

The hiring manager, 2026-12-24: "does it make sense to ahve the four quick buttons ont eh home page when you ahve them on the left side of the desktop and on the bottom of mobile?" HQ advised removing them. "Remove the four buttons."

## What changes

- The module tiles (Hiring, Onboarding, Receipts, Communications) leave Home, on every screen size and for everyone. Nothing takes their place.
- Home is then, in order: greeting and date, notice, Getting started, buttons an admin added (if any), "Needs you today", receipts and spending, Guides and other links.
- Buttons an admin adds in Settings, Home page stay as they are, in the same tile look. With none, nothing is drawn there and no gap is left.
- Two of the tiles held facts:
  - New applicants: already in "Needs you today". Check it for a hiring manager and an interviewer.
  - Late onboarding tasks: people who manage onboarding must still learn of them on Home. Check whether "Needs you today" shows every late task that the tile counted ("1 task late"). If it does, nothing to add. If not, add one row, "1 onboarding task is late" or "3 onboarding tasks are late", linking to New hires, from the count the tile used, and only for those who manage onboarding. The number in the menu must then still match the list.
  - Open roles: left out. It is one press away.
- When there is nothing at all for someone, Home says so in one plain line, in the words and look the app already uses for an empty "Needs you today". One such line, never two, and none beside a list that has rows. This includes someone with only their own receipts.

## Also

- Remove what nothing uses any more: `Tile`, the count lines, `HomeListSkeleton` if unused, and any read made only for a tile. The New hires read (`listNewHires`) goes from Home unless the late row needs it; then use the lightest count there is, with the same access check.
- "Needs you today" moves up. Nothing already on screen may jump as the reads arrive (story 19.2).
- Getting started, the walkthrough and the welcome email: change any words or pictures that point to buttons on Home.
- No migration and no new permission.

## Checked by

- Integration: the late row (if added) for an admin, someone who manages onboarding, someone who only views it, and someone without it.
- e2e: `needs-you`, `receipts`, `staff-access` and any other spec that uses the tiles go through the menu instead; Home for an admin, an interviewer, and someone with only receipts; with and without an admin's button; the empty line.
- Pictures: Home for an admin with things to do, for someone with nothing to do, laptop and phone, light; the admin one in dark too.
