---
type: epic
title: "UX overhaul"
parent: initiative-hiring-dashboard
covers: [CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-10]
okrs: [OKR-1, OKR-2, OKR-3]
invariants: [INV-1, INV-2, INV-4, INV-5, INV-6, INV-8, INV-9]
sources: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards-retrospective.md]
companions: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: []
refined: true
risk: high
---

# UX overhaul

## Description

The hiring dashboard was built quickly, one epic and one screen at a time, and it has become hard to use. This epic rebuilds how the existing features are presented, following Sally's [UX review](../../ux-overhaul/ux-overhaul-review.md) and its [wireframes](../../ux-overhaul/wireframes.html). It adds four things:

- a "Needs you" home
- a profile in three sections with one timeline
- dialogs that finish a decision in one step
- phone-first lists and header

It also gathers the admin pages into one Settings page. It adds no data and changes no rule.

## Outcome

The hiring manager sees what needs them on one screen and reads a candidate on the first screen. They decide, and tell the candidate, in one dialog. They can do all of this on an iPhone.

## OKRs

These are the initiative's OKRs. This epic protects them and adds no new measure.

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Applicants acknowledged within 1 business day | per PRD | 90% | 100% | 100% within 1 hour | email log at each hire's close | 17 (apply on phone) |
| OKR-2 | Applicants told the decision within 5 business days | per PRD | 90% | 100% | 100% within 2 business days | email log at each hire's close | 5, 6, 10, 13 |
| OKR-3 | Applicant documents emailed as attachments | per PRD | ≤ 3 | 0 | 0 | count at each hire's close | 7, 15 |

## Invariants

These come from the initiative PRD and bind every story:

- **INV-1 — Shared by choice**
- **INV-2 — Dead links stay dead**
- **INV-4 — Process is clear**
- **INV-5 — Nobody left hanging**
- **INV-6 — Kept one year**
- **INV-8 — Applicant sees own only**
- **INV-9 — Every access recorded**

Epic-wide rules:

- No story adds a migration, a table or a column.
- The access log stays append-only, votes stay append-only, notes are never deleted, and legal holds and purge are unchanged.
- Permissions in `src/identity/permissions.ts` are unchanged.
- The "Never" list holds: no scoring, and no AI ranking. The rating never orders or picks work.

## Requirements

