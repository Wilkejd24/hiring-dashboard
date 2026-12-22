---
type: epic
title: "Welcome and onboarding"
parent: initiative-hiring-dashboard
covers: [CAP-11]
okrs: [OKR-4]
invariants: [INV-2, INV-3, INV-6, INV-7, INV-8, INV-9]
sources: [_bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md]
companions: [_bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, docs/brand/DESIGN.md]
after: [epic-ux-overhaul]
refined: true
risk: high
---

# Welcome and onboarding

## Description

Marking someone Hired becomes a clean step with a start date. From there, the hiring manager runs the new hire's onboarding in the app:

- a checklist copied from a template, with due dates counted from the start date;
- a private welcome page telling the new hire when and where to arrive, who to ask for and what to bring, with a few tasks of their own;
- reminders before the start.

Scope is onboarding only: no staff record, payroll, tax forms or e-signature (hiring manager, 2026-12-15).

## Outcome

On day one the new hire knows when, where and whom to ask for. Every task due by the start date is done or skipped, and no paper checklist is needed.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-4 | Share of a new hire's tasks due by the start date that are done or skipped by then | Unknown (paper) | 80% | 100% | 100%, and the hire finished their own tasks 3 days early | Onboarding readout on the profile at the start date | 4, 7 |

The hiring manager accepted these bands on 2026-12-15 (D16).

## Invariants

These come from the initiative PRD and bind every story:

- **INV-2 — Dead links stay dead:** the welcome link ends 30 days after the start, or on cancel.
- **INV-3 — Hidden from outsiders:** the welcome page is never indexed.
- **INV-6 — Kept one year:** amended 2026-12-15; a Hired application is exempt from the purge until OQ-4 is answered.
- **INV-7 — Church owns the data:** onboarding is in both exports.
- **INV-8 — Applicant sees own only:** the new hire sees only their own welcome page.
- **INV-9 — Every access recorded.**

Epic-wide rules:

- Onboarding hangs off the Hired application; there is no staff-member table (D6).
- Nothing in this epic sends a message because a candidate changed stage. The only automatic emails are the two reminders to the new hire about their own tasks (E08-OQ-4).
- The access log stays append-only, votes stay append-only, notes are never deleted, and legal holds work as before.
- The new hire gives only the details in D12; no SSN, bank, tax or health data.

## Requirements

