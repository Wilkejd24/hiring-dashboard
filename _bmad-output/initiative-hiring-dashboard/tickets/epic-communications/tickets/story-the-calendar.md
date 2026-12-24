# Story 22.9: The calendar

Drawings: `ux-comms-rethink-2026-12/calendar-1-weeks.jpg` and `calendar-2-plan-it.jpg`. Built: `built-calendar-*.jpg` beside them. Takes over story 22.4, Planning Center.

- Six weeks down. First what is happening, then what goes out for it in each place, who has it and whether it is ready. Red is late, amber is due within two days, tinted is waiting for the design. A free stage spot says Open.
- Happening is: events of things on the plan, requests with a date and nothing on the plan (staff see only their own), and published events in Planning Center.
- Staff see the same weeks with no names, states, late things or missing plans. They can press an event to ask for something.
- People who handle requests get a list of events in the next 12 weeks with no plan. Plan it opens the request form filled in. Doesn't need it takes it off the list; it can be put back.
- Left out of that list, but one press away: what comes round daily, weekly or monthly, and what is not published there (room use, time off).
- An event has a plan once something was asked for it, or something of the same name is on the same day. Taking the request back leaves it without one again.
- A course with many dates counts once, on its first day. A new run, more than 60 days on, comes up afresh.

Planning Center:
- Connected in Settings by an admin (`communications.connect`; communications access does not bring it) with a key a person makes. It is tried first, then sealed with `GOOGLE_TOKEN_KEY` under its own label and never shown again. It can be replaced, or removed with the copied events. Connected, replaced, refused and removed are recorded, never the key.
- Only the calendar is read, over one fixed address, with a time and size limit and no redirects followed. Kept: title, first day, time, place, and whether it is published and routine. Titles of unpublished things (which can name a person who is away) are kept only until their day passes, for "Show them", and only whoever handles requests sees them.
- Only read. The copy (migration 0085) is brought up to date after the calendar is opened, at most every half hour. No scheduled job.
- When the key stops working the calendar says so and keeps what it had, with when it was last read.

`/communications/add` is gone: everything starts from the one form.