- **E07-REQ-01 — Waiting wording:** Wherever the 14-day no-contact flag shows, the hiring dashboard shall word it "No reply in N days"; the Roles home count shall read "N with no reply in 14+ days".
- **E07-REQ-02 — Source column:** The role page's Source column shall show the application's source text, and the candidate list shall not show the origin badge.
- **E07-REQ-03 — Step progress:** The role page's Steps column shall show completed steps as "N of M done" and, when any step is sent but not done, "· K sent".
- **E07-REQ-04 — Page eyebrows:** The hiring dashboard shall show no page eyebrow other than a breadcrumb on staff pages; "Staff home", "Hiring manager" and "Messages" eyebrows shall be removed.
- **E07-REQ-05 — Committee link wording:** The hiring dashboard shall label share links "Committee link" in staff page headings, chips and buttons; routes, events and data keep their names.
- **E07-REQ-06 — Roles address:** WHEN a staff user opens /roles, the hiring dashboard shall show the Roles list that / shows today, with the same permissions and audit event.
- **E07-REQ-07 — Roles links:** Every "Roles" breadcrumb and the Roles navigation link shall point to /roles.
- **E07-REQ-08 — Applicant step names:** The job page and the applicant page shall show each candidate step's title without a "(Questionnaire)", "(Intro video)" or "(Assessments)" suffix.
- **E07-REQ-09 — Header content:** The profile header shall show the name, the stage or the outcome with its reason, the rating as a dropdown, and the last contact.
- **E07-REQ-10 — Three actions:** The profile header shall show Move ▾ (or Reopen…), Message and Note to users with the matching permission, and no other buttons.
- **E07-REQ-11 — Message action:** WHEN a user selects Message, the hiring dashboard shall open the existing send-message dialog without scrolling the page.
- **E07-REQ-12 — Note action:** WHEN a user selects Note, the hiring dashboard shall open a note composer in a dialog, or a bottom sheet below 760px, that saves through the existing note action.
- **E07-REQ-13 — More menu:** The ⋯ More menu shall hold Edit details, Records and legal hold, Download record (ZIP), Setup version, Committee links, and Other applications, each shown only with its permission.
- **E07-REQ-14 — Danger group:** The ⋯ More menu shall end with a separated group holding Archive… (candidate.archive) and Delete permanently… (candidate.delete).
- **E07-REQ-15 — Destructive button:** The Delete permanently dialog shall style its confirm button in Clay with white bold text, keeping the typed-name check.
- **E07-REQ-16 — Archived read-only:** WHILE a candidate is archived, the profile shall hide every write control except Unarchive and say "Archived. Read-only until you unarchive."
- **E07-REQ-17 — Open by address:** WHEN the profile address carries open=message, open=note or open=move, the hiring dashboard shall open that dialog on load for a user allowed to use it.
- **E07-REQ-18 — Phone actions:** Below 760px, the hiring dashboard shall show Move, Message and Note in a bar fixed to the bottom, each at least 44px tall.
- **E07-REQ-19 — Cards removed:** The profile shall no longer show the Records card, the On share links chips or the Setup version line outside the More menu.
- **E07-REQ-20 — Three tabs:** The profile shall show three tabs, Overview, Application and Activity, with Overview selected by default.
- **E07-REQ-21 — Tab in address:** WHEN a user picks a tab, the hiring dashboard shall keep it in the address (tab=) so reload and back return to it.
- **E07-REQ-22 — Overview:** The Overview tab shall show the first document with Open, the application and questionnaire answers, the latest three notes with Add note, the Writeup, Committee and Background check.
- **E07-REQ-23 — Application:** The Application tab shall show Details, Documents, one Steps and assessments card, and the application form answers.
- **E07-REQ-24 — Steps and assessments:** The Steps and assessments card shall show each step's status and send action, and under the assessments step its recorded results and Record result.
- **E07-REQ-25 — Activity:** The Activity tab shall show the profile's history with its entry count in the tab label.
- **E07-REQ-26 — Phone tabs:** Below 760px, the tab bar shall scroll sideways when it does not fit and keep the selected tab in view.
- **E07-REQ-27 — Writeup gate:** The Overview shall show the Writeup once the application has left the first stage of its own setup version, or when a writeup exists.
- **E07-REQ-28 — Committee gate:** The Overview shall show Committee once the application is in the last four stages of its setup version, or when feedback or a vote exists.
- **E07-REQ-29 — Check gate:** On a works-with-minors role, the Overview shall show Background check once the application is in the last two stages, or when a status is set.
- **E07-REQ-30 — Ended shows all:** WHILE an application has an outcome, the Overview shall show every section that holds data.
- **E07-REQ-31 — Show all sections:** WHEN a user turns on Show all sections in ⋯ More, the hiring dashboard shall show every section for every profile in that browser until turned off.
- **E07-REQ-32 — Needs-you line:** The profile header shall show the application's Needs-you reasons from story 7.5 with each reason's action.
- **E07-REQ-33 — Instant check badge:** WHEN a user changes the background-check status, the checklist badge shall update at once and show Saving… until the save returns.
- **E07-REQ-34 — Check badge failure:** IF the background-check save fails, THEN the checklist shall restore the previous status and badge and show the existing error box.
- **E07-REQ-35 — One list:** The Activity tab shall list notes, messages, logged contacts, committee feedback, votes, moves, documents and steps in one list, newest first.
- **E07-REQ-36 — Once each:** The Activity tab shall show each event once: a sent message or a note shall not also appear as a separate history row.
- **E07-REQ-37 — Filters:** The Activity tab shall offer All, Notes, Messages and Changes filters, with All selected by default.
- **E07-REQ-38 — Message rows:** WHEN a user expands a message row, the hiring dashboard shall show the stored message and its existing Retry or Resend action.
- **E07-REQ-39 — Log contact:** The Activity tab shall offer Log contact at its top to users with message.send.
- **E07-REQ-40 — Author edits:** The Activity tab shall keep Edit on a note for its author only.
- **E07-REQ-41 — Stuck link message:** IF a message holding a personal link was never confirmed, THEN its row shall read "We couldn't confirm this email arrived. It held <first name>'s personal link, so we don't resend it."
- **E07-REQ-42 — New link action:** WHEN a user selects Send a new step email on that row, the hiring dashboard shall run the existing send-again action for that step.
- **E07-REQ-43 — Cards removed:** The profile shall no longer show the Messages card, the Notes card list or the History card.
- **E07-REQ-44 — Committee follow-up:** WHEN a user records a Recommended committee vote and the role has the offered stage, the dialog shall show "Also move to <stage>", ticked by default.
- **E07-REQ-45 — Consistory follow-up:** WHEN a user records an Approved consistory vote, the dialog shall show "Also record the hire", ticked by default, with an editable prefilled reason.
- **E07-REQ-46 — Hire blocked:** IF the background check blocks the hire, THEN the dialog shall untick and disable "Also record the hire" and say why.
- **E07-REQ-47 — Two recorded actions:** WHEN the box is ticked, the hiring dashboard shall record the vote, then the move or hire, as two separate access-checked actions.
- **E07-REQ-48 — Follow-up failure:** IF the vote saves and the follow-up fails, THEN the dialog shall say the vote was recorded and show the follow-up's error with Try again.
- **E07-REQ-49 — Corrections untouched:** WHEN a user corrects a vote, the dialog shall offer no follow-up.
- **E07-REQ-50 (OKR-2) — Tell choice:** WHEN a user with message.send declines a candidate with an email address, the dialog shall offer "Send the decision message now" (default) or "Add to the decision batch".
- **E07-REQ-51 — Prefilled message:** WHILE "Send now" is chosen, the dialog shall show the Not moving forward template, filled for the candidate and editable.
- **E07-REQ-52 — Order:** WHEN the user confirms, the hiring dashboard shall record the decline first, then send the message through the existing send action.
- **E07-REQ-53 — Send failure:** IF the decline saves and the send fails, THEN the dialog shall keep the decline and show the send error with Retry.
- **E07-REQ-54 — No email:** IF the candidate has no email address, THEN the dialog shall omit the choice and say "No email address — log a contact when you tell them."
- **E07-REQ-55 — Batch choice:** WHEN the user picks "Add to the decision batch", the hiring dashboard shall send nothing and leave the candidate in the Not told list.
- **E07-REQ-56 — Optional forward reason:** WHEN the target stage comes later in the application's own setup version, the hiring dashboard shall accept a move with no reason.
- **E07-REQ-57 — Reason kept elsewhere:** The hiring dashboard shall still require a reason for a backward move, Decline, Withdrew, Record hire and Reopen.
- **E07-REQ-58 — Stored empty:** WHEN a forward move has no reason, the hiring dashboard shall store the history reason as null and show "moved to <stage>" with no quote.
- **E07-REQ-59 — New:** The hiring dashboard shall mark an open application New when it is in its first stage with no rating and no note.
- **E07-REQ-60 — No reply:** The hiring dashboard shall mark an open application No reply when its 14-day no-contact flag is on.
- **E07-REQ-61 — Step returned:** The hiring dashboard shall mark Step returned when a candidate step was completed after the application's newest history entry by a staff user.
- **E07-REQ-62 — Vote waiting:** The hiring dashboard shall mark Next step waiting when the current committee vote is Recommended before the offered stage, or the consistory vote is Approved without an outcome.
- **E07-REQ-63 (OKR-2) — Not told:** The hiring dashboard shall mark Not told when an application needs a decision message by the rule of E05-REQ-32.
- **E07-REQ-64 — Check pending:** On a works-with-minors role, the hiring dashboard shall mark Background check pending in the last two stages while the check is not Cleared.
- **E07-REQ-65 — Archived left out:** The hiring dashboard shall give archived applications no reasons.
- **E07-REQ-66 — No ranking:** The hiring dashboard shall never use the rating to order or choose Needs-you rows.
- **E07-REQ-67 — Access:** The hiring dashboard shall read reasons only through the data access layer, recording access events with ids, enums and counts only.
- **E07-REQ-68 — Role list:** The role page shall show a Needs you column with each reason as a chip, and a "Needs you (N)" filter.
- **E07-REQ-69 — Phone rows:** Below 760px, the role page shall show each candidate as two lines: name and rating, then stage and the Needs-you chip or last contact.
- **E07-REQ-70 — No sideways scroll:** At 390px wide, the role page shall not scroll sideways.
- **E07-REQ-71 — Laptop columns:** At 760px and wider, the list shall show Name, Stage, Rating, Needs you, Last contact and Added by default.
- **E07-REQ-72 — Columns menu:** The list shall offer Columns ▾ to show Docs, Steps, Source and Votes, remembered in that browser.
- **E07-REQ-73 — One filter:** The list shall replace the filter chips with one Showing ▾ menu holding Active, each stage, Ended, All and Archived (when any).
- **E07-REQ-74 — Default All:** WHEN a user opens a Filled or Closed role, the list shall default to All, grouped Hired, Declined, Withdrew.
- **E07-REQ-75 — Hide tools:** WHILE a role is Filled or Closed, the role page shall hide Add candidate, Import candidates and Share with committee.
- **E07-REQ-76 — Landing:** WHEN a user with candidate.manage opens /, the hiring dashboard shall show Needs you; WHEN any other staff user opens /, it shall redirect to /roles.
- **E07-REQ-77 — Grouped:** Needs you shall group rows by role, each group headed by the role title, status and "N active · M need you".
- **E07-REQ-78 — Rows:** Each row shall show the person, their reason chips and one action link for the first reason.
- **E07-REQ-79 — Actions:** The action links shall open the profile with open=message, open=move or tab=overview, or the decision batch page for Not told.
- **E07-REQ-80 (OKR-2) — Ended roles:** For a Filled or Closed role with Not told applications, Needs you shall show one row "N not told" with Send decision messages.
- **E07-REQ-81 — Empty:** WHEN nothing needs the user, Needs you shall say "Nothing needs you right now." and link each open role.
- **E07-REQ-82 — Navigation:** The header shall show Needs you as the first navigation item to users with candidate.manage.
- **E07-REQ-83 — Role menu:** The role header shall show a ⋯ menu with Change status…, Setup, Import candidates, Share with committee, Send decision messages and View public page, each shown only when it applies.
- **E07-REQ-84 — Tabs:** The role page shall show tabs Candidates, Committee link and Setup.
- **E07-REQ-85 (OKR-3) — Committee tab:** The Committee link tab shall hold the role's links with create, edit candidates and revoke, and the share-links card shall leave the Candidates tab.
- **E07-REQ-86 — Viewer list:** The Committee link tab shall list each viewer name once with open count, first open and last open.
- **E07-REQ-87 — Batch any time:** The decision batch page shall open for an Open or On hold role whenever any application needs a decision message.
- **E07-REQ-88 — Select:** The list shall let users with share_link.manage tick open candidates and show "N selected · Share with committee".
- **E07-REQ-89 (OKR-3) — Prefilled:** WHEN the user selects Share with committee, the create-link dialog shall open with the ticked candidates chosen.
- **E07-REQ-90 — Add to link:** The selection bar shall also offer adding the ticked candidates to an existing active link.
- **E07-REQ-91 — Copy once:** WHEN a link is created, the hiring dashboard shall copy its address and show it once with a Copied confirmation.
- **E07-REQ-92 — Notes to write:** WHEN an interviewer opens /roles, the hiring dashboard shall list open, unarchived applications past their first stage on which that user wrote no note since the current stage began.
- **E07-REQ-93 — Link:** Each row shall link to the profile with open=note.
- **E07-REQ-94 — One row:** Below 760px, the staff header shall be one row of at most 64px with the wordmark, a search button and a menu button.
- **E07-REQ-95 — Menu:** WHEN a user opens the menu, the hiring dashboard shall show the navigation, the user's name and app role, and Sign out.
- **E07-REQ-96 — Search:** WHEN a user taps the search button, the hiring dashboard shall show a full-width search field with focus.
- **E07-REQ-97 — Banner:** Below 760px, the test-data banner shall read "Test data only" on one line.
- **E07-REQ-98 — Laptop:** At 760px and wider, the header shall keep inline navigation and search, with Sign out inside a name ▾ menu.
- **E07-REQ-99 — Accessible:** The menu and search buttons shall have accessible names, trap focus while open and close on Escape.
- **E07-REQ-100 — Nav:** The header shall show one Settings item to users allowed at least one settings tab, and no Templates, Records, Users or Access log items.
- **E07-REQ-101 — Tabs:** Settings shall show the tabs Message templates, Records and holds, Users and Access log, each only with its permission.
- **E07-REQ-102 — Old addresses:** WHEN a user opens /templates, /records, /users or /access-log, the hiring dashboard shall redirect to the matching Settings tab.
- **E07-REQ-103 — Access log pages:** The Access log tab shall show 50 events per page, grouped by day, keeping its filters.
- **E07-REQ-104 — Interviewers:** The header shall show no Settings item to interviewers.
- **E07-REQ-105 — Church-time purge date:** The hiring dashboard shall show each purge date as the Central-time date on which the daily purge will run for that record.
- **E07-REQ-106 — Hold links:** Records and holds shall link each candidate hold to the candidate's newest application and each role hold to the role.
- **E07-REQ-107 — Archived in refusal:** IF a stage cannot be removed and archived candidates are in it, THEN the refusal shall give the archived count and link the role's Archived filter.
- **E07-REQ-108 (OKR-1) — Sticky Apply:** Below 760px, the job page shall show a fixed Apply button that scrolls to the form, hidden once the form is in view.
- **E07-REQ-109 — Order:** The job page shall show the description, a short How it works with a See all steps disclosure, then the form.
- **E07-REQ-110 — Process before submit:** The job page shall keep the full hiring process and the role's steps on the page before Submit, one tap away (INV-4).
- **E07-REQ-111 — Applied date:** The applicant page shall say "You applied <date>" under the role title.
- **E07-REQ-112 — Process collapsed:** The applicant page shall collapse The hiring process by default, with Show.
- **E07-REQ-113 — Two columns on a laptop:** At 1100px and wider, the Overview tab shall show two columns: the first document, answers and notes on the left, and a side panel on the right with contact details, applied date with days since, source and steps done.
- **E07-REQ-114 — PDF shown inline:** WHEN the first document is a PDF and the screen is 1100px or wider, the Overview shall show it inline in a frame at least 640px tall, with Open; other file types and narrower screens keep the Open link.
- **E07-REQ-115 — Stage strip:** The profile header shall show the stages of the application's setup version in order with the current one marked, and below 760px one line, "Stage <n> of <total> · <name>"; the strip shall not move anyone.
- **E07-REQ-116 (OKR-2) — Previous and next:** The profile header shall show "<n> of <total>" with Previous and Next, which open the neighbouring candidates in the role page list the user came from, with its sort and Showing filter.
- **E07-REQ-117 — List carried:** WHEN a user opens a profile from the role page, the hiring dashboard shall carry the list's sort and filter in the profile address, and without them use the role page's default order.
- **E07-REQ-118 — Tab kept:** WHEN a user selects Previous or Next, the hiring dashboard shall open the neighbour on the same profile tab, and on the first or last candidate shall disable that button.
- **E07-REQ-119 — Five steps:** The role Setup tab shall show five steps in order, Details, Application, Stages, Candidate steps and Review and open, with one step shown at a time and the step kept in the address (step=).
- **E07-REQ-120 — Step list:** At 1100px and wider, the Setup tab shall list the five steps down the left side, each with a done mark worked out from the role's saved setup, and any step opens with one click.
- **E07-REQ-121 — Phone steps:** Below 1100px, the Setup tab shall show "Step <n> of 5 · <name>" above the step, with a menu that lists all five steps.
- **E07-REQ-122 — Next and back:** Each step shall end with Back and Save and continue, which saves the step through its existing action and opens the next step only when the save succeeds.
- **E07-REQ-123 — Finish later:** WHILE a role is Draft, each step shall offer Save and finish later, which saves the step and returns to the Roles list with the role still Draft.
- **E07-REQ-124 — Application step:** The Application step shall hold Take applications online, the public description, the application form questions and a link to preview the public job page.
- **E07-REQ-125 — Review and open:** The Review and open step shall list each step with a short summary and an Edit link, and WHILE the role is Draft offer Open the role through the existing status change.
- **E07-REQ-126 — Open blocked:** IF a required step is not done when a user selects Open the role, THEN the hiring dashboard shall name the missing step and link to it, and leave the role Draft.
- **E07-REQ-127 — After opening:** WHILE a role is not Draft, the steps shall act as sections: any step opens directly, Save and finish later is hidden, and setup-version rules and refusals stay as today.
- **E07-REQ-128 — New role lands:** WHEN a user creates a role, the hiring dashboard shall open its Setup tab at the Details step.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** (Lane 0) | One vocabulary and a /roles address | E07-REQ-01–E07-REQ-08 | INV-4, INV-9 | — |
| **8** (Lane A) | Profile header with three actions and a More menu | E07-REQ-09–E07-REQ-19 | INV-9 | — |
| **9** (Lane A) | Profile in three sections | E07-REQ-20–E07-REQ-26, E07-REQ-113–E07-REQ-114 | INV-9 | — |
| **11** (Lane A) | Profile follows the stage | E07-REQ-27–E07-REQ-34, E07-REQ-115 | INV-9 | — |
| **10** (Lane A) | One activity timeline | E07-REQ-35–E07-REQ-43 | INV-9 | OKR-2 |
| **12** (Lane A) | Record a vote and finish the step | E07-REQ-44–E07-REQ-49 | INV-9 | — |
| **13** (Lane A) | Decline and tell in one dialog | E07-REQ-50–E07-REQ-55 | INV-9 | OKR-2 |
| **14** (Lane A) | Forward moves without a typed reason | E07-REQ-56–E07-REQ-58 | INV-9 | — |
| **20** (Lane A) | Previous and next candidate | E07-REQ-116–E07-REQ-118 | INV-9 | OKR-2 |
| **5** (Lane B) | Needs-you rules | E07-REQ-59–E07-REQ-68 | INV-5, INV-9 | OKR-2 |
| **4** (Lane B) | Candidate list fits an iPhone | E07-REQ-69–E07-REQ-73 | — | — |
| **2** (Lane B) | Ended roles open on every candidate | E07-REQ-74–E07-REQ-75 | — | — |
| **6** (Lane B) | Needs-you home | E07-REQ-76–E07-REQ-82 | INV-9 | OKR-2 |
| **7** (Lane B) | Role menu and committee link tab | E07-REQ-83–E07-REQ-87 | INV-1, INV-2, INV-9 | OKR-3 |
| **15** (Lane B) | Share selected candidates | E07-REQ-88–E07-REQ-91 | INV-1, INV-9 | OKR-3 |
| **18** (Lane B) | Interviewer notes to write | E07-REQ-92–E07-REQ-93 | INV-9 | — |
| **3** (Lane C) | Compact header on iPhone | E07-REQ-94–E07-REQ-99 | — | — |
| **16** (Lane C) | One Settings page | E07-REQ-100–E07-REQ-104 | INV-9 | — |
| **19** (Lane C) | Records dates, hold links and clearer refusals | E07-REQ-105–E07-REQ-107 | INV-6, INV-9 | — |
| **17** (Lane C) | Apply on iPhone in fewer scrolls | E07-REQ-108–E07-REQ-112 | INV-4, INV-8 | OKR-1 |
| **21** (Lane D) | Role setup in steps | E07-REQ-119–E07-REQ-128 | INV-9 | — |

