---
title: "Welcome and onboarding"
template: prd-epic
version: 1.0.0
status: final
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../epic-welcome-and-onboarding.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../../../research-bamboohr-structure/research-bamboohr-structure.md
  - ../../epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
  - ../../epic-records-and-safeguards/epic-records-and-safeguards.md
  - ../../../../../docs/brand/DESIGN.md
  - ../arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md
---

# Welcome and onboarding

This is a lean epic PRD, written by John (PM) headless at BMad HQ's request. Decisions marked **HM** are the hiring manager's, from 2026-12-15, relayed by BMad HQ. The hiring manager accepted every recommendation in [Open questions](#open-questions) on 2026-12-15, so none remain open. Technical design: [arch-epic](../arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md).

## Table of Contents

- [Context](#context)
- [Decisions](#decisions)
- [Journeys](#journeys)
- [Requirements](#requirements): E08-REQ-01 to E08-REQ-58
- [Data](#data)
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes)
- [Instrumentation](#instrumentation)
- [Seams](#seams)
- [Changes to the parent](#changes-to-the-parent)
- [Chunky story slice map](#chunky-story-slice-map)
- [Open questions](#open-questions)

## Context

- **Parent:** the [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), Epic map E08.
- **Objective:** a new hire arrives on day one knowing when, where and whom to ask for. The staff have done their part of the checklist by then.
- **Owns:** Onboarding (CAP-11).
- **Moves:** Ready on day one (OKR-4, proposed).
- **Binding invariants:**
  - INV-1 Shared by choice.
  - INV-2 Dead links stay dead: the welcome link ends.
  - INV-3 Hidden from outsiders: the welcome page is never indexed.
  - INV-6 Kept one year: a Hired application is now exempt from purge.
  - INV-7 Church owns the data: onboarding is in the export.
  - INV-8 Applicant sees own only: the new hire sees only their own welcome page.
  - INV-9 Every access recorded.
- **Where it came from:** the [BambooHR structure research](../../../../research-bamboohr-structure/research-bamboohr-structure.md), section B, and the hiring manager's decisions of 2026-12-15.
- **Scope edge (HM):** onboarding only. No staff record beyond the new hire's onboarding, no payroll or tax forms, and no e-signature. Everything in this epic hangs off the **Hired application**. There is no new "employee" noun.

## Decisions

| # | Decision | Source |
|---|---|---|
| D1 | Scope is hiring plus onboarding only. Payroll, benefits, time clocks, performance, compensation, e-signature and basic staff records are out. *(Scope replaced 2026-12-23: staff portal; staff records come in later. See the parent PRD.)* | HM, 2026-12-15 |
| D2 | Plan now; build straight after Epic 7. | HM, 2026-12-15 |
| D3 | A Hired application is exempt from the applicant purge until the employment lawyer answers OQ-4. Legal holds are unchanged. | HM, 2026-12-15 |
| D4 | Offer letters stay in Word; the signed copy is uploaded with the existing document upload. Nothing in this epic generates an offer. | HM, 2026-12-15 |
| D5 | The first story is the clean **Hired step**: start date, "Close this role", a warning for a repeat hire, and the minors gate first. | BMad HQ, research recommendation 1 |
| D6 | Onboarding hangs off the Hired application (one `onboarding` per application). No staff-member table. | John, following D1 |
| D7 | The welcome page reuses the applicant-link pattern (E04, `applicant_link`): the same private-link mechanics, with a Welcome view on the applicant's page. | BMad HQ; John |
| D8 | A checklist template is copied onto the new hire when onboarding starts. The copy can be edited for that person without touching the template. | Research, section B |
| D9 | Due dates are whole days counted from the start date, which is day 0. A task due on day −7 is due one week before the start. | Research, section B |
| D10 | Messages to the new hire go through E05's send-and-record (`src/comms/`), so they are logged and counted the same way. Reminder messages are the only automatic messages in this epic. They are about the hire's own tasks, never about a hiring decision. | HM, 2026-12-15 (E08-OQ-4) |
| D11 | Staff reminders show in Needs you, not by email (fewer emails). | HM, 2026-12-15 (E08-OQ-5) |
| D12 | The new hire may give only: preferred name, mailing address, and one emergency contact (name, relationship, phone). No SSN, bank, tax or health data. | HM, 2026-12-15 (E08-OQ-2) |
| D13 | The welcome link stops working 30 days after the start date, or when onboarding is cancelled. | HM, 2026-12-15 (E08-OQ-3) |
| D14 | Task assignees are dashboard users, the hiring manager role, or the new hire. Anyone else is named in the task title and the task is assigned to the hiring manager. | HM, 2026-12-15 (E08-OQ-1) |
| D15 | "Close this role" on the Hired dialog is ticked by default, and opens the normal Filled close-out. | HM, 2026-12-15 (E08-OQ-6) |
| D16 | OKR-4 bands accepted: 80% passable, 100% good, 100% with the hire's own tasks done 3 days early excellent. | HM, 2026-12-15 (E08-OQ-7) |
| D17 | The purge exemption covers the whole Hired record: documents, notes, votes, messages, steps, onboarding and the new hire's details, until the lawyer answers OQ-4. | HM, 2026-12-15 (E08-OQ-8) |

## Journeys

- **E08-UJ-1, Hire with a start date:**
  1. Profile → Move ▾ → **Hired**.
  2. The minors check is shown first, where the role needs it.
  3. Enter the start date. "Close this role" is ticked; untick it to keep hiring for the role.
  4. A warning shows if this person was hired for another role before.
  5. **Mark hired**. The profile shows "Hired · starts Mon 2 Feb" and a **Start onboarding** button.
- **E08-UJ-2, Keep checklist templates:** Settings → Onboarding → a template with tasks. Each task has a title, details, who does it, a due day relative to the start, an optional attached file, and an optional "only for roles that work with minors" or "only for ministerial roles".
- **E08-UJ-3, Start onboarding:**
  1. On a Hired profile, choose **Start onboarding** and pick a template.
  2. The tasks are copied with real due dates; tasks that don't apply to this role are left out.
  3. Edit this person's list: add, edit or skip a task, or assign it to someone else.
  4. Fill in the welcome details: arrival time, place, contact person, what to bring, and up to 10 first-day schedule items.
  5. **Send welcome**. The new hire gets an email with their private link.
- **E08-UJ-4, The new hire's welcome page:**
  1. The new hire opens the link on a phone and sees when and where to arrive, who to ask for, what to bring and the first-day schedule.
  2. They complete their own tasks: read and acknowledge a document, upload a file, give their address and emergency contact.
  3. Each task shows as done.
- **E08-UJ-5, Work the checklist:**
  1. Needs you lists "Onboarding: 3 tasks due this week" for the assignee.
  2. They open the task on the profile's Onboarding section and mark it done or skip it with a reason.
  3. The new hire gets reminders before the start for their unfinished tasks.
  4. Onboarding shows "Ready" once every task due by the start date is done or skipped.

## Requirements

**Hired step (story 1)**

- **E08-REQ-01 — Start date asked:** WHEN a user with `application.move` marks an application Hired, the hiring dashboard shall require a start date.
- **E08-REQ-02 — Start date range:** The hiring dashboard shall accept a start date from 30 days before today to 365 days after today, as a calendar date in the church's time zone.
- **E08-REQ-03 — Minors gate first:** The hiring dashboard shall show the works-with-minors check, where the role has one, before the start date. It shall still refuse Hired while the check is not Cleared (E06-REQ-26, unchanged).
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
- **E08-REQ-23 — Applies-if:** The hiring dashboard shall leave out tasks whose flags do not match the role. For example, a minors-only task is left out on a role that does not work with minors.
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

## Data

All new tables hold applicant or new-hire data, which E06 purges with the application while D3 does not exempt it.

| Change | Story | Personal data? |
|---|---|---|
| `onboarding` table: application_id (unique), start_date, status (Not started, Active, Cancelled), template_id, welcome fields (arrival, place, contact_user_id, bring, schedule jsonb), welcome_sent_at, reminders_sent (7, 2), cancelled_at and reason | 1 creates it (start date); 4 and 5 add the rest | Low: start date and logistics |
| Application history kinds `start_date_set`, `start_date_changed`, `onboarding_started`, `onboarding_task_done`, `onboarding_task_skipped`, `onboarding_cancelled` | 1, 4 | No (ids only) |
| `onboarding_template`, `onboarding_template_task`, and a company file store for task attachments (`company_file`, not tied to an application) | 3 | No |
| `onboarding_task`: onboarding_id, copied_from, title, details, assignee (user id, or `hiring_manager` / `new_hire`), kind, due_date, state, done_by, done_at, skip_reason, acknowledged_at | 4 | No |
| New-hire details: preferred name, mailing address, emergency contact (name, relationship, phone), in their own table `new_hire_details`, sealed with AES-GCM (arch-epic AD-E8-4) | 6 | **Yes, sensitive: address and a third party's phone** |
| Uploaded files: `document` plus `application_document` (existing) | 6 | Yes, existing rules |
| `message_kind` values `welcome`, `welcome_reminder`; two starter templates | 5, 7 | Yes, existing rules |
| `onboarding.manage` permission (code, no migration) | 3 | — |
| Retention rule for Hired (code, no migration) | 2 | — |

## Rules, edge cases and failure modes

| Case | What the product does |
|---|---|
| Start date in the past (late entry) | Allowed back to 30 days. Tasks already past due show overdue. No reminders. |
| Start date changes | Open tasks' due dates move by the same number of days. Done and Skipped tasks keep theirs. Reminders already sent are not re-sent. |
| Hire reopened or reversed | Hired is final today (E02). This epic does not change that. A mistaken hire is handled by archive (E06), which ends the link and stops reminders. |
| New hire has no email | Send welcome and reminders are not offered; the profile says why. Tasks can be ticked by staff "done on paper". |
| Welcome link forwarded | Read-only logistics plus the hire's own tasks are exposed. The details form shows what was entered, never other people's data. The link ends 30 days after the start (D13). |
| Assignee user deactivated | The task shows "Unassigned" and joins the hiring manager's Needs you. |
| Template edited after onboarding started | The copies are unchanged (D8). |
| Role works with minors, check not Cleared | Hired is refused (E06). Onboarding cannot start before Hired. |
| Legal hold on the application | No effect on onboarding. Purge is already exempt (D3). |
| Cron runs twice in a day | `reminders_sent` makes each reminder send once (E08-REQ-51). |
| "Close this role" ticked, then close-out cancelled | The candidate stays Hired; the role stays Open or On Hold; the role page still offers Filled. |
| Hired twice for different roles | Warned (E08-REQ-06). Each application has its own onboarding. |

## Instrumentation

| Measure | Record | Read where, by whom |
|---|---|---|
| Ready on day one (OKR-4) | `onboarding_task` due dates and states at the start date | Onboarding readout on the profile at the start date, hiring manager |
| Welcome sent and opened | `message` rows of kind welcome; applicant-link open events (existing access events) | Profile timeline |
| Every access recorded (INV-9) | Events listed per story (`onboarding.*`) | Access log, admin |

## Seams

| Other side | What crosses | Owner |
|---|---|---|
| E02 moves and outcomes | The Hired outcome. This epic adds the start date to the same action. | E02, built; `src/hiring/moves.ts` |
| E06 safeguards and retention | The minors gate (unchanged); the retention clock gains the Hired exemption | E06, built; `src/hiring/safeguards.ts`, `src/hiring/retention.ts` |
| E04 applicant link | Token mechanics and the `(apply)/my` pages, extended with a Welcome view | E04, built; `src/hiring/applicant-links.ts` |
| E05 messages | Send-and-record, templates, fill-ins, Failed with Try again | E05, built; `src/comms/` |
| E07 Needs you, Settings, profile sections | New reason; Settings tab; profile section | E07; this epic builds after it |
| Cron | A third cron job (reminders) beside the text sweep and purge | Platform; `worker.ts`, `wrangler.jsonc` |
| Exports | Onboarding added to both exports | E06, built; `src/records/*` |

## Changes to the parent

- Adds CAP-11 Onboarding, E08 in the Epic map, and OKR-4 Ready on day one (proposed bands).
- Scope: onboarding moves from Later to Planned now. Basic staff records stay out. Offer letters stay in Word.
- INV-6: a Hired application is exempt from the applicant purge until OQ-4 is answered.
- Shared nouns: **Onboarding**, **Onboarding template**, **Onboarding task**. **Message** gains kinds welcome and welcome reminder. **Candidate step** is unchanged.

## Chunky story slice map

| Story | Outcome | Journeys | Size |
|---|---|---|---|
| **1 — A clean Hired step** | Hired asks for the start date, offers to close the role and warns on a repeat hire; the minors gate first | E08-UJ-1 | M |
| **2 — Hired records kept** | A Hired application leaves the purge, with a clear label | — | S |
| **3 — Onboarding checklist templates** | Settings → Onboarding: templates, tasks, starter template, attached files | E08-UJ-2 | M |
| **4 — Start onboarding** | Copy a template onto a hire, edit their list, tick and skip tasks, Ready readout, export | E08-UJ-3, E08-UJ-5 | M |
| **5 — Welcome page** | Welcome details, Send welcome, the new hire's Welcome view | E08-UJ-3, E08-UJ-4 | M |
| **6 — The new hire's own tasks** | Acknowledge, upload, give details, tick | E08-UJ-4 | M |
| **7 — Due tasks and reminders** | Needs-you reason, home list, two reminder emails by daily job | E08-UJ-5 | M |

**Build order.** 1 first, because it creates `onboarding`. 2 and 3 can run beside 1. 4 needs 1 and 3. 5 needs 4. 6 needs 5. 7 needs 4 (Needs you) and 5 (messages).

| Story | Items |
|---|---|
| 1 | E08-REQ-01 to 09, 54 to 58 |
| 2 | E08-REQ-10 to 13, 54; INV-6 |
| 3 | E08-REQ-14 to 21, 54, 58 |
| 4 | E08-REQ-22 to 32, 54 to 56; INV-7; OKR-4 |
| 5 | E08-REQ-33 to 39, 54, 58; INV-2, INV-3, INV-8 |
| 6 | E08-REQ-40 to 46, 54; INV-8 |
| 7 | E08-REQ-47 to 53, 54, 57; OKR-4 |

## Open questions

None. All eight (E08-OQ-1 to E08-OQ-8) were answered on 2026-12-15: the hiring manager accepted each recommendation as written. They are recorded as D14 to D17 above, and in D10 to D13.

| ID | Question | Answer (hiring manager, 2026-12-15) |
|---|---|---|
| E08-OQ-1 | Who can be a task assignee? | Dashboard users, the hiring manager role, or the new hire (D14) |
| E08-OQ-2 | What may the new hire give? | Preferred name, mailing address, one emergency contact; nothing else (D12) |
| E08-OQ-3 | When does the welcome link end? | 30 days after the start date (D13) |
| E08-OQ-4 | Automatic reminders to the new hire? | Yes, two: 7 and 2 days before the start, about the hire's own tasks only (D10) |
| E08-OQ-5 | Staff reminders? | Needs you only (D11) |
| E08-OQ-6 | "Close this role" ticked by default? | Yes (D15) |
| E08-OQ-7 | OKR-4 bands | Accepted (D16) |
| E08-OQ-8 | Scope of the purge exemption | The whole Hired record (D17) |
