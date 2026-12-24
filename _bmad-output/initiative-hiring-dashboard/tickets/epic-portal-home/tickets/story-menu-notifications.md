# Story 19.8: Notifications in the menu

Hiring manager, 2026-12-24: "You'll need to add notifications to this. Maybe even it shows notifications on the menu on the right side. For example, if I get a new request for communciations it should show on the requests tab that i ahve a notification."

Status: asked for. Starts after 19.6 and 19.7 are merged, since all three change the menu.

- A small number at the right end of a menu entry: how many things there wait for this person. No number when there is nothing. More than 99 shows "99+".
- A module's own entry shows the sum of its pages while it is closed; once open, the pages show their own. On phones the number sits on the icon in the bottom bar, and the module's sum on the outer bar.
- It counts only what this person may see and is theirs to act on:
  - Communications, Requests: new requests with no answer (for people who handle them); answers the asker has not seen (for the asker).
  - Receipts: receipts or trips sent back to me. Finance: hand-ins waiting, for people with finance access.
  - Hiring, Today: what Home's "Needs you today" already counts for them. Onboarding: tasks that are late, for those who manage it.
- Something to do leaves the count when it is done, not when it is looked at. News, such as an answer, leaves when seen. No separate "mark as read".
- The numbers come from the same rules as the lists they lead to, so they always agree. One read for all of them, not in the way of the page's first paint, fresh after an action, on moving between pages and when the tab is looked at again. No timer that polls: the database sleeps after hours by choice.
- Readable on every module's fill (4.5:1), and read out as "Requests, 2 waiting", never color alone.
- A place in code where a module names its own count, so the Communications redesign and later modules can add theirs.

Not here: emails or phone alerts. Ask the hiring manager before adding any.