## Lanes for parallel building

Story 1 merges first, alone, because it changes wording in files every lane owns. After that, three builders can work at once, one per lane. Each lane builds its stories in the order shown and owns the files listed. A story touches another lane's file only where its `after` says so.

| Lane | Stories, in order | Files the lane owns |
| --- | --- | --- |
| **0 (serial, first)** | 1 | Wording edits across pages; the new `app/(staff)/roles/page.tsx` |
| **A — candidate profile** (top pains: profile too long, too many clicks to decide) | 8 → 9 → 11 → 10 → 12 → 13 → 14 → 20 | `app/(staff)/roles/[roleId]/applications/[applicationId]/**`, `src/hiring/moves.ts`, `src/access/moves.ts` |
| **B — lists, home and role page** (top pains: no to-do list, iPhone) | 5 → 4 → 2 → 6 → 7 → 15 → 18 | `app/(staff)/page.tsx`, `app/(staff)/roles/page.tsx`, `app/(staff)/needs-you/**`, `app/(staff)/roles/[roleId]/page.tsx`, `candidate-list.tsx`, `role-header.tsx`, `status-menu.tsx`, `share-links-card.tsx`, `committee/**`, `decisions/**`, `src/hiring/needs-you.ts`, `src/access/needs-you.ts`, `src/access/roles.ts`, `src/access/messages.ts` (decision-batch gate only) |
| **C — header, Settings, applicant pages, records** (top pain: iPhone) | 3 → 16 → 19 → 17 | `app/(staff)/layout.tsx`, the header components, `app/globals.css`, `app/(staff)/settings/**` and the old `templates/`, `records/`, `users/` and `access-log/` folders, `app/(staff)/format.ts`, `app/(apply)/**`, `app/(staff)/roles/[roleId]/setup/**`, `src/hiring/roles.ts` |
| **D — after A, B and C** (decision D8) | 21 | `app/(staff)/roles/[roleId]/setup/**` (taken over from lane C, which is finished), `app/(staff)/roles/new-role-dialog.tsx` (landing only) |

