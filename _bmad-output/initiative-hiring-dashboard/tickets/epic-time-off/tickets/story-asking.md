# Story 24.1: Asking

Drawings: `ux-time-off-2026-12/2-asking.jpg`, and "Everyone has their own" in `4-the-page.jpg`.

- Settings, People and portal, "Time off": an admin chooses who approves and the backup, two different active people. Saving is logged. Until both are chosen, staff see nothing of time off.
- Home has "Ask for time off". A sheet with a month: one press is one day, a second press makes it a stretch. One day can be all day, the morning or the afternoon. Days when others are off have a dot, and their names stand under the month. An optional note, with who can read it. No reason is asked.
- Refused in plain words: a last day before the first, days before today, more than a year ahead, days that meet one's own request or time off.
- After sending: "Sent to" and the name, with Undo, and the request on Home with who it waits for. A request that is still waiting can be changed or taken back.
- "My time off": what is coming and what was, by year. Days are listed, not counted.
- Someone's own request goes to the approver; the approver's own goes to the backup.

**Data.** `time_off`: person, first and last day, part of day, note, state (asked, yes, no, cancelled), who it was asked of, who answered and when, the line with a no, when the answer was seen, who added it, and which time off it would replace. `time_off_settings`: approver and backup. "Who it was asked of" is kept on each request, so a different approver per person can come later without changing old ones. A check in the database keeps the last day from being before the first, and a part of a day to one day.

**Access.** All through `src/access/`. Two permissions: asking and seeing who's off, for everyone who can sign in; choosing the approver, admins only. Being the approver or the backup is not a role: the access layer reads it from the setting, as with a job given to someone. Log lines hold ids and counts, never the note, the reason or the dates. The note is not in search.

**Tests.** Another person's request reads as not there, for an admin who does not approve too. The note is in no log line. Two sends at once leave one request. The church's day is used, not the server's.
