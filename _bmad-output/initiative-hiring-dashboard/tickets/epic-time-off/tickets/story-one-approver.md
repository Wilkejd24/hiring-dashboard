# Story 24.5: One approver, no backup

The hiring manager, 2026-12-26: "For time off there is no need for a backup. The approved approved their own requests." (The approver approves their own requests.) This replaces every line about a backup in the epic and in stories 24.1 to 24.4.

## What changes
- **Settings, Time off** has one box: who answers. The line on the settings list no longer names a backup.
- **Everyone else's requests** wait for the approver, also while the approver is off. Nothing is handed over; an admin can choose another approver at any time.
- **The approver's own days count as a yes the moment they put them in.** HQ's reading: asking themselves and then pressing Yes would be a second step with nothing in it. So for the approver:
  - the button is "Add my time off", the sheet's button is "Add July 19 to 23", with who else is off then, and no note box
  - no email, no "Needs you today" row, nothing "Waiting"; the row reads "Yes" with no "from"
  - other days for a yes take the old days' place at once; cancelling takes them off at once and tells nobody
- **Add for someone** can also be for the approver, for days in the past: nobody else could put those in.
- Someone made approver while days of their own wait: those become a yes in the same save.
- An approver who can no longer sign in: requests wait and Settings says to choose someone, as today. The leaving step says it for the approver only.

## Data
Migration 0093: `backup_id` may be empty, and the check that the two differ goes. The new code neither reads nor writes a backup (it saves it empty). The column itself is dropped in a later migration, after this release, because the version before it still reads the column while the release goes out. What is live has a backup saved: it is simply ignored.

## Unchanged
Who sees what, that admins who are not the approver see no more than staff, the log lines (still one for each change), the statement counts or fewer, and Home's script limit.

## Tests
The approver's own: added, changed, cancelled, in the past, meeting other days of their own. A request made while the approver is off waits for them and emails them. A new approver with waiting days. A saved backup has no say: they see and answer nothing. The setting with no backup. Migration on a database with a backup saved.