**Cross-lane waits:**

- **21 (lane D) starts after lanes A, B and C are finished** (after 20, 18 and 17), so a builder works on setup alone.
- **11 (lane A) waits on 5 (lane B)**, because it uses the Needs-you rules for the header line.
- **20 (lane A) adds one thing to `candidate-list.tsx` (lane B):** the profile link carries the list's query. Build it after lane B's story 15 so the two do not collide.
- **6 (lane B) waits on 16 (lane C)**, because it adds the Needs you item to `app/(staff)/layout.tsx`, which lane C owns.

**Shared files:**

- `app/(staff)/roles/badges.tsx` and `app/(staff)/roles/ui.tsx`: after story 1, lanes may only add new exports, never change existing ones.
- Each lane updates its own e2e specs. Before a story merges, its builder runs the **full** Playwright suite, not just their own specs (Epic 6 retrospective F-P3).

## Done when

- On the preview, a hiring manager signs in on an iPhone in Safari and does each of these without sideways scrolling:
  - sees Needs you first
  - opens a flagged candidate
  - reads the resume, answers and notes on the first screen
  - declines the candidate and sends the decision message in one dialog
- The vote, move and hire for a finalist take one dialog per vote. The history and access log record each action separately (INV-9).
- Templates, Records, Users and Access log live under Settings. Old addresses redirect.
- No migration was added. `npm test`, typecheck, lint and the full e2e suite pass.
- The hiring manager records a dated Safari and iPhone check for every story, as earlier epics did.

