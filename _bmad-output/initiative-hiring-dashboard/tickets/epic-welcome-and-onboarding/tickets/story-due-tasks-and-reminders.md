---
id: 7
type: story
title: "Due tasks and reminders"
parent: epic-welcome-and-onboarding
covers: [E08-REQ-47, E08-REQ-48, E08-REQ-49, E08-REQ-50, E08-REQ-51, E08-REQ-52, E08-REQ-53, E08-REQ-54, E08-REQ-57]
okrs: [OKR-4]
invariants: [INV-5, INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
after: [4, 5]
refined: true
hitl: false
risk: medium
---

# Due tasks and reminders

## Description

Staff see their onboarding tasks due this week in Needs you, the home page lists onboardings not yet Ready, and the new hire gets two reminder emails before the start.

**Lane:** O. **Size:** M. **Data:** Yes: `reminders_sent` on `onboarding`; `message_kind` value `welcome_reminder`; starter template. **Personal data:** Yes, low: reminder emails to the new hire.
**Screens:** Needs-you home; roles home onboarding list; profile messages (reminders).

## Requirements

- **E08-REQ-47 — Needs you:** The hiring dashboard shall add a Needs-you reason "Onboarding task due" for a staff task assigned to the user, or to the hiring manager role, that is Open and due within 7 days or overdue.
- **E08-REQ-48 — Home list:** The Needs-you home shall list each onboarding that is not Ready, with "N tasks due this week" and the start date.
- **E08-REQ-49 (OKR-4) — Hire reminders:** WHILE onboarding is not cancelled and the new hire has Open tasks due on or before the start date, the hiring dashboard shall email the new hire a reminder 7 days and 2 days before the start date. It uses an editable "Welcome reminder" template, recorded as a message (kind welcome_reminder).
- **E08-REQ-50 — No reminder when done:** The hiring dashboard shall send no reminder when the new hire has no Open tasks due by the start date. It shall send none after the start date.
- **E08-REQ-51 — Once only:** The hiring dashboard shall send each reminder at most once per onboarding, even if the job runs twice.
- **E08-REQ-52 — Daily job:** Reminders shall run in a daily cron job with a job token, like the purge (story 6.7), at a time the church chooses (08:00 church time).
- **E08-REQ-53 — Failed send:** IF a reminder fails, THEN the hiring dashboard shall show it Failed on the profile with Try again, as for any message.
- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).
- **E08-REQ-57 — No candidate messages changed:** This epic shall not change the decision batch, the 14-day flag or any E05 message rule. Hired applications remain outside the 14-day flag.

## Invariants & Boundaries

- Binding invariants: `INV-5`, `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_welcome_reminders.sql (new)`
- `src/hiring/needs-you.ts (onboarding reason)`
- `src/access/needs-you.ts`
- `app/(staff)/needs-you/needs-you-home.tsx`
- `src/hiring/onboarding-reminders.ts (new)`
- `app/internal/onboarding-reminders/route.ts (new, job token)`
- `worker.ts and wrangler.jsonc (third cron)`
- `src/comms/starter-templates.ts (reminder template)`
- `tests/integration/onboarding-reminders.test.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-47 | Task due in 5 days, assigned to me | Needs-you reason | Integration |
| E08-REQ-49 | 7 days before start, 2 Open hire tasks | One reminder message recorded | Integration |
| E08-REQ-50 | No Open hire tasks | No reminder | Integration |
| E08-REQ-51 | Job runs twice | Still one reminder | Integration |
| E08-REQ-53 | Email service refuses | Failed with Try again | Integration |

Verify: On the preview, set a test hire's start date 7 days out with an open hire task, run the reminder job, and see the reminder arrive in your inbox and on the profile.

### Safari and iPhone check (person, on the preview)

On the preview, set a test hire's start date 7 days out with an open hire task, run the reminder job, and see the reminder arrive in your inbox and on the profile.

## References

- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md
- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, sections Requirements, Data and Rules
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E08-OQ-4 — two automatic reminders to the hire (D10).
- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E08-OQ-5 — staff see Needs you only (D11).
