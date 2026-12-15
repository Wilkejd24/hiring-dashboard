---
id: 5
type: story
title: "Welcome page"
parent: epic-welcome-and-onboarding
covers: [E08-REQ-33, E08-REQ-34, E08-REQ-35, E08-REQ-36, E08-REQ-37, E08-REQ-38, E08-REQ-39, E08-REQ-54, E08-REQ-58]
okrs: []
invariants: [INV-2, INV-3, INV-8, INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
after: [4]
refined: true
hitl: false
risk: medium
---

# Welcome page

## Description

The hiring manager fills in the welcome details and sends the new hire a private link to a phone-friendly welcome page: when, where, who to ask for, what to bring and the first-day schedule.

**Lane:** O. **Size:** M. **Data:** Yes: welcome fields on `onboarding`; `message_kind` value `welcome`; starter template "Welcome". **Personal data:** Yes, low: the new hire's email is used to send the link; logistics only.
**Screens:** Hired profile: welcome details editor and Send welcome; applicant page `(apply)/my` Welcome view.

## Requirements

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
- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).
- **E08-REQ-58 — Copy:** No UI copy shall name a vendor or a real person. Fill-ins follow E05 (`{first name}`, `{role title}`, `{sender name}`), plus `{start date}` and `{welcome link}`.

## Invariants & Boundaries

- Binding invariants: `INV-2`, `INV-3`, `INV-8`, `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_welcome.sql (new)`
- `src/hiring/schema.ts (welcome fields)`
- `src/comms/model.ts and src/comms/starter-templates.ts (kind and template)`
- `src/hiring/applicant-links.ts (welcome expiry)`
- `src/access/applicant.ts (welcome view read)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/welcome-editor.tsx (new)`
- `app/(apply)/my/page.tsx (Welcome view)`
- `app/(apply)/my/welcome.tsx (new)`
- `tests/integration/welcome.test.ts (new)`
- `tests/e2e/onboarding.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-34 | Send welcome | Message kind welcome recorded and sent; link in body | Integration |
| E08-REQ-35 | Open another hire's link | Only that hire's page | Integration |
| E08-REQ-37 | Fetch the welcome page | `noindex` header and meta | Integration |
| E08-REQ-38 | 31 days after start | Expired page | Integration |
| E08-REQ-39 | iPhone width | No sideways scroll | e2e |

Verify: On the preview, send a welcome to your own email, open it on an iPhone in Safari, and read the arrival time, place, contact, what to bring and schedule without sideways scrolling.

### Safari and iPhone check (person, on the preview)

On the preview, send a welcome to your own email, open it on an iPhone in Safari, and read the arrival time, place, contact, what to bring and schedule without sideways scrolling.

## References

- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md
- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, sections Requirements, Data and Rules
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E08-OQ-3 — the link ends 30 days after the start date (D13).