## Boundaries

- Non-goal: new features beyond the review. Bulk "Move to…" for a selection is parked (story 15).
- Non-goal: changing any rule, permission or data. Story 14 relaxes one input check (the forward-move reason), as decided by the hiring manager.
- Non-goal: the acknowledgment and step emails' wording.
- Touch point: the decision batch from Epic 5 is reused, and story 7 opens it to Open and On hold roles. Owner: epic-candidate-messages.
- Touch point: archive and delete from Epic 6 story 11 are moved, not changed. Owner: epic-records-and-safeguards.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, sections Invariants and Scope (Never)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, sections 4, 5, 6, 8, 9, 11
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states
- retro — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards-retrospective.md, F-R8 and Q5

## Notes

- Decision: 2026-12-15 — the hiring manager accepted D1–D7 as recommended and decided D0 (Settings). Recorded in review §9.
- Decision: 2026-12-15 — the hiring manager's top pains, in their words: the profile is too long, there's no to-do list, deciding takes too many clicks, and it's hard to use on an iPhone. Lanes A and B start with the stories that hit these.
- Decision: 2026-12-15 (Sofia, at BMad HQ's request) — each review slice is one story, not merged into a few chunky journeys. That is smaller than the usual slicing, but it lets two or three builders work in parallel with clear file ownership. Slice 19 (Epic 6 deferrals) is split: R3 goes into story 11, R4 into story 10, and R1, R2 and R5 stay in story 19.
- Decision: 2026-12-15 (Sofia) — story ids keep the review's slice numbers, so the review and the tickets match. Build order is the table order in `tickets/tickets.toml`.
- Decision: 2026-12-15 (Sally) — the stage-aware profile counts stage positions in each application's own setup version (story 11).
- Decision: 2026-12-15 — D8, the hiring manager chose a stepped role setup, built after the rest of Epic 7 as story 21 (review §9 and §12.4).
- Parked: bulk "Move to…" on a selection (review §5.3). Revisit after story 14.
- Assumption: "Step returned" means a step completed after the application's newest staff history entry (story 5). The builder confirms the actor field.
- Checks owed (2026-12-16): all 21 stories (7.1 to 7.21) are merged and marked built. Every one still owes its dated Safari and iPhone check, and the Done-when iPhone walk-through is owed too (see the [Safari and iPhone checklist](../../../../docs/checklists/safari-iphone-checks.md)). The hiring manager skipped these for now; each story is marked done once its check is recorded.