Adopted verbatim from the [epic PRD](prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md#requirements).

**Hired step (story 1)**

- **E08-REQ-01 — Start date asked:** WHEN a user with `application.move` marks an application Hired, the hiring dashboard shall require a start date.
- **E08-REQ-02 — Start date range:** The hiring dashboard shall accept a start date from 30 days before today to 365 days after today, as a calendar date in the church's time zone.
- **E08-REQ-03 — Minors gate first:** The hiring dashboard shall show the works-with-minors check, where the role has one, before the start date. It shall still refuse Hired while the check is not Cleared (E06-REQ-26, unchanged). **Superseded 2026-12-22 (hiring manager's decision):** there is no minors check or gate at hire; the background check is an onboarding task.
- **E08-REQ-04 — Close this role:** The Hired dialog shall offer "Close this role", ticked by default. WHEN it is ticked, after Hired is saved the hiring dashboard shall open the role's existing Filled close-out, with its emailed-attachment count (OKR-3), the one decline reason for the other open applications, and its share-link revocation (E02-REQ-49, E03-REQ-20). The close-out keeps its own rules unchanged. Cancelling it leaves the candidate Hired and the role as it was.
- **E08-REQ-05 — Keep hiring:** WHEN "Close this role" is unticked, the hiring dashboard shall leave the role's status unchanged.
- **E08-REQ-06 — Repeat hire warning:** IF the person already has a Hired application for another role, THEN the hiring dashboard shall warn, naming that role and its hire date, and still allow Hired.
- **E08-REQ-07 — Change the start date:** The hiring dashboard shall let a user with `onboarding.manage` change a Hired application's start date, with a reason. History shall record the old and new dates. Unfinished due dates move with it.
- **E08-REQ-08 — Header:** The profile header of a Hired application shall read "Hired · starts {date}".
- **E08-REQ-09 — Recorded:** The hiring dashboard shall record the start date and every change to it in the application history and the access log (INV-9).

**Hired records kept (story 2)**

- **E08-REQ-10 — Exempt from purge:** The hiring dashboard shall give a Hired application no purge date. Its documents, notes, messages, votes, steps and onboarding shall be kept, while the exemption stands (D3).
- **E08-REQ-11 — Says why:** WHERE a retention date would show for a Hired application, the hiring dashboard shall show "Kept: hired (pending the employment lawyer)" instead.
- **E08-REQ-12 — One setting:** The exemption shall be one named setting in `src/hiring/retention.ts`, next to `RETENTION_PERIOD`, so that the lawyer's answer changes one place.
- **E08-REQ-13 — Others unchanged:** The hiring dashboard shall keep every other application's retention clock, purge and legal-hold behaviour unchanged.

**Checklist templates (story 3)**

- **E08-REQ-14 — Permission:** The hiring dashboard shall add the permission `onboarding.manage`, granted to the hiring manager and admin. Interviewers shall not have it.
- **E08-REQ-15 — Templates:** The hiring dashboard shall let a user with `onboarding.manage` create, rename, retire and restore onboarding templates under Settings → Onboarding.
- **E08-REQ-16 — Tasks:** Each template task shall have:
  - a title (1–120 characters) and optional details (up to 2,000 characters);
  - an assignee type: Hiring manager, a named staff user, or New hire;
  - a due day, a whole number from −60 to 90, relative to the start date;
  - optional "only if the role works with minors" and "only if the role is ministerial" flags;
  - for New hire tasks, a kind.
- **E08-REQ-17 — New hire task kinds:** A New hire task shall be one of:
  - **Read and acknowledge**, with one attached file;
  - **Upload a file**;
  - **Give your details** (the D12 fields);
  - **Just do it** (a tick box).
- **E08-REQ-18 — Attached files:** The hiring dashboard shall store a template task's file with the document rules of `src/core/document-types.ts` (types and size). It shall be a company file, not an applicant document.
- **E08-REQ-19 — Order:** The hiring dashboard shall list a template's tasks by due day, then by the order the user set.
- **E08-REQ-20 — Starter template:** The hiring dashboard shall offer one starter template ("New staff member") that the hiring manager can edit, with these tasks:
  - send the welcome (day −14);
  - prepare the workspace and keys (day −3);
  - church email account (day −3);
  - staff handbook acknowledged (new hire, day −3);
  - emergency contact (new hire, day −3);
  - child-safety policy acknowledged (new hire, day −3, minors only);
  - first-day welcome (day 0);
  - 30-day check-in (day 30).
- **E08-REQ-21 — Retired templates:** A retired template shall not be offered when starting onboarding. Copies already made from it shall be unchanged.

**Start onboarding (story 4)**

- **E08-REQ-22 — Start:** WHEN a user with `onboarding.manage` chooses Start onboarding on a Hired application and picks a template, the hiring dashboard shall copy the template's tasks onto that application. Each copied task's due date shall be the start date plus its due day.
- **E08-REQ-23 — Applies-if:** The hiring dashboard shall leave out tasks whose flags do not match the role. For example, a minors-only task is left out on a role that does not work with minors. **Added 2026-12-22 (hiring manager's decision, replacing the earlier gate):** a works-with-minors role always gets a staff-owned "Background check" task due on or before the start date, unless the template already has a staff-owned background-check task. The "only if the role is ministerial" option is removed; tasks that had it are always included.
- **E08-REQ-24 — One at a time:** An application shall have at most one onboarding.
- **E08-REQ-25 — Per-person edits:** The hiring dashboard shall let a user with `onboarding.manage` add, edit, reassign and remove tasks on one person's checklist without changing the template. A removed task shall be kept as Skipped with a reason, never deleted.
- **E08-REQ-26 — Task states:** A copied task shall be Open, Done or Skipped. Done and Skipped shall record who and when, and Skipped a reason.
- **E08-REQ-27 — Who can tick:** A staff task may be marked Done by its assignee or any user with `onboarding.manage`. A New hire task shall be marked Done only by the new hire's own submission, or by a user with `onboarding.manage` with a reason ("done on paper").
- **E08-REQ-28 — Onboarding section:** The Hired profile shall show an Onboarding section listing tasks by due date with assignee, state and overdue marking, and a readout "N of M done · Ready / Not ready".
- **E08-REQ-29 (OKR-4) — Ready:** The hiring dashboard shall show onboarding as Ready when every task due on or before the start date is Done or Skipped.
- **E08-REQ-30 — Cancel:** The hiring dashboard shall let a user with `onboarding.manage` cancel onboarding with a reason. That ends the welcome link and stops reminders. Tasks are kept.
- **E08-REQ-31 — Interviewers:** Interviewers shall see the Onboarding section read-only, and only on applications they can already view.
- **E08-REQ-32 — Export:** The candidate record export and the whole-system export shall include the onboarding, its tasks, its welcome details and the new hire's submissions (INV-7).

**Welcome page (story 5)**

- **E08-REQ-33 — Welcome details:** The hiring dashboard shall let a user with `onboarding.manage` keep, for each onboarding:
  - arrival time;
  - place (up to 300 characters);
  - contact person (a staff user, shown by name and work email or phone);
  - what to bring (up to 1,000 characters);
  - up to 10 first-day schedule items, each a time and a title.
- **E08-REQ-34 — Send welcome:** WHEN the user chooses Send welcome, the hiring dashboard shall send the new hire an email from an editable "Welcome" template with their private link, recorded as a message (E05, kind welcome).
- **E08-REQ-35 — Private link:** The welcome link shall use the applicant-link mechanics: a random token, stored only as a hash, replaced when re-sent. It shall open only that application's welcome page (INV-8).
- **E08-REQ-36 — Welcome view:** WHEN a new hire opens a valid link of a Hired application with onboarding, the hiring dashboard shall show the welcome view: role title, start date, arrival time and place, contact person, what to bring, the first-day schedule, and their own tasks.
- **E08-REQ-37 — Not indexed:** The welcome page shall carry `noindex` and be left out of every sitemap (INV-3).
- **E08-REQ-38 — Ends:** The welcome link shall stop working 30 days after the start date, or when onboarding is cancelled (D13, INV-2). An ended link shows the existing expired page.
- **E08-REQ-39 — Phone first:** The welcome view shall read on an iPhone without sideways scrolling, following `docs/brand/DESIGN.md`.

**New hire's tasks (story 6)**

- **E08-REQ-40 — Acknowledge:** WHEN the new hire opens a Read and acknowledge task, the hiring dashboard shall let them open the file and tick "I have read this". It shall record the time, and the task becomes Done.
- **E08-REQ-41 — Upload:** WHEN the new hire uploads a file to an Upload task, the hiring dashboard shall store it as a document of the application, with the document rules, and mark the task Done.
- **E08-REQ-42 — Details:** WHEN the new hire submits Give your details, the hiring dashboard shall store the D12 fields, mark the task Done, and let the new hire correct them until 30 days after the start date.
- **E08-REQ-43 — Only these fields:** The hiring dashboard shall ask for no personal data beyond the D12 fields.
- **E08-REQ-44 — Staff view:** The Onboarding section shall show the new hire's submissions to users with `onboarding.manage`. Interviewers shall see that a task is Done, not its details.
- **E08-REQ-45 — Just do it:** WHEN the new hire ticks a Just do it task, the hiring dashboard shall mark it Done.
- **E08-REQ-46 — Recorded:** The hiring dashboard shall record every new-hire submission in the history and the access log, with ids only, never the details (INV-9, AD-4).

**Due tasks and reminders (story 7)**

- **E08-REQ-47 — Needs you:** The hiring dashboard shall add a Needs-you reason "Onboarding task due" for a staff task assigned to the user, or to the hiring manager role, that is Open and due within 7 days or overdue.
- **E08-REQ-48 — Home list:** The Needs-you home shall list each onboarding that is not Ready, with "N tasks due this week" and the start date.
- **E08-REQ-49 (OKR-4) — Hire reminders:** WHILE onboarding is not cancelled and the new hire has Open tasks due on or before the start date, the hiring dashboard shall email the new hire a reminder 7 days and 2 days before the start date. It uses an editable "Welcome reminder" template, recorded as a message (kind welcome_reminder).
- **E08-REQ-50 — No reminder when done:** The hiring dashboard shall send no reminder when the new hire has no Open tasks due by the start date. It shall send none after the start date.
- **E08-REQ-51 — Once only:** The hiring dashboard shall send each reminder at most once per onboarding, even if the job runs twice.
- **E08-REQ-52 — Daily job:** Reminders shall run in a daily cron job with a job token, like the purge (story 6.7), at a time the church chooses (08:00 church time).
- **E08-REQ-53 — Failed send:** IF a reminder fails, THEN the hiring dashboard shall show it Failed on the profile with Try again, as for any message.

**All stories**

- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).
- **E08-REQ-55 — Archived and held:** An archived application shall offer no onboarding actions. A legal hold shall not block onboarding.
- **E08-REQ-56 — Ended role:** Onboarding shall work whether the role is Open, On Hold, Filled or Closed.
- **E08-REQ-57 — No candidate messages changed:** This epic shall not change the decision batch, the 14-day flag or any E05 message rule. Hired applications remain outside the 14-day flag.
- **E08-REQ-58 — Copy:** No UI copy shall name a vendor or a real person. Fill-ins follow E05 (`{first name}`, `{role title}`, `{sender name}`), plus `{start date}` and `{welcome link}`.

## Story Coverage Matrix

| Story | Slice | Size | Requirements | Invariants | OKRs | Migration | Personal data |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **1** (Lane 0) | A clean Hired step | M | E08-REQ-01, 02, 03, 04, 05, 06, 07, 08, 09, 54, 55, 56, 57, 58 | INV-9 | — | Yes | Low |
| **2** (Lane R) | Hired records kept | S | E08-REQ-10, 11, 12, 13, 54 | INV-6, INV-7, INV-9 | — | No | No new data; keeps existing applicant data of hires longer |
| **3** (Lane S) | Onboarding checklist templates | M | E08-REQ-14, 15, 16, 17, 18, 19, 20, 21, 54, 58 | INV-9 | — | Yes | No |
| **4** (Lane O) | Start onboarding | M | E08-REQ-22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 54, 55, 56 | INV-7, INV-9 | OKR-4 | Yes | No (task titles and states) |
| **5** (Lane O) | Welcome page | M | E08-REQ-33, 34, 35, 36, 37, 38, 39, 54, 58 | INV-2, INV-3, INV-8, INV-9 | — | Yes | Yes, low |
| **6** (Lane O) | The new hire's own tasks | M | E08-REQ-40, 41, 42, 43, 44, 45, 46, 54 | INV-8, INV-9 | — | Yes | Yes, sensitive |
| **7** (Lane O) | Due tasks and reminders | M | E08-REQ-47, 48, 49, 50, 51, 52, 53, 54, 57 | INV-5, INV-9 | OKR-4 | Yes | Yes, low |

## Lanes for parallel building

Epic 8 starts when Epic 7 is finished. Stories 1, 2 and 3 run in parallel, one builder each. Story 4 starts when 1 and 3 are merged, and lane O then runs serially. Each story owns the files listed in its ticket ("Files this story owns").

| Lane | Stories, in order | Files the lane owns |
| --- | --- | --- |
| **0 — Hired step** | 1 | `src/hiring/moves.ts` and `src/access/moves.ts` (hire path), `move-menu.tsx`, the new `hired-dialog.tsx`, `profile-header.tsx` (hire line), the new `src/hiring/onboarding.ts` and `src/access/onboarding.ts` |
| **R — records** | 2 | `src/hiring/retention.ts`, `src/hiring/purge.ts`, `app/(staff)/settings/records/**`, `records-card.tsx` |
| **S — settings** | 3 | `app/(staff)/settings/onboarding/**`, `app/(staff)/settings/tabs.ts` (one tab), `src/identity/permissions.ts`, the new `src/*/onboarding-templates.ts` |
| **O — onboarding** (after 1 and 3) | 4 → 5 → 6 → 7 | `src/hiring/onboarding.ts` and `src/access/onboarding.ts` (from lane 0), the new `onboarding-section.tsx` and `welcome-editor.tsx`, `app/(apply)/my/**` (welcome view), `src/records/*` (onboarding parts), the new reminder job and route, `worker.ts` and `wrangler.jsonc` (third cron) |

**Cross-lane and cross-epic waits:**

- **4 waits on 1 and 3.**
- **Epic 9 story 2 waits on story 1** (`profile-header.tsx`). **Epic 9 story 4 waits on story 7** (`src/comms/*`).

**Migrations:** stories 1, 3, 4, 5, 6 and 7 add one each. A migration takes the next free number when it merges; a builder whose number was taken renumbers before merging.

## Done when

- On the preview, the hiring manager marks a test candidate Hired with a start date, starts onboarding from the starter template and sends the welcome, all on an iPhone in Safari.
- The test new hire opens the welcome link on an iPhone, acknowledges the handbook and enters an emergency contact.
- The reminder job sends one reminder 7 days before the start, and none once the hire's tasks are done.
- The profile reads "Ready" when every task due by the start date is done or skipped (OKR-4).
- A Hired application shows "Kept: hired" and is left alone by a purge run.
- `npm test`, typecheck, lint and the full e2e suite pass. Each story has a dated Safari and iPhone check by the hiring manager.

## Boundaries

- **Non-goal:** staff records after onboarding, payroll and tax forms, e-signature, offer letters (they stay in Word, decision 2026-12-15) and offboarding (parked).
- **Non-goal:** changing E05's message rules, the 14-day flag or the decision batch.
- **Touch point:** the Hired outcome and the minors gate. Owners: epic-candidate-profiles-and-notes and epic-records-and-safeguards; reused, not changed.
- **Touch point:** the applicant link (owner: epic-application-and-candidate-steps), extended with a Welcome view.
- **Touch point:** send-and-record, templates and fill-ins (owner: epic-candidate-messages).
- **Touch point:** Needs you and the Settings page (owner: epic-ux-overhaul).

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, sections Scope, Invariants (INV-6) and Epic map E08
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, section B
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 (hiring manager, via BMad HQ): hiring plus onboarding only; plan now and build after Epic 7; offer letters stay in Word; a Hired record is exempt from the purge until OQ-4 is answered.
- Decision: 2026-12-15 (Sofia): the split is adopted verbatim from the epic PRD's slice map. Stories 2 and 3 are split out of the Hired step, so three builders can start at once.
- Decision: 2026-12-15 (BMad HQ): story 1 is the clean Hired step.
- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E08-OQ-1 to E08-OQ-8, recorded in the epic PRD as D10 to D17. Assignees are dashboard users, the hiring manager or the new hire. The new hire gives preferred name, mailing address and one emergency contact only. The link ends 30 days after the start. Two automatic reminders go to the hire. Staff see Needs you only. Close this role is ticked by default. The OKR-4 bands are accepted. The whole Hired record is exempt from the purge.
- Decision: 2026-12-15 (BMad HQ): no UX pass. The builders follow `DESIGN.md` and the Epic 7 patterns.
- Decision: 2026-12-15: Winston's [arch-epic](arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md) (AD-E8-1 to AD-E8-8) governs the tables, the details storage, the reminder job and the applicant-link reuse. Every story's `context` includes it.
- Parked: offboarding (same checklist, counted from the last day); a later epic if asked.
- Checks owed (2026-12-16): all 7 stories (8.1 to 8.7) are merged and marked built. Every one still owes its dated Safari and iPhone check, and the Done-when walk-through is owed too (see the [Safari and iPhone checklist](../../../../docs/checklists/safari-iphone-checks.md)). The hiring manager skipped these for now; each story is marked done once its check is recorded.
- Decision: 2026-12-22, hiring manager: the background check moves from the hire step to onboarding (replaces E08-REQ-03 and E06-REQ-26), and the ministerial flag is removed from roles and templates.
