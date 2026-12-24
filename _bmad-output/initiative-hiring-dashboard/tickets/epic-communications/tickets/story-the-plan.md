# Story 22.1: The plan

Read the epic first. Code in `src/communications/` (`src/comms` is candidate email: leave it alone), `src/access/communications*.ts`, `app/(staff)/communications/`.

## Base
- Migration **0078** (`when` 1800400000000) makes every table the epic needs, so 22.2 and 22.3 need no other: settings (one row, open to), places, level rules, items, an item's places, their dates, design work with its brief, requests. An item can keep a Planning Center event id. People are referenced without cascade.
- `communications.view` for every active person, `communications.manage` for admins and by a switch on the person in Settings → Users, built like finance access. Everything through `withAccess`; the "Open to" rule on every page, action and read. People with manage access always get in when it is open to at least admins.
- Module tile and menu: This week, Calendar.

## The dates
Pure functions with their own tests: from an event date (or, for something ongoing with no event, a start day and a number of weeks), a level and today, give each place its days. Church time zone. Days already past are left out and the person is told what no longer fits. Changing the date or level offers new dates; days a person set by hand are kept, and the screen says which.

## Screens
- **Add** (one screen, phone first): what, date or "ongoing", level with a one-line explanation of each, who has it (the person adding). Save shows the filled-in places at once, ready to change.
- **This week**, the first screen: one block per place, in the order of the settings. Each shows its spots ("1 of 1", "3 of 2: one too many"), what is in them, who has each and its state. Previous and next week. Over the limit: per item "Move to another week" (weeks with room first) and "Take off". Nothing is moved by the app.
- **Calendar**: weeks down, places across, as `calendar.jpg`; on a phone a list by week. Late means its day is within 2 days, or past, and it is not ready. State in words, never colour alone.
- **Item**, as `item.jpg` without the Design card: where it is going, days, person, state (to do, ready); add, change or remove a place; edit or delete the item (asks first). Notes only people with manage access see. Someone without it sees the same page with nothing to change, no notes, no empty controls.
- **Settings → Communications**: open to; places (name, day, spots, order, in use); weeks per level.
- An empty plan says what to do next, not "no data".

## Tests
Every read and write refused: closed module, no manage access, signed out. The dates across a year change, daylight saving, an event tomorrow, an event on a Sunday or Friday (its own day is not a promotion day), leap day. Two people changing one item. Browser: add a level 1 event, see it in This week and Calendar, resolve a full stage spot, then as plain staff see it without controls. Phone and desktop pictures of each screen as `ux-comms-plan-2026-12/built-*.jpg`.
