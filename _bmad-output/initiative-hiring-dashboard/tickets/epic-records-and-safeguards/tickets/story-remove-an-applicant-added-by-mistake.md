---
id: 11
type: story
title: "Remove an applicant added by mistake"
parent: epic-records-and-safeguards
covers: [E06-REQ-28, E06-REQ-29, E06-REQ-30, E06-REQ-31, E06-REQ-32, E06-REQ-33, E06-REQ-34, E06-REQ-35, E06-REQ-36, E06-REQ-37, E06-REQ-38]
invariants: [INV-1, INV-6, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/tickets/story-retention-dates-and-legal-hold-plan.md]
after: [6, 7]
refined: true
hitl: false
risk: high
---

# Remove an applicant added by mistake

## Description

Someone added by mistake (spam through the public form, the wrong person, a duplicate typed by hand) today stays in every list until the yearly purge. The hiring manager or an admin archives them: the person and all their applications disappear from every list, search, the home counts, the decision lists and the share links, and come back on Unarchive. Archived records keep the normal retention and purge. For spam or the wrong person, an admin deletes them permanently, unless a legal hold covers them.

Built in two parts: part 1 archives (no data is deleted); part 2 deletes permanently, reusing story 6.7's deletion code.

## Requirements

- **E06-REQ-28 — Archive:** WHEN a user with `candidate.archive` archives a candidate, the hiring dashboard shall record who and when, and hide the person and all their applications from the role candidate lists, the roles home counts, search, the decision lists and readouts, and share-link review pages.
- **E06-REQ-29 — Archived filter:** WHERE a user has `candidate.archive`, the role candidate list shall offer an Archived filter that lists the role's archived applications.
- **E06-REQ-30 — Archived profile:** WHEN staff open an archived candidate's profile by its address, the profile shall show an "Archived" banner, and an Unarchive button to users with `candidate.archive`.
- **E06-REQ-31 — Unarchive:** WHEN a user with `candidate.archive` unarchives a candidate, the hiring dashboard shall show the person and their applications everywhere they were hidden from.
- **E06-REQ-32 — Retention unchanged:** Archived records shall keep their purge dates, legal holds and place in the Records page's due list.
- **E06-REQ-33 — Archive recorded:** WHEN a candidate is archived or unarchived, the hiring dashboard shall write one `candidate.archived` or `candidate.unarchived` audit event holding ids and counts only, and IF a user without `candidate.archive` tries, THEN it shall refuse and record the refusal.
- **E06-REQ-34 — Delete permanently (part 2):** WHEN a user with `candidate.delete` confirms by typing the candidate's name, the hiring dashboard shall delete the person, their applications, notes, ratings, steps, messages, documents and stored files at once.
- **E06-REQ-35 — Delete refused under hold (part 2):** IF a legal hold covers the candidate or any of their roles, THEN the hiring dashboard shall refuse the deletion.
- **E06-REQ-36 — Delete recorded (part 2):** WHEN a candidate is deleted, the hiring dashboard shall write one `candidate.deleted` audit event with the counts removed per table and no name or email, and keep every earlier audit event.
- **E06-REQ-37 — Delete refused for others (part 2):** IF a user without `candidate.delete` requests a deletion, THEN the hiring dashboard shall refuse it and record the refusal.
- **E06-REQ-38 — New application un-archives:** WHEN someone applies through the public form with the email address of an archived person, the hiring dashboard shall unarchive that person, write an `unarchived` history entry on each of their applications that names the new application as the reason, and record `unarchived` in the application's audit event.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice: everything through `src/access/` and `withAccess`), `INV-6` (Kept one year: archive changes no purge date), `INV-9` (Every access recorded: ids, enums and counts only; refusals recorded).
- Permissions: `candidate.archive` (hiring manager, admin) and `candidate.delete` (admin only), in `src/identity/permissions.ts`.
- Must not change: retention dates, legal holds, the purge due list, existing audit event names, logs never holding applicant data.
- Never: delete data in part 1; delete audit events ever.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-28 | Archive a person with applications in two roles | Gone from both role candidate lists, search, share-link review pages and the home active and no-contact counts | Integration test |
| E06-REQ-29 | Archived filter | Lists the archived application; the default list does not | Integration + e2e |
| E06-REQ-30 | Open the archived profile by URL | Banner "Archived"; Unarchive button for the hiring manager | e2e |
| E06-REQ-31 | Unarchive | Back in every list | Integration + e2e |
| E06-REQ-32 | Archived, past purge date | Still in the Records due list | Integration test |
| E06-REQ-33 | Interviewer archives | Refused; refused event recorded | Integration test |
| E06-REQ-34..37 | Part 2 | Every row and file gone; held refused; one counts-only event | Integration test (part 2) |

Verify: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, and the archive e2e spec pass.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, AD-4, AD-8
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 the hiring manager added this story (relayed by BMad HQ) and decided archive (hiring manager and admin), delete permanently (admin only, type the name to confirm, refused under a legal hold), the event names and the permissions.
- Deletes personal data: full code review; the hiring manager merges.
- Part 2 waits for story 6.7's deletion code (one shared "delete this person and everything stored for them" routine, with the guard test over every applicant table).
