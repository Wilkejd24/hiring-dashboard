# Story 26.3: What they have

Drawing: `5-turning-off-access.jpg`, "What Robin has"; `7-what-we-gave-them.jpg` for the look of the list. **Migration: yes** (one table). Risk: medium.

- A row on a person's page in Settings, People: "What Robin has". Open, it lists the epic's "What we give, we take back": keys and fob, computer or iPad, charge card, email and calendar, Planning Center, shared drives, Amazon, other shared accounts, copy machine scans, name on the door, photo on the website. The staff portal is read from their access, never ticked. "Add something else" adds one more line.
- Each is one of: they have it, they don't, or not on record. A thing they have can carry a short note (80 characters, "2 keys and a fob") and the day it was given.
- A line says: "Never write a password here."
- It belongs to the staff member, not to an application, so deleting an applicant's records leaves it alone.
- `user.manage` only. Each change is logged with ids and the kind of thing, never the note.

Filling it in is never required.

**Tests.** The three states. The note's limit. It is still there after the person's application is purged. Refused without the permission.
