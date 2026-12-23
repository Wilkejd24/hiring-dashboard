# Story 19.1: Staff access level

## What

A fourth app role, `staff`, label "Staff". It holds **no** permission in `ROLE_PERMISSIONS`. Existing users keep their role. "Add user" starts on Staff, and says in one line what each role can see.

## Rules

- **Pages, actions and routes.** Every staff page, server action and route handler refuses Staff on the server, except the home, sign-out, and session keep-alive. Check those that ask only for a session (`requireStaffSession`, `staffSessionFrom`), the job preview and its share image, imports, exports, documents, onboarding files, interview links, `/alerts` and `/my-calendar`. The refusal must not say whether a record exists.
- **Home.** `/` sends Staff to `/roles` today. Instead show the greeting, the date and "Nothing needs you right now." Story 19.2 builds the real home.
- **Menu.** Staff see Home only. No header search, no "Email alerts". The word "hiring" does not appear in their chrome.
- **Pickers.** People without `candidate.view` are not offered, and are refused on save, as hiring lead, team member, interviewer, interview-template interviewer, mention, or owner of an onboarding task. The first-day contact may be anyone active.
- **Emails.** A person who loses `candidate.view` gets no more email about roles or candidates (alerts, mentions, interview asks, onboarding reminders, forwarded replies), even where an old row still names them. Decide it when sending. An upcoming interview they are on is left as it is; say so on the user page when the change is made.
- **Changing a role** works at once, as today: the actor is read again on every request.

## Migration 0073, `when` 1799900000000

Add the enum value and drop the column's default, so an insert that forgets the role fails instead of giving hiring access. Nothing in the same migration run may *use* the new value: Postgres refuses it before commit. First confirm that every insert into `user` sets the role; the old code runs for a few minutes after the migration.

## Tests

- One test walks every staff page and route as Staff and expects a refusal, and fails when a new page is added without a decision.
- One test holds that `staff` has no permissions.
- Pickers and emails: one test each, including someone demoted after being added.
